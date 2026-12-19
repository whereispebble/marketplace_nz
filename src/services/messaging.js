export const MESSAGES_UPDATED_EVENT = 'roadmarket:messages-updated'

export function notifyMessagesChanged() {
  window.dispatchEvent(new Event(MESSAGES_UPDATED_EVENT))
}

// Follow the API's page limit so unread messages and old conversations are not
// silently dropped once an account has more than one response page.
async function readAllPages(query) {
  const rows = []
  const pageSize = 200
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query().range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < pageSize) return rows
  }
}

export function messagePreview(message) {
  return message?.content?.trim() || (message?.attachment_path ? 'Attachment' : 'No messages yet')
}

export async function loadInbox(client, userId) {
  const [rows, unreadMessages] = await Promise.all([
    readAllPages(() => client.from('chats').select('*')
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('updated_at', { ascending: false }).order('id')),
    readAllPages(() => client.from('messages').select('id,chat_id')
      .neq('sender_id', userId).is('read_at', null).order('id')),
  ])
  if (!rows.length) return []

  const productIds = [...new Set(rows.map(row => row.product_id).filter(Boolean))]
  const participantIds = [...new Set(rows.flatMap(row => [row.buyer_id, row.seller_id])
    .filter(id => id && id !== userId))]
  const [products, profiles] = await Promise.all([
    loadRelatedRows(client, 'products', '*', productIds),
    loadRelatedRows(client, 'public_profiles', 'id,username', participantIds),
  ])
  const productById = new Map(products.map(product => [product.id, product]))
  const profileById = new Map(profiles.map(profile => [profile.id, profile]))
  const unreadByChat = new Map()
  for (const message of unreadMessages) {
    unreadByChat.set(message.chat_id, (unreadByChat.get(message.chat_id) || 0) + 1)
  }

  return Promise.all(rows.map(async row => {
    const otherId = row.buyer_id === userId ? row.seller_id : row.buyer_id
    let preview = row.last_message
    let previewAt = row.last_message_at
    // Older chats can predate the summary trigger. Read their last message
    // without requiring a data migration or fetching the conversation history.
    if (!previewAt) {
      const { data, error } = await client.from('messages')
        .select('content,attachment_path,created_at').eq('chat_id', row.id)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .limit(1).maybeSingle()
      if (error) throw error
      preview = messagePreview(data)
      previewAt = data?.created_at
    }
    return {
      ...row,
      sellerId: row.seller_id,
      otherUserId: otherId,
      other_user: profileById.get(otherId)?.username || 'User',
      product: productById.get(row.product_id) || null,
      last_message: preview || 'No messages yet',
      last_message_at: previewAt || row.updated_at,
      unread: unreadByChat.get(row.id) || 0,
    }
  }))
}

async function loadRelatedRows(client, table, columns, ids) {
  const rows = []
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data, error } = await client.from(table).select(columns).in('id', ids.slice(offset, offset + 100))
    if (error) throw error
    rows.push(...(data || []))
  }
  return rows
}

export async function getUnreadMessageCount(client, userId) {
  const { count, error } = await client.from('messages')
    .select('id', { count: 'exact', head: true })
    .neq('sender_id', userId).is('read_at', null)
  if (error) throw error
  return count || 0
}

export function loadConversationMessages(client, chatId) {
  return readAllPages(() => client.from('messages').select('*').eq('chat_id', chatId)
    .order('created_at').order('id'))
}

export async function markConversationMessagesRead(client, chatId, userId, messageIds) {
  const readAt = new Date().toISOString()
  for (let offset = 0; offset < messageIds.length; offset += 100) {
    const { error } = await client.from('messages').update({ read_at: readAt })
      .eq('chat_id', chatId).neq('sender_id', userId)
      .in('id', messageIds.slice(offset, offset + 100)).is('read_at', null)
    if (error) throw error
  }
}

export function createAttachmentUrlCache(client, now = Date.now) {
  const entries = new Map()
  const pending = new Map()
  return {
    async get(path) {
      const cached = entries.get(path)
      if (cached && cached.expiresAt > now() + 60000) return cached.url
      if (pending.has(path)) return pending.get(path)
      const request = (async () => {
        const { data, error } = await client.storage.from('chat-attachments').createSignedUrl(path, 3600)
        if (error || !data?.signedUrl) throw error || new Error('Attachment unavailable')
        entries.set(path, { url: data.signedUrl, expiresAt: now() + 3600000 })
        return data.signedUrl
      })()
      pending.set(path, request)
      try { return await request } finally { pending.delete(path) }
    },
  }
}
