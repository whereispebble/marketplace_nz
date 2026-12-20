import assert from 'node:assert/strict'
import test from 'node:test'
import { makeUsernameLoginHandler } from '../server/username-login.js'

const profileId = '10000000-0000-4000-8000-000000000001'
const settings = { SUPABASE_URL: 'https://roadmarket.example', SUPABASE_SECRET_KEY: 'sb_secret_fixture', VERCEL: '1' }

function fixture({ profile = { id: profileId }, resultUser = profileId, authError = null } = {}) {
  const calls = []
  const handler = makeUsernameLoginHandler({
    settings,
    connect: (_url, _key, options) => {
      calls.push(options.global.headers)
      return {
        from: table => ({
          select: column => ({
            filter: (...args) => ({
              maybeSingle: async () => {
                calls.push([table, column, ...args])
                return { data: profile }
              },
            }),
          }),
        }),
        auth: {
          admin: { getUserById: async id => { calls.push(id); return { data: { user: { email: 'current@roadmarket.example' } } } } },
          signInWithPassword: async credentials => {
            calls.push(credentials)
            return { data: { user: { id: resultUser }, session: { access_token: 'access-fixture', refresh_token: 'refresh-fixture' } }, error: authError }
          },
        },
      }
    },
  })

  async function send({ method = 'POST', contentType = 'application/json', username = 'Camper.+*_%[X]', password = 'password-fixture' } = {}) {
    const response = {
      headers: {},
      setHeader(name, value) { this.headers[name] = value },
      status(code) { this.code = code; return this },
      json(body) { this.body = body; return this },
    }
    await handler({
      method,
      headers: { 'content-type': contentType, 'x-vercel-forwarded-for': '192.0.2.1', 'sb-forwarded-for': '192.0.2.2' },
      body: { username, password },
    }, response)
    return response
  }

  return { send, calls }
}

test('username login checks a literal case-insensitive match and returns only the authenticated session tokens', async () => {
  const { send, calls } = fixture()
  const response = await send()
  assert.equal(response.code, 200)
  assert.equal(response.headers['Cache-Control'], 'no-store')
  assert.deepEqual(response.body, { access_token: 'access-fixture', refresh_token: 'refresh-fixture' })
  assert.deepEqual(calls, [
    { 'Sb-Forwarded-For': '192.0.2.1' },
    ['public_profiles', 'id', 'username', 'imatch', '^Camper\\.\\+\\*_%\\[X\\]$'],
    profileId,
    { email: 'current@roadmarket.example', password: 'password-fixture' },
  ])
})

test('username login does not disclose accounts or return a session for a different account', async () => {
  const unknown = fixture({ profile: null })
  const wrongPassword = fixture({ authError: { status: 400 } })
  const changedAccount = fixture({ resultUser: '10000000-0000-4000-8000-000000000002' })
  for (const { send } of [unknown, wrongPassword, changedAccount]) {
    const response = await send()
    assert.equal(response.code, 401)
    assert.deepEqual(response.body, { error: 'invalid_credentials' })
  }
  assert.equal(unknown.calls.length, 2)
  assert.equal((await fixture({ authError: { status: 429 } }).send()).code, 429)
})

test('username login rejects unwanted methods and malformed bodies before using Supabase', async () => {
  const { send, calls } = fixture()
  assert.equal((await send({ method: 'GET' })).code, 405)
  assert.equal((await send({ contentType: 'text/plain' })).code, 415)
  assert.equal((await send({ username: '' })).code, 400)
  assert.equal(calls.length, 0)
})
