import { useEffect, useRef, useState } from 'react'
import { FiArrowRight, FiCheck } from 'react-icons/fi'
import { SUPPORT_TOPICS } from '../constants/support'

const EMPTY_FORM = { name: '', email: '', topic: 'general', message: '' }
let turnstileLoading

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!turnstileLoading) {
    turnstileLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('Verification unavailable'))
      script.onerror = () => {
        script.remove()
        reject(new Error('Verification unavailable'))
      }
      document.head.append(script)
    }).catch(error => {
      turnstileLoading = null
      throw error
    })
  }
  return turnstileLoading
}

function Verification({ siteKey, onToken, onError }) {
  const container = useRef(null)
  useEffect(() => {
    let stopped = false
    let api
    let widget
    loadTurnstile().then(result => {
      if (stopped) return
      api = result
      widget = api.render(container.current, {
        sitekey: siteKey,
        action: 'support',
        size: 'flexible',
        callback: token => { onError(''); onToken(token) },
        'expired-callback': () => onToken(''),
        'error-callback': () => {
          onToken('')
          onError('Verification could not load. Retry or email support directly.')
        },
      })
    }).catch(() => {
      if (!stopped) onError('Verification could not load. Retry or email support directly.')
    })
    return () => {
      stopped = true
      if (widget != null) api.remove(widget)
    }
  }, [siteKey, onToken, onError])
  return <div ref={container} />
}

export default function SupportContactForm({ siteKey }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [token, setToken] = useState('')
  const [verificationError, setVerificationError] = useState('')
  const [challenge, setChallenge] = useState(0)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const sending = useRef(false)

  function resetVerification() {
    setToken('')
    setVerificationError('')
    setChallenge(current => current + 1)
  }

  async function submit(event) {
    event.preventDefault()
    if (sending.current || !token) return
    sending.current = true
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, token }),
        signal: AbortSignal.timeout(25000),
      })
      const payload = await response.json()
      if (!response.ok || !payload.received) throw new Error(payload.error || 'Delivery not confirmed')
      setSent(true)
      setForm(EMPTY_FORM)
    } catch {
      setError('We could not confirm delivery. Try again or email support directly.')
    } finally {
      sending.current = false
      setBusy(false)
      resetVerification()
    }
  }

  function change(event) {
    const { name, value } = event.target
    setForm(current => ({ ...current, [name]: value }))
  }

  if (sent) {
    return (
      <div className="support-receipt" role="status">
        <FiCheck aria-hidden="true" />
        <div><strong>Message received</strong><p>Our team will reply to the email address you provided.</p></div>
        <button type="button" className="btn btn-secondary" onClick={() => setSent(false)}>Send another message</button>
      </div>
    )
  }

  return (
    <form className="support-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="dual-field">
          <label className="field-group">
            <span>Name</span>
            <input className="field" name="name" autoComplete="name" maxLength={100} required value={form.name} onChange={change} />
          </label>
          <label className="field-group">
            <span>Email</span>
            <input className="field" type="email" name="email" autoComplete="email" maxLength={254} required value={form.email} onChange={change} />
          </label>
        </div>
        <label className="field-group">
          <span>Topic</span>
          <select className="field" name="topic" value={form.topic} onChange={change}>
            {Object.entries(SUPPORT_TOPICS).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
          </select>
        </label>
        <label className="field-group">
          <span>Message</span>
          <textarea className="field" name="message" rows={5} maxLength={3000} required value={form.message} onChange={change} />
        </label>
      </fieldset>
      <Verification key={challenge} siteKey={siteKey} onToken={setToken} onError={setVerificationError} />
      {verificationError && (
        <div>
          <p role="alert" className="form-error">{verificationError}</p>
          <button type="button" className="btn btn-secondary" onClick={resetVerification}>Retry verification</button>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={!token || busy}>
        {busy ? 'Sending…' : 'Send message'} <FiArrowRight aria-hidden="true" />
      </button>
    </form>
  )
}
