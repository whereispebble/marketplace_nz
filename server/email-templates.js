import { isUuid } from '../src/services/validation.js'

const SITE = 'https://www.roadmarket.co.nz'
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character])

function emailFrame({ preheader, label, title, content, buttonLabel, buttonUrl, footer }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title.replace(/<br>/g, ' ')}</title></head>
<body style="margin:0;padding:0;background:#f7f5ef;color:#102a24;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f7f5ef">${preheader}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f5ef"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px">
<tr><td style="padding:4px 0 24px"><a href="${SITE}" style="text-decoration:none"><img src="${SITE}/branding/roadmarket-logo-con-nombre.png" width="232" height="36" alt="RoadMarket" style="display:block;border:0;width:232px;max-width:100%;height:auto"></a></td></tr>
<tr><td style="padding:0;background:#fffefb;border:1px solid #d6e1d8;border-radius:20px;overflow:hidden">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td height="5" style="background:#087044;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:34px 28px 32px"><p style="margin:0 0 16px;font-size:11px;line-height:16px;letter-spacing:2px;font-weight:bold;color:#087044">${label}</p>
<h1 style="margin:0 0 20px;font-size:30px;line-height:36px;letter-spacing:-0.8px;color:#102a24">${title}</h1>
${content}
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:28px 0"><tr><td bgcolor="#087044" style="border-radius:12px;mso-padding-alt:16px 24px"><a href="${buttonUrl}" style="display:inline-block;padding:16px 24px;border:1px solid #087044;border-radius:12px;font-size:15px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none">${buttonLabel}&nbsp; &#8594;</a></td></tr></table>
<p style="margin:0;font-size:13px;line-height:21px;color:#4e6258">${footer}</p></td></tr></table></td></tr>
<tr><td style="padding:24px 4px 8px"><p style="margin:0 0 8px;font-size:12px;line-height:18px;color:#4e6258">RoadMarket &middot; Cars &amp; campers in New Zealand</p><p style="margin:0;font-size:12px;line-height:18px;color:#4e6258">An automatic email from RoadMarket. Please do not reply.<br>Need a hand? <a href="${SITE}/help#contact" style="color:#087044;text-decoration:underline">Contact support</a></p></td></tr>
</table></td></tr></table></body></html>`
}

export function renderMessageEmail({ chat_id, sender_name, product_title, unread_count }) {
  if (!isUuid(chat_id)) throw new Error('Invalid conversation')
  const sender = String(sender_name || 'Someone').slice(0, 100)
  const product = String(product_title || 'your conversation').slice(0, 180)
  const count = Math.max(1, Math.floor(Number(unread_count) || 1))
  const url = `${SITE}/chats/${chat_id}`
  return {
    subject: 'You have a new message on RoadMarket',
    text: `${sender} sent you a message about ${product}.\n\n${count} unread message${count === 1 ? '' : 's'} in this conversation.\n\nOpen conversation: ${url}\n\nReply in RoadMarket. This automatic email does not accept chat replies.\nContact support: ${SITE}/help#contact`,
    html: emailFrame({
      preheader: `${escapeHtml(sender)} has been in touch. Open RoadMarket to reply.`,
      label: 'YOUR ROADMARKET INBOX',
      title: 'You have a<br>new message.',
      content: `<p style="margin:0 0 22px;font-size:16px;line-height:26px;color:#4e6258"><strong style="color:#102a24">${escapeHtml(sender)}</strong> has sent you a message on RoadMarket.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#e8f2eb;border-radius:12px"><tr><td style="padding:18px 20px"><p style="margin:0 0 6px;font-size:11px;line-height:16px;letter-spacing:1px;color:#4e6258">YOUR CONVERSATION</p><p style="margin:0 0 8px;font-size:18px;line-height:25px;font-weight:bold;color:#102a24">${escapeHtml(product)}</p><p style="margin:0;font-size:13px;line-height:20px;color:#4e6258">${count} unread message${count === 1 ? '' : 's'}</p></td></tr></table>`,
      buttonLabel: 'Open conversation', buttonUrl: url,
      footer: 'Keep the conversation going in RoadMarket. Your messages stay in your chat, ready when you are.',
    }),
  }
}

export function renderRecoveryEmail() {
  return emailFrame({
    preheader: 'Reset your password and get back to RoadMarket.', label: 'ACCOUNT RECOVERY',
    title: 'Let’s get you<br>back on the road.',
    content: '<p style="margin:0 0 18px;font-size:16px;line-height:26px;color:#4e6258">We received a request to reset your RoadMarket password. Use the button below to choose a new one.</p><p style="margin:0;font-size:14px;line-height:23px;color:#4e6258">This link is personal to your account. Keep it to yourself.</p>',
    buttonLabel: 'Reset password', buttonUrl: '{{ .ConfirmationURL }}',
    footer: 'Didn’t request this? You can ignore this email. Your password will stay the same. If the link has expired, request a new one from the sign-in page.',
  })
}
