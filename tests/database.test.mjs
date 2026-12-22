import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { getDiscountedFromPrice } from '../src/services/productPrice.js'

const A = '10000000-0000-4000-8000-000000000001'
const B = '10000000-0000-4000-8000-000000000002'
const C = '10000000-0000-4000-8000-000000000003'
const P = '20000000-0000-4000-8000-000000000001'

// Real PostgreSQL engine; only Supabase-managed auth/storage infrastructure is stubbed.
// This tests the repository SQL, not the configuration of the deployed Supabase project.
test('database isolation, conversation integrity and atomic image updates', async t => {
 const db = new PGlite()
 try {
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
 create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
 create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1, '/') $$;
 grant usage on schema public, auth, storage to anon, authenticated;
 alter default privileges in schema public grant all on tables to anon, authenticated;
 `)
 for (const name of ['swapy-persistence.sql', '2026-08-extra-filters.sql', '2026-08-user-reports.sql', '2026-09-17-schema-compat.sql', '2026-09-security-and-integrity.sql', '2026-09-username-uniqueness.sql', '2026-09-17-launch-hardening.sql', '2026-09-17-location-search.sql', '2026-09-17-publication-location.sql', '2026-09-17-simple-location.sql', '2026-09-17-messaging.sql', '2026-09-17-chat-completion.sql']) {
   try { await db.exec(await readFile(new URL('../supabase/' + name, import.meta.url), 'utf8')) }
   catch (error) { throw new Error(name + ': ' + error.message) }
 }
 await db.exec(await readFile(new URL('../supabase/2026-09-17-launch-hardening.sql', import.meta.url), 'utf8'))
 await db.exec(await readFile(new URL('../supabase/2026-09-17-location-search.sql', import.meta.url), 'utf8'))
 await db.exec(await readFile(new URL('../supabase/2026-09-17-simple-location.sql', import.meta.url), 'utf8'))
 await db.exec('alter table public.messages drop column read_at')
 await db.exec(await readFile(new URL('../supabase/2026-09-17-messaging.sql', import.meta.url), 'utf8'))
 assert.equal((await db.query(`select count(*) from information_schema.columns where table_schema='public' and table_name='messages' and column_name='read_at'`)).rows[0].count, 1)
 const alignmentSql = await readFile(new URL('../supabase/2026-09-17-remote-schema-alignment.sql', import.meta.url), 'utf8')
 await db.exec(alignmentSql)
 await db.exec(alignmentSql)
 const photoLimit = await readFile(new URL('../supabase/migrations/20261222092615_product_photo_limit.sql', import.meta.url), 'utf8')
 await db.exec(photoLimit)
 await db.exec(photoLimit)
 await db.exec(`insert into auth.users(id,email,raw_user_meta_data) values
 ('${A}','buyer@local.test','{"username":"buyer"}'),('${B}','seller@local.test','{"username":"seller"}'),('${C}','outsider@local.test','{"username":"outsider"}');
 insert into public.products(id,user_id,title,status,price,make,model,location,lat,lng,image,images,location_confirmed,location_source)
 values ('${P}','${B}','Test vehicle','available',15000,'Toyota','Hiace','Auckland',-36.85,174.76,'https://example.test/one.jpg','["https://example.test/one.jpg"]',true,'map');`)
 await db.exec(await readFile(new URL('../supabase/2026-09-18-product-engagement.sql', import.meta.url), 'utf8'))
 const engagementUpdate = await readFile(new URL('../supabase/2026-12-01-product-engagement.sql', import.meta.url), 'utf8')
 await db.exec(engagementUpdate)
 await db.exec(engagementUpdate)
 async function asUser(id, fn) {
   await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id}', false)`)
   try { return await fn() } finally { await db.exec('reset role') }
 }
 await t.test('engagement counts unique viewers without exposing identities', async () => {
   await asUser(A, async () => {
     await db.query(`select * from public.get_product_engagement('${P}',true)`)
     const metrics = (await db.query(`select * from public.get_product_engagement('${P}',true)`)).rows[0]
     assert.equal(metrics.view_count,1)
     assert.equal(metrics.favorite_count,0)
     await assert.rejects(db.query('select * from public.product_views'))
   })
   await asUser(B, async () => {
     const metrics = (await db.query(`select * from public.get_product_engagement('${P}',true)`)).rows[0]
     assert.equal(metrics.view_count,1)
   })
 })
 await t.test('engagement counts use coordinates without legacy confirmation and hide private listings', async () => {
   const draft = '20000000-0000-4000-8000-000000000002'
   await db.exec(`update public.products set location_confirmed=false where id='${P}';
     insert into public.products(id,user_id,title,status) values ('${draft}','${B}','Private draft','draft');`)
   await asUser(A, async () => {
     await db.query(`insert into public.favorites(user_id,product_id) values ('${A}','${P}')`)
     const rows = (await db.query(`select * from public.get_product_engagement_batch(array['${P}','${draft}']::uuid[])`)).rows
     assert.equal(rows.length,1)
     assert.equal(rows[0].view_count,1)
     assert.equal(rows[0].favorite_count,1)
     await db.query(`select * from public.get_product_engagement('${P}',true)`)
     assert.equal((await db.query(`select view_count from public.get_product_engagement('${P}',false)`)).rows[0].view_count,1)
   })
   await asUser(B, async () => {
     assert.equal((await db.query(`select * from public.get_product_engagement_batch(array['${draft}']::uuid[])`)).rows.length,1)
   })
   await db.exec(`delete from public.favorites where product_id='${P}'`)
 })
 await t.test('public profiles exclude private contact fields', async () => {
   await db.exec('set role anon')
   try {
    assert.equal((await db.query('select * from public.public_profiles')).rows.length,3)
    await assert.rejects(db.query('select email from public.public_profiles'))
    await assert.rejects(db.query('select * from public.profiles'))
   } finally { await db.exec('reset role') }
 })
 await t.test('a user cannot read another private profile or forge reputation', () => asUser(A, async () => {
   assert.deepEqual((await db.query(`select id from public.profiles where id = '${B}'`)).rows,[])
   await assert.rejects(db.query(`update public.profiles set rating = 5 where id = '${A}'`))
   await assert.rejects(db.query(`update public.profiles set email = 'other@local.test' where id = '${A}'`))
   assert.equal((await db.query(`update public.profiles set bio='Hello' where id='${A}' returning id`)).rows.length,1)
 }))
 let chat
 await t.test('opening contact is idempotent and verifies the seller', () => asUser(A, async () => {
   await assert.rejects(db.query(`select * from public.start_conversation('${P}','${C}')`))
   chat = (await db.query(`select * from public.start_conversation('${P}','${B}')`)).rows[0]
   assert.equal(chat.product_id, P)
   assert.equal((await db.query(`select * from public.start_conversation('${P}','${B}')`)).rows[0].id,chat.id)
   await assert.rejects(db.query(`update public.chats set seller_id='${C}' where id='${chat.id}'`))
 }))
 await t.test('conversations require a listing', async () => {
   await asUser(A, async () => assert.rejects(db.query(`select * from public.start_conversation(null,'${B}')`)))
 })
 let message
 await t.test('only participants can read/send; sender and content cannot be rewritten', async () => {
   message = await asUser(A,async () => (await db.query(`insert into public.messages(chat_id,sender_id,content) values ('${chat.id}','${A}','Hello') returning *`)).rows[0])
   await asUser(C,async () => {
     assert.equal((await db.query('select * from public.messages')).rows.length,0)
     assert.equal((await db.query('select * from public.chats')).rows.length,0)
     await assert.rejects(db.query(`insert into public.messages(chat_id,sender_id,content) values ('${chat.id}','${C}','Intrusion')`))
   })
   await asUser(B,async () => {
     await assert.rejects(db.query(`update public.messages set content='Changed' where id='${message.id}'`))
     assert.equal((await db.query(`update public.messages set read_at=now() where id='${message.id}' returning id`)).rows.length,1)
     await assert.rejects(db.query(`insert into public.messages(chat_id,sender_id,content) values ('${chat.id}','${A}','Forged')`))
   })
 })
 await t.test('offers persist, only seller decides, duplicate pending offers are rejected', async () => {
   const offer = await asUser(A,async () => (await db.query(`insert into public.offers(chat_id,buyer_id,amount) values ('${chat.id}','${A}',14000) returning *`)).rows[0])
   await asUser(A,async () => {
    await assert.rejects(db.query(`insert into public.offers(chat_id,buyer_id,amount) values ('${chat.id}','${A}',13000)`))
    assert.equal((await db.query(`update public.offers set status='accepted' where id='${offer.id}' returning id`)).rows.length,0)
   })
   await asUser(B,async () => {
     await assert.rejects(db.query(`update public.offers set amount=1 where id='${offer.id}'`))
     assert.equal((await db.query(`update public.offers set status='accepted' where id='${offer.id}' returning status`)).rows[0].status,'accepted')
   })
   await asUser(C,async () => assert.equal((await db.query('select * from public.offers')).rows.length,0))
 })
 await t.test('only seller completes sale and participants review each other once', async () => {
   await asUser(A, async () => assert.rejects(db.query(`select * from public.mark_listing_sold('${chat.id}')`)))
   await asUser(B, async () => assert.ok((await db.query(`select * from public.mark_listing_sold('${chat.id}')`)).rows[0].sold_at))
   await asUser(A, async () => {
     assert.equal((await db.query(`insert into public.reviews(chat_id,product_id,reviewer_id,reviewed_user_id,rating,comment) values ('${chat.id}','${P}','${A}','${B}',5,'Great seller') returning id`)).rows.length,1)
     await assert.rejects(db.query(`insert into public.reviews(chat_id,product_id,reviewer_id,reviewed_user_id,rating) values ('${chat.id}','${P}','${A}','${B}',4)`))
   })
   await asUser(B, async () => assert.equal((await db.query(`insert into public.reviews(chat_id,product_id,reviewer_id,reviewed_user_id,rating) values ('${chat.id}','${P}','${B}','${A}',4) returning id`)).rows.length,1))
   await asUser(C, async () => assert.rejects(db.query(`insert into public.reviews(chat_id,product_id,reviewer_id,reviewed_user_id,rating) values ('${chat.id}','${P}','${C}','${B}',5)`)))
   assert.equal((await db.query(`select total_sales from public.profiles where id='${B}'`)).rows[0].total_sales,1)
 })
 await t.test('publishing requires resolved coordinates; drafts can remain incomplete', async () => {
   await asUser(B, async () => {
     await db.query(`update public.products set location_confirmed=false where id='${P}'`)
     await db.query(`update public.products set location_source=null where id='${P}'`)
     await assert.rejects(db.query(`update public.products set lat=null, lng=null where id='${P}'`))
     await db.query(`update public.products set location_source='address' where id='${P}'`)
     const draft = (await db.query(`insert into public.products(user_id,title,status) values ('${B}','Draft','draft') returning id`)).rows[0]
     assert.ok(draft.id)
     await assert.rejects(db.query(`update public.products set status='available' where id='${draft.id}'`))
   })
 })
 await t.test('saved searches and support requests cannot expose another account', async () => {
   await asUser(A, async () => {
     await db.query(`insert into public.saved_searches(user_id, searches) values ('${A}', '[{"name":"private"}]')`)
     await db.query(`insert into public.support_requests(user_id,name,email,topic,message) values ('${A}','Buyer','buyer@local.test','general','Help')`)
     await assert.rejects(db.query(`insert into public.support_requests(user_id,name,email,topic,message) values ('${B}','Buyer','buyer@local.test','general','Forged')`))
   })
   await asUser(C, async () => {
     assert.equal((await db.query('select * from public.saved_searches')).rows.length, 0)
     await assert.rejects(db.query('select * from public.support_requests'))
   })
 })
 await t.test('favorites are private and reject nonexistent or mock IDs', async () => {
   await asUser(A, async () => {
     await db.query(`insert into public.favorites(user_id,product_id) values ('${A}','${P}')`)
     await assert.rejects(db.query(`insert into public.favorites(user_id,product_id) values ('${A}','1')`))
     await assert.rejects(db.query(`insert into public.favorites(user_id,product_id) values ('${A}','20000000-0000-4000-8000-000000000099')`))
   })
   await asUser(C, async () => assert.equal((await db.query('select * from public.favorites')).rows.length, 0))
 })
 await t.test('image updates are atomic and private drafts stay private', async () => {
   await asUser(B,async () => {
     await assert.rejects(db.query(`update public.products set images='["javascript:bad"]', image='javascript:bad' where id='${P}'`))
     assert.equal((await db.query(`select image_url from public.product_images where product_id='${P}'`)).rows[0].image_url,'https://example.test/one.jpg')
     await db.query(`update public.products set images='["https://example.test/two.jpg"]', image='https://example.test/two.jpg', status='paused' where id='${P}'`)
     assert.equal((await db.query(`select image_url from public.product_images where product_id='${P}'`)).rows[0].image_url,'https://example.test/two.jpg')
     await assert.rejects(db.query(`update public.products set lat=null where id='${P}'`))
     assert.equal((await db.query(`select total_sales from public.profiles where id='${B}'`)).rows[0].total_sales,0)
   })
   await asUser(A,async () => {
     assert.equal((await db.query(`select * from public.products where id='${P}'`)).rows.length,0)
     await assert.rejects(db.query(`select * from public.start_conversation('${P}','${B}')`))
   })
 })
 await t.test('20 photos retain their order and a 21st cannot replace them', () => asUser(B, async () => {
   const urls = Array.from({ length: 20 }, (_, i) => `https://example.test/${i}.jpg`)
   const updatePhotos = images => db.query(
     `update public.products set status='available', image=$1, images=$2 where id=$3`,
     [images[0], JSON.stringify(images), P])
   await updatePhotos(urls)
   await assert.rejects(updatePhotos([...urls, 'https://example.test/extra.jpg']), { constraint: 'products_photo_limit' })
   const result = await db.query('select image_url from public.product_images where product_id=$1 order by sort_order', [P])
   assert.deepEqual(result.rows.map(row => row.image_url), urls)
 }))
 await t.test('deleting a listing clears dependants but preserves its conversation history', async () => {
   await asUser(B,async () => assert.equal((await db.query(`delete from public.products where id='${P}' returning id`)).rows[0].id,P))
   assert.equal((await db.query(`select count(*) from public.product_images where product_id='${P}'`)).rows[0].count,0)
   assert.equal((await db.query(`select product_id from public.chats where id='${chat.id}'`)).rows[0].product_id,null)
   assert.ok((await db.query(`select count(*) from public.messages where chat_id='${chat.id}'`)).rows[0].count>0)
   assert.equal((await db.query(`select count(*) from public.reviews where chat_id='${chat.id}' and product_id is not null`)).rows[0].count,0)
 })
 await t.test('both engagement functions count text favorite IDs and ignore legacy IDs', async () => {
   await db.exec(`
     drop policy favorites_insert_own on public.favorites;
     drop policy favorites_update_own on public.favorites;
     alter table public.favorites drop constraint favorites_product_id_fkey;
     alter table public.favorites alter column product_id type text using product_id::text;
     insert into public.products(id,user_id,title,status,price,make,model,location,lat,lng,image,images)
     values ('${P}','${B}','Test vehicle','available',15000,'Toyota','Hiace','Auckland',-36.85,174.76,
       'https://example.test/one.jpg','["https://example.test/one.jpg"]');
     insert into public.favorites(user_id,product_id) values ('${A}','${P}'), ('${A}','legacy-id');
   `)
   await db.exec(engagementUpdate)
   await db.exec(engagementUpdate)
   await asUser(A, async () => {
     const single = await db.query(`select * from public.get_product_engagement('${P}',true)`)
     const batch = await db.query(`select * from public.get_product_engagement_batch(array['${P}']::uuid[])`)
     assert.deepEqual(single.rows, [{ view_count: 1, favorite_count: 1 }])
     assert.deepEqual(batch.rows, [{ product_id: P, view_count: 1, favorite_count: 1 }])
   })
 })

 await t.test('moderation accepts reports, keeps cases private, and tracks resolution', async () => {
   const moderation = await readFile(new URL('../supabase/2026-12-01-support-moderation.sql', import.meta.url), 'utf8')
   await db.exec(`
     alter table public.user_reports drop column status;
     alter table public.user_reports add column resolved boolean not null default false;
   `)
   const legacy = await db.query(`insert into public.user_reports (reporter_id, reported_user_id, reason, resolved)
     values ($1,$2,'Legacy open',false), ($1,$2,'Legacy resolved',true) returning id`, [A, B])
   await db.exec(moderation)
   const statuses = await db.query('select status from public.user_reports where id = any($1::uuid[]) order by reason', [legacy.rows.map(row => row.id)])
   assert.deepEqual(statuses.rows, [{ status: 'open' }, { status: 'resolved' }])
   await db.query("update public.user_reports set status = 'reviewing' where id = $1", [legacy.rows[0].id])
   await db.exec(moderation)
   const preserved = await db.query('select status from public.user_reports where id = $1', [legacy.rows[0].id])
   assert.equal(preserved.rows[0].status, 'reviewing')
   await db.query('delete from public.user_reports where id = any($1::uuid[])', [legacy.rows.map(row => row.id)])
   await db.query('insert into public.moderation_members(user_id) values ($1)', [C])

   const submit = (type, id, reason) => db.query(
     'select public.submit_roadmarket_report($1,$2,$3,$4) as id',
     [type, id, reason, 'Sensitive case context'],
   )
   const [listingReport, profileReport] = await asUser(A, async () => {
     const listing = (await submit('listing', P, 'Scam or fraud')).rows[0].id
     const profile = (await submit('profile', B, 'Other')).rows[0].id
     await assert.rejects(submit('listing', P, 'Other'), { code: '23505' })
     await assert.rejects(submit('profile', A, 'Other'), { code: '22023' })
     await assert.rejects(db.query('select * from public.user_reports'), { code: '42501' })
     return [listing, profile]
   })
   await asUser(B, async () => {
     assert.equal((await db.query('select public.moderation_alert_count() as count')).rows[0].count, null)
     await assert.rejects(db.query('select * from public.list_roadmarket_reports()'), { code: '42501' })
     await assert.rejects(
       db.query("select public.review_roadmarket_report($1, 'open', 'resolved', 'Closed')", [listingReport]),
       { code: '42501' },
     )
     await assert.rejects(db.query('insert into public.moderation_members(user_id) values ($1)', [B]), { code: '42501' })
   })
   await asUser(C, async () => {
     assert.equal((await db.query('select public.moderation_alert_count() as count')).rows[0].count, 2)
     const { rows } = await db.query('select * from public.list_roadmarket_reports()')
     assert.deepEqual(rows.map(row => row.id), [listingReport, profileReport])
     assert.equal(rows[0].listing_id, P)
     assert.equal(rows[0].reported_user_id, B)
     assert.equal(rows[0].details, 'Sensitive case context')
     const reviewing = await db.query("select public.review_roadmarket_report($1,'open','reviewing') as saved", [listingReport])
     assert.equal(reviewing.rows[0].saved, true)
     const stale = await db.query("select public.review_roadmarket_report($1,'open','resolved','Stale') as saved", [listingReport])
     assert.equal(stale.rows[0].saved, false)
     await assert.rejects(db.query("select public.review_roadmarket_report($1,'reviewing','resolved',' ')", [listingReport]), { code: '22023' })
     const resolved = await db.query("select public.review_roadmarket_report($1,'reviewing','resolved','Reviewed listing') as saved", [listingReport])
     assert.equal(resolved.rows[0].saved, true)
     assert.equal((await db.query('select public.moderation_alert_count() as count')).rows[0].count, 1)
     const byReference = await db.query('select * from public.list_roadmarket_reports(false,0,$1)', [listingReport])
     assert.equal(byReference.rows[0].status, 'resolved')
     assert.equal(byReference.rows[0].resolution_note, 'Reviewed listing')
   })
 })

 await t.test('moderation email retries failed deliveries and sends only case references', async () => {
   // Shim the hosting extensions. No network requests or emails are sent.
   await db.exec(`
     create schema vault;
     create schema net;
     create schema cron;
     create table vault.decrypted_secrets(name text, decrypted_secret text);
     create table net.sent(id bigint generated always as identity, body jsonb);
     create table net._http_response(id bigint, status_code integer);
     create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer)
       returns bigint language sql as $$ insert into net.sent(body) values (body) returning id $$;
     create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
     insert into vault.decrypted_secrets values
       ('roadmarket_moderation_alert_url','https://roadmarket.example/api/moderation-alerts'),
       ('roadmarket_moderation_alert_secret', repeat('0',32));
   `)
   const alerts = await readFile(new URL('../supabase/2026-12-01-support-gmail.sql', import.meta.url), 'utf8')
   await db.exec(alerts.replace(/^create extension .*;$/gm, ''))
   const caseId = (await db.query("select id from public.user_reports where status='open'")).rows[0].id
   const dispatch = 'select public.dispatch_roadmarket_moderation_alerts()'
   await db.exec(dispatch)
   await db.exec(dispatch)
   assert.deepEqual((await db.query('select body from net.sent')).rows, [{ body: { caseIds: [caseId] } }])
   await db.exec("insert into net._http_response values (1,502); update public.user_reports set alert_requested_at = now() - interval '31 minutes' where alert_request_id = 1")
   await db.exec(dispatch)
   await db.exec('insert into net._http_response values (2,200)')
   await db.exec(dispatch)
   assert.equal((await db.query('select count(*) from net.sent')).rows[0].count, 2)
   assert.ok((await db.query('select alert_delivered_at from public.user_reports where id=$1', [caseId])).rows[0].alert_delivered_at)
 })

 await t.test('the first public price survives further edits and discounts only show below it', async () => {
   const migration = await readFile(new URL('../supabase/2026-12-04-product-original-price.sql', import.meta.url), 'utf8')
   await db.exec(migration)
   await db.exec(migration)

   await asUser(B, async () => {
     // The migration also captures the last known price of a pre-existing listing.
     const legacy = (await db.query(`update public.products set price=14000 where id='${P}' returning price,original_price`)).rows[0]
     assert.equal(getDiscountedFromPrice(legacy), 15000)

     const draft = (await db.query(`insert into public.products(user_id,title,status,price,original_price)
       values ('${B}','Price test','draft',20000,99000) returning id,original_price`)).rows[0]
     assert.equal(draft.original_price, null)
     await db.query('update public.products set price=18500 where id=$1', [draft.id])

     const live = (await db.query(`update public.products set status='available', price=18000,
       make='Toyota', model='Hiace', location='Auckland', lat=-36.85, lng=174.76,
       image='https://example.test/one.jpg', images='["https://example.test/one.jpg"]'
       where id=$1 returning price,original_price`, [draft.id])).rows[0]
     assert.equal(Number(live.original_price), 18000)
     assert.equal(getDiscountedFromPrice(live), null)

     for (const price of [16000, 15000, 18000, 19000]) {
       const updated = (await db.query('update public.products set price=$1, original_price=99000 where id=$2 returning price,original_price', [price, draft.id])).rows[0]
       assert.equal(Number(updated.original_price), 18000)
       assert.equal(getDiscountedFromPrice(updated), price < 18000 ? 18000 : null)
     }

     await db.query("update public.products set status='paused', price=17000 where id=$1", [draft.id])
     const republished = (await db.query("update public.products set status='available' where id=$1 returning price,original_price", [draft.id])).rows[0]
     assert.equal(getDiscountedFromPrice(republished), 18000)
   })
 })
 } finally { await db.close() }
})
