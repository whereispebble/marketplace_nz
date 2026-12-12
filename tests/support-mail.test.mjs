import assert from 'node:assert/strict'
import test from 'node:test'
import { makeModerationAlertHandler, makeSupportHandler, verifySupportChallenge } from '../server/support-mail.js'

const settings = {
  GMAIL_SUPPORT_ADDRESS: 'roadmarket-support@example.test',
  GMAIL_APP_PASSWORD: 'test credential',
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
  assert.equal(deliveries[0].config.address, settings.GMAIL_SUPPORT_ADDRESS)
  assert.deepEqual(deliveries[0].message.replyTo, { address: form.email })
  assert.equal(Object.hasOwn(deliveries[0].message, 'to'), false)
  assert.match(deliveries[0].message.text, /I need help signing in/)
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
