import { env } from 'node:process'
import { timingSafeEqual } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { isUuid } from '../src/services/validation.js'
import { readMailConfig, mailEnabled, sendMail } from './mail.js'
import { renderMessageEmail } from './email-templates.js'

function authorised(header, secret) {
  if (typeof header !== 'string' || typeof secret !== 'string' || secret.length < 32) return false
  const expected = new TextEncoder().encode(`Bearer ${secret}`)
  const received = new TextEncoder().encode(header)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

export function makeMessageNotificationHandler({ settings = env, database, send = sendMail } = {}) {
  return async function messageNotifications(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return res.status(405).json({ error: 'Method not allowed' })
    }
    if (!authorised(req.headers.authorization, settings.MESSAGE_EMAIL_SECRET)) {
      return res.status(401).json({ error: 'Unauthorised' })
    }
    const url = settings.SUPABASE_URL || settings.NEXT_PUBLIC_SUPABASE_URL || settings.VITE_SUPABASE_URL
    const key = settings.SUPABASE_SERVICE_ROLE_KEY || settings.SUPABASE_SECRET_KEY
    if (!mailEnabled(readMailConfig(settings)) || (!database && (!url || !key))) {
      return res.status(503).json({ error: 'Notification delivery unavailable' })
    }
    try {
      const db = database || createClient(url.replace(/\/rest\/v1\/?$/i, ''), key, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { data: jobs, error } = await db.rpc('claim_chat_email_notifications', { p_limit: 5 })
      if (error) throw error
      const results = await Promise.allSettled((jobs || []).map(async job => {
        if (!isUuid(job.notification_id) || !isUuid(job.lease_id)) throw new Error('Invalid delivery')
        let delivered = false
        try {
          if (!/^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(job.recipient_email)) throw new Error('Invalid recipient')
          await send(readMailConfig(settings, job.recipient_email), {
            ...renderMessageEmail(job),
            headers: { 'Resend-Idempotency-Key': `chat-message/${job.notification_id}` },
          })
          delivered = true
        } catch {
          // The queue keeps the same delivery ID and payload when retrying.
        }
        const { data: recorded, error: finishError } = await db.rpc('finish_chat_email_notification', {
          p_notification_id: job.notification_id, p_lease_id: job.lease_id, p_delivered: delivered,
        })
        if (finishError || !recorded) throw new Error('Delivery outcome could not be recorded')
        return delivered
      }))
      const sent = results.filter(result => result.status === 'fulfilled' && result.value).length
      return res.status(sent === results.length ? 200 : 502).json({ sent, failed: results.length - sent })
    } catch {
      console.error('RoadMarket message notification delivery failed')
      return res.status(502).json({ error: 'Delivery could not be confirmed' })
    }
  }
}
