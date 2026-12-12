import assert from 'node:assert/strict'
import test from 'node:test'
import nodemailer from 'nodemailer'
import { makeModerationAlertHandler, makeSupportHandler, verifySupportChallenge } from '../server/support-mail.js'

const settings = {
  MAIL_FROM_ADDRESS: 'no-reply@roadmarket.co.nz',
  RESEND_API_KEY: 'test credential',
  TURNSTILE_SECRET_KEY: 'test secret',
  SUPPORT_ALLOWED_HOSTS: 'roadmarket.example',
  MODERATION_ALERT_SECRET: 'test-secret-used-only-by-the-database-job',
}
const form = { name: 'Camper buyer', email: 'buyer@example.test', topic: 'account', message: 'I need help signing in.', token: 'one-time-token' }

async function request(handler, body, headers = {}) {
  const result = {}
  const res = {
    setHeader() {},
    status(code) { result.status = code; return this },
    json(payload) { result.body = payload; return this },
  }
  await handler({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body }, res)
  return result
}

test('public support requires verification and fixes the recipient to the support mailbox', async () => {
  const deliveries = []
  const handler = makeSupportHandler({
    settings,
    verify: async token => token === form.token,
    send: async (config, message) => deliveries.push({ config, message }),
  })
  assert.equal((await request(handler, { ...form, token: 'bad-token' })).status, 400)
  assert.equal((await request(handler, { ...form, email: 'buyer@example.test\r\nCc: someone@example.test' })).status, 400)
  assert.equal(deliveries.length, 0)
  assert.equal((await request(handler, { ...form, to: 'other@example.test' })).status, 200)
  assert.equal(deliveries[0].config.address, settings.MAIL_FROM_ADDRESS)
  assert.equal(deliveries[0].config.recipient, 'mail@roadmarket.co.nz')
  assert.deepEqual(deliveries[0].message.replyTo, { address: form.email })
  assert.equal(Object.hasOwn(deliveries[0].message, 'to'), false)
  assert.match(deliveries[0].message.text, /I need help signing in/)
})

test('SMTP sends to the RoadMarket mailbox with the visitor in Reply-To, regardless of the sender', async t => {
  const deliveries = []
  t.mock.method(nodemailer, 'createTransport', options => {
    assert.equal(options.host, 'smtp.resend.com')
    assert.equal(options.port, 465)
    assert.equal(options.secure, true)
    assert.deepEqual(options.auth, { user: 'resend', pass: settings.RESEND_API_KEY })
    return {
      async sendMail(message) {
        deliveries.push(message)
        return { accepted: ['mail@roadmarket.co.nz'] }
      },
    }
  })
  for (const sender of [undefined, 'sender@example.test']) {
    const handler = makeSupportHandler({
      settings: { ...settings, MAIL_FROM_ADDRESS: sender },
      verify: async () => true,
    })
    assert.equal((await request(handler, { ...form, to: 'unwanted@example.test' })).status, 200)
    const message = deliveries.at(-1)
    assert.deepEqual(message.to, [{ address: 'mail@roadmarket.co.nz' }])
    assert.equal(message.from.address, sender || 'no-reply@roadmarket.co.nz')
    assert.deepEqual(message.replyTo, { address: form.email })
  }
})

test('support never reports success or attempts delivery without a Resend API key', async () => {
  const handler = makeSupportHandler({
    settings: { ...settings, RESEND_API_KEY: '' },
    send: async () => assert.fail('Unconfigured SMTP must not be called'),
  })
  const response = await request(handler, form)
  assert.equal(response.status, 503)
  assert.notEqual(response.body.received, true)
})

test('verification tokens are accepted only for the allowed hostname and support action', async t => {
  let response
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => response }))
  for (const [hostname, action, success, expected] of [
    ['roadmarket.example', 'support', true, true],
    ['another.example', 'support', true, false],
    ['roadmarket.example', 'other', true, false],
    ['roadmarket.example', 'support', false, false],
  ]) {
    response = { hostname, action, success }
    assert.equal(await verifySupportChallenge('token', 'secret', ['roadmarket.example']), expected)
  }
})

test('mail alerts require the scheduler secret and exclude details supplied by the caller', async () => {
  const caseId = '20000000-0000-4000-8000-000000000001'
  const deliveries = []
  const handler = makeModerationAlertHandler({ settings, send: async (_config, message) => deliveries.push(message) })
  assert.equal((await request(handler, { caseIds: [caseId] })).status, 401)
  const headers = { authorization: `Bearer ${settings.MODERATION_ALERT_SECRET}` }
  assert.equal((await request(handler, { caseIds: ['not-a-case'] }, headers)).status, 400)
  assert.equal((await request(handler, { caseIds: [caseId, caseId], details: 'Private evidence' }, headers)).status, 200)
  assert.equal(deliveries.length, 1)
  assert.equal(deliveries[0].text.split(caseId).length - 1, 1)
  assert.doesNotMatch(deliveries[0].text, /Private evidence/)
})
