import { env } from 'node:process'
import { timingSafeEqual } from 'node:crypto'
import nodemailer from 'nodemailer'
import { SUPPORT_EMAIL, SUPPORT_TOPICS } from '../src/constants/support.js'
import { isUuid } from '../src/services/validation.js'

const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
const text = value => typeof value === 'string' ? value.trim() : ''

function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return null
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null
  } catch {
    return null
  }
}

function requirePost(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method === 'POST') return true
  res.setHeader('Allow', 'POST')
  res.status(405).json({ error: 'Method not allowed' })
  return false
}

export async function verifySupportChallenge(token, secret, allowedHosts) {
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(4500),
  })
  if (!response.ok) throw new Error('Challenge verification unavailable')
  const result = await response.json()
  return result.success === true && result.action === 'support'
    && allowedHosts.includes(result.hostname)
}

async function sendViaResend({ address, recipient, apiKey }, message) {
  const transport = nodemailer.createTransport({
    host: 'smtp.resend.com',
    port: 465,
    secure: true,
    auth: { user: 'resend', pass: apiKey },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  const result = await transport.sendMail({
    from: { name: 'RoadMarket', address },
    to: [{ address: recipient }],
    ...message,
  })
  if (!result.accepted?.length) throw new Error('Resend did not accept the notification')
}

function readConfig(settings) {
  return {
    address: text(settings.MAIL_FROM_ADDRESS) || 'no-reply@roadmarket.co.nz',
    recipient: SUPPORT_EMAIL,
    apiKey: text(settings.RESEND_API_KEY),
  }
}

function mailEnabled(config) {
  return emailPattern.test(config.address) && Boolean(config.apiKey)
}

export function makeSupportHandler({ settings = env, verify = verifySupportChallenge, send = sendViaResend } = {}) {
  return async function support(req, res) {
    if (!requirePost(req, res)) return
    const config = readConfig(settings)
    const secret = text(settings.TURNSTILE_SECRET_KEY)
    const allowedHosts = (settings.SUPPORT_ALLOWED_HOSTS || '').split(',').map(host => host.trim()).filter(Boolean)
    if (!mailEnabled(config) || !secret || !allowedHosts.length) {
      return res.status(503).json({ error: 'The form is unavailable. Please email support directly.' })
    }

    const body = readJson(req)
    const name = text(body?.name)
    const email = text(body?.email)
    const topic = text(body?.topic)
    const message = text(body?.message)
    const token = text(body?.token)
    if (!name || name.length > 100 || !emailPattern.test(email) || email.length > 254
      || !Object.hasOwn(SUPPORT_TOPICS, topic) || !message || message.length > 3000
      || !token || token.length > 2048) {
      return res.status(400).json({ error: 'Check your name, email, topic and message, then complete the verification.' })
    }

    try {
      if (!await verify(token, secret, allowedHosts)) {
        return res.status(400).json({ error: 'Verification expired or failed. Please verify again.' })
      }
      await send(config, {
        replyTo: { address: email },
        subject: `[RoadMarket support] ${SUPPORT_TOPICS[topic]}`,
        text: `Name: ${name}\nReply address: ${email}\nTopic: ${SUPPORT_TOPICS[topic]}\n\n${message}`,
      })
      return res.status(200).json({ received: true })
    } catch {
      // Do not log user messages, addresses, verification tokens or credentials.
      console.error('RoadMarket support delivery failed')
      return res.status(502).json({ error: 'We could not confirm delivery. Please try again or email support directly.' })
    }
  }
}

function validBearer(header, secret) {
  if (typeof header !== 'string' || secret.length < 32) return false
  const expected = new TextEncoder().encode(`Bearer ${secret}`)
  const received = new TextEncoder().encode(header)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

export function makeModerationAlertHandler({ settings = env, send = sendViaResend } = {}) {
  return async function moderationAlerts(req, res) {
    if (!requirePost(req, res)) return
    if (!validBearer(req.headers.authorization, text(settings.MODERATION_ALERT_SECRET))) {
      return res.status(401).json({ error: 'Unauthorised' })
    }
    const config = readConfig(settings)
    if (!mailEnabled(config)) return res.status(503).json({ error: 'Delivery is unavailable' })

    const ids = readJson(req)?.caseIds
    if (!Array.isArray(ids) || !ids.length || ids.length > 20 || !ids.every(isUuid)) {
      return res.status(400).json({ error: 'Invalid case references' })
    }
    try {
      await send(config, {
        subject: '[RoadMarket moderation] New cases to review',
        text: ['Open the private moderation queue in RoadMarket.', '', ...new Set(ids)].join('\n'),
      })
      return res.status(200).json({ delivered: true })
    } catch {
      console.error('RoadMarket moderation alert delivery failed')
      return res.status(502).json({ error: 'Delivery could not be confirmed' })
    }
  }
}
