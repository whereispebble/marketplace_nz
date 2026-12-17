import nodemailer from 'nodemailer'
import { SUPPORT_EMAIL } from '../src/constants/support.js'

export function readMailConfig(settings, recipient = SUPPORT_EMAIL) {
  return {
    address: String(settings.MAIL_FROM_ADDRESS || 'no-reply@roadmarket.co.nz').trim(),
    recipient,
    apiKey: String(settings.RESEND_API_KEY || '').trim(),
  }
}

export function mailEnabled(config) {
  return /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(config.address) && Boolean(config.apiKey)
}

export async function sendMail({ address, recipient, apiKey }, message) {
  const transport = nodemailer.createTransport({
    host: 'smtp.resend.com', port: 465, secure: true,
    auth: { user: 'resend', pass: apiKey },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
    disableFileAccess: true, disableUrlAccess: true,
  })
  const result = await transport.sendMail({
    ...message,
    from: { name: 'RoadMarket', address },
    to: [{ address: recipient }],
  })
  if (!result.accepted?.length) throw new Error('Resend did not accept the notification')
}
