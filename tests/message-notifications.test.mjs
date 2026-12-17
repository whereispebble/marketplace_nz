import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { makeMessageNotificationHandler } from '../server/message-notifications.js'
import { renderMessageEmail, renderRecoveryEmail } from '../server/email-templates.js'
import { getLoginDestination, rememberLoginDestination, clearLoginDestination } from '../src/services/authRedirects.js'

const A = '10000000-0000-4000-8000-000000000001'
const B = '10000000-0000-4000-8000-000000000002'
const C = '20000000-0000-4000-8000-000000000001'
const M = '30000000-0000-4000-8000-000000000001'

test('notification queue aggregates, cancels read messages and preserves deliveries across retries', async () => {
  const db = new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,banned_until timestamptz);
      create table public.profiles(id uuid primary key,username text);
      create table public.products(id uuid primary key,title text);
      create table public.chats(id uuid primary key,buyer_id uuid,seller_id uuid,product_id uuid);
      create table public.messages(id uuid primary key,chat_id uuid references chats(id),sender_id uuid,read_at timestamptz);
      insert into auth.users values ('${A}','buyer@local.test',now(),null),('${B}','seller@local.test',now(),null);
      insert into profiles values ('${A}','Buyer'),('${B}','Seller');
      insert into products values ('${C}','Camper');
      insert into chats values ('${C}','${A}','${B}','${C}');`)
    const sql = await readFile(new URL('../supabase/migrations/20261212060054_chat_email_notifications.sql', import.meta.url),'utf8')
    await db.exec(sql)
    await db.exec(sql)
    const claim = async () => (await db.query('select * from claim_chat_email_notifications(5)')).rows
    const due = () => db.exec("update private.chat_email_notifications set notify_after=now()-interval '1 minute'")
    const finish = job => db.query('select finish_chat_email_notification($1,$2,true) ok',[job.notification_id,job.lease_id])
    await db.exec(`insert into messages values ('${M}','${C}','${A}',null)`)
    assert.equal((await claim()).length,0)
    await due()
    let jobs = await claim()
    assert.equal(jobs.length,1)
    assert.equal(jobs[0].recipient_email,'seller@local.test')
    assert.equal(jobs[0].sender_name,'Buyer')
    assert.equal((await claim()).length,0, 'active lease excludes a second worker')
    await db.query('select finish_chat_email_notification($1,$2,false)',[jobs[0].notification_id,jobs[0].lease_id])
    await db.exec(`insert into messages values (gen_random_uuid(),'${C}','${A}',null)`)
    await due()
    const retry = (await claim())[0]
    assert.equal(retry.notification_id,jobs[0].notification_id)
    assert.equal(retry.unread_count,1,'retry payload stays immutable for provider idempotency')
    assert.notEqual(retry.lease_id,jobs[0].lease_id)
    assert.equal((await finish(jobs[0])).rows[0].ok,false,'stale worker cannot acknowledge')
    await finish(retry)
    assert.equal((await db.query('select pending_since is not null pending from private.chat_email_notifications')).rows[0].pending,true,'new message during delivery is retained')
    assert.equal((await claim()).length,0,'follow-up is delayed')
    await due()
    jobs = await claim()
    assert.equal(jobs[0].unread_count,2)
    await finish(jobs[0])
    assert.equal((await db.query('select pending_since from private.chat_email_notifications')).rows[0].pending_since,null)
    await db.exec(`insert into messages values (gen_random_uuid(),'${C}','${A}',null); update messages set read_at=now()`)
    await due()
    assert.equal((await claim()).length,0,'read conversations do not send')
    await db.exec(`insert into messages values (gen_random_uuid(),'${C}','${A}',null); update auth.users set email_confirmed_at=null where id='${B}'`)
    await due()
    assert.equal((await claim()).length,0,'unverified recipient is skipped')
    for (const role of ['anon','authenticated']) {
      assert.equal((await db.query(`select has_function_privilege('${role}','public.claim_chat_email_notifications(integer)','execute') ok`)).rows[0].ok,false)
      await db.exec(`set role ${role}`)
      await assert.rejects(db.query('select * from private.chat_email_notifications'),/permission denied/)
      await db.exec('reset role')
    }
    assert.equal((await db.query("select has_function_privilege('service_role','public.claim_chat_email_notifications(integer)','execute') ok")).rows[0].ok,true)
  } finally { await db.close() }
})

test('emails escape untrusted content, retain Supabase recovery token and link directly to chat', () => {
  const mail = renderMessageEmail({chat_id:C,sender_name:'<img onerror=evil>',product_title:'Camper & van',unread_count:2})
  assert.ok(mail.html.includes('&lt;img onerror=evil&gt;'))
  assert.ok(mail.html.includes('Camper &amp; van'))
  assert.ok(mail.html.includes(`href="https://www.roadmarket.co.nz/chats/${C}"`))
  assert.ok(mail.text.includes('2 unread messages'))
  assert.throws(()=>renderMessageEmail({chat_id:'//evil.test'}))
  const recovery=renderRecoveryEmail()
  assert.equal((recovery.match(/\{\{ \.ConfirmationURL \}\}/g)||[]).length,1)
  assert.ok(recovery.includes('RoadMarket'))
  assert.ok(!recovery.includes('<title>Let’s get you<br>'))
})

test('email deep links survive login and OAuth without permitting an external redirect', () => {
  const store=new Map()
  const storage={getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)}
  rememberLoginDestination(`/chats/${C}`,storage)
  assert.equal(getLoginDestination(null,storage),`/chats/${C}`)
  clearLoginDestination(storage)
  assert.equal(getLoginDestination(null,storage),'/')
  for(const path of ['//evil.test','https://evil.test','/login','/register']) assert.equal(getLoginDestination(path,storage),'/')
})

test('worker authenticates requests and only sends server-claimed recipients with stable idempotency', async () => {
  const settings={MESSAGE_EMAIL_SECRET:'x'.repeat(64),RESEND_API_KEY:'test'}
  const job={notification_id:M,lease_id:A,recipient_email:'seller@local.test',chat_id:C,sender_name:'Buyer',product_title:'Camper',unread_count:1}
  const calls=[]
  const database={rpc:async(name,args)=>{calls.push({name,args});return {data:name.startsWith('claim')?[job]:true}}}
  const sent=[]
  const handler=makeMessageNotificationHandler({settings,database,send:async(config,mail)=>sent.push({config,mail})})
  const invoke=async(auth,method='POST')=>{
    const res={setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}}
    return handler({method,headers:{authorization:auth},body:{email:'attacker@local.test'}},res)
  }
  assert.equal((await invoke('wrong')).code,401)
  assert.equal((await invoke(null,'GET')).code,405)
  assert.equal(calls.length,0)
  const response=await invoke(`Bearer ${settings.MESSAGE_EMAIL_SECRET}`)
  assert.equal(response.code,200)
  assert.deepEqual(response.body,{sent:1,failed:0})
  assert.equal(sent[0].config.recipient,'seller@local.test')
  assert.equal(sent[0].config.address,'no-reply@roadmarket.co.nz')
  assert.equal(sent[0].mail.headers['Resend-Idempotency-Key'],`chat-message/${M}`)
  assert.equal(calls[1].args.p_delivered,true)
  const failing=makeMessageNotificationHandler({settings,database,send:async()=>{throw new Error('SMTP')}})
  const res={setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}}
  assert.equal((await failing({method:'POST',headers:{authorization:`Bearer ${settings.MESSAGE_EMAIL_SECRET}`}},res)).code,502)
  assert.equal(calls.at(-1).args.p_delivered,false)
})
