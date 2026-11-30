import test from 'node:test'
import assert from 'node:assert/strict'
import { createAttachmentUrlCache, getUnreadMessageCount, loadConversationMessages, loadInbox } from '../src/services/messaging.js'

function dataClient(tables) {
  return {
    from(table) {
      let rows = [...tables[table]]
      let countOnly = false
      const ordering = []
      const query = {
        select(_columns, options) { countOnly = options?.head; return query },
        or() { return query },
        eq(key, value) { rows = rows.filter(row => row[key] === value); return query },
        neq(key, value) { rows = rows.filter(row => row[key] !== value); return query },
        is(key, value) { rows = rows.filter(row => (row[key] ?? null) === value); return query },
        in(key, values) { rows = rows.filter(row => values.includes(row[key])); return query },
        order(key, { ascending = true } = {}) {
          ordering.push({ key, ascending })
          rows.sort((a, b) => {
            for (const order of ordering) {
              const compared = String(a[order.key]).localeCompare(String(b[order.key])) * (order.ascending ? 1 : -1)
              if (compared) return compared
            }
            return 0
          })
          return query
        },
        range(start, end) { return Promise.resolve({ data: rows.slice(start, end + 1), error: null }) },
        limit(limit) { rows = rows.slice(0, limit); return query },
        maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }) },
        then(resolve, reject) {
          return Promise.resolve({ data: countOnly ? null : rows, count: rows.length, error: null }).then(resolve, reject)
        },
      }
      return query
    },
  }
}

test('inbox retains removed and inaccessible listings, previews legacy messages and counts only incoming unread messages', async () => {
  const client = dataClient({
    chats: [
      { id: 'removed', product_id: null, buyer_id: 'buyer', seller_id: 'seller', updated_at: '2026-12-01' },
      { id: 'hidden', product_id: 'private', buyer_id: 'buyer', seller_id: 'seller', updated_at: '2026-11-30' },
      { id: 'visible', product_id: 'public', buyer_id: 'buyer', seller_id: 'seller', updated_at: '2026-11-29', last_message: 'Latest preview', last_message_at: '2026-11-29' },
    ],
    products: [{ id: 'public', title: 'Toyota' }],
    public_profiles: [{ id: 'seller', username: 'Seller' }],
    messages: [
      { id: '1', chat_id: 'removed', sender_id: 'seller', content: 'Keep this history', created_at: '2026-12-01', read_at: null },
      { id: '2', chat_id: 'removed', sender_id: 'buyer', content: 'My own message', created_at: '2026-12-01', read_at: null },
      { id: '3', chat_id: 'hidden', sender_id: 'seller', content: '', attachment_path: 'private.pdf', created_at: '2026-11-30', read_at: null },
      { id: '4', chat_id: 'visible', sender_id: 'seller', content: 'Already read', created_at: '2026-11-29', read_at: '2026-11-29' },
    ],
  })
  const chats = await loadInbox(client, 'buyer')
  assert.equal(chats.length, 3)
  assert.equal(chats.find(chat => chat.id === 'removed').product, null)
  assert.equal(chats.find(chat => chat.id === 'hidden').product, null)
  assert.equal(chats.find(chat => chat.id === 'visible').product.title, 'Toyota')
  assert.equal(chats.find(chat => chat.id === 'removed').unread, 1)
  assert.equal(chats.find(chat => chat.id === 'removed').last_message, 'My own message')
  assert.equal(chats.find(chat => chat.id === 'visible').last_message, 'Latest preview')
  assert.equal(chats.find(chat => chat.id === 'hidden').last_message, 'Attachment')
  assert.equal(chats.find(chat => chat.id === 'visible').unread, 0)
  assert.equal(await getUnreadMessageCount(client, 'buyer'), 2)
})

test('inbox includes unread messages beyond the API page size', async () => {
  const messages = Array.from({ length: 205 }, (_, id) => ({
    id: String(id), chat_id: 'chat', sender_id: 'seller', read_at: null,
  }))
  const chats = await loadInbox(dataClient({
    chats: [{ id: 'chat', buyer_id: 'buyer', seller_id: 'seller', last_message: 'Hello', last_message_at: '2026-12-01' }],
    products: [], public_profiles: [], messages,
  }), 'buyer')
  assert.equal(chats[0].unread, 205)
})

test('conversation history loads every page in chronological order and stays scoped to its chat', async () => {
  const messages = Array.from({ length: 405 }, (_, id) => ({
    id: String(id).padStart(4, '0'), chat_id: id === 100 ? 'other-chat' : 'chat',
    created_at: id % 2 ? '2026-12-01' : '2026-11-30',
  }))
  const history = await loadConversationMessages(dataClient({ messages }), 'chat')
  assert.equal(history.length, 404)
  assert.ok(history.every(message => message.chat_id === 'chat'))
  assert.equal(history[0].id, '0000')
  assert.equal(history[1].id, '0002')
  assert.equal(history.at(-1).id, '0403')
})

test('attachment links renew before expiry, deduplicate concurrent reads and retry signing failures', async () => {
  let time = 0
  let calls = 0
  let fail = false
  const client = { storage: { from: () => ({
    createSignedUrl: async () => {
      calls += 1
      return fail ? { error: new Error('Offline') } : { data: { signedUrl: 'signed-' + calls } }
    },
  }) } }
  const cache = createAttachmentUrlCache(client, () => time)
  assert.deepEqual(await Promise.all([cache.get('one'), cache.get('one')]), ['signed-1', 'signed-1'])
  time = 3500000
  assert.equal(await cache.get('one'), 'signed-1')
  time = 3550000
  assert.equal(await cache.get('one'), 'signed-2')
  fail = true
  await assert.rejects(cache.get('two'))
  fail = false
  assert.equal(await cache.get('two'), 'signed-4')
  assert.equal(calls, 4)
})
