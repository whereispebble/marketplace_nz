import { useState } from 'react'
import { getAuthRedirectUrl } from '../services/authRedirects'
import { supabase } from '../services/supabase'

export default function ProfileEmailForm({ currentEmail, onChangeRequested }) {
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (submitting) return
    setError('')
    const newEmail = email.trim()
    if (newEmail.toLowerCase() === currentEmail.toLowerCase()) {
      setError('Enter an email address different from your current one.')
      return
    }

    setSubmitting(true)
    try {
      const { data, error: updateError } = await supabase.auth.updateUser(
        { email: newEmail },
        { emailRedirectTo: getAuthRedirectUrl('/login') },
      )
      if (updateError || !data?.user) throw updateError || new Error('Email change not confirmed by server')

      const confirmedEmail = data.user.email || currentEmail
      onChangeRequested(confirmedEmail, confirmedEmail.toLowerCase() === newEmail.toLowerCase() ? '' : (data.user.new_email || newEmail))
      setEmail('')
    } catch (updateError) {
      setError(updateError?.status === 429
        ? 'Too many requests. Wait a few minutes before trying again.'
        : 'Could not request an email change. Sign in again or try a different email address.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="profile-email-form form-grid" onSubmit={submit}>
      <label className="field-group">
        <span>New email</span>
        <input
          className="field"
          type="email"
          name="email"
          autoComplete="email"
          required
          disabled={submitting}
          value={email}
          onChange={event => { setEmail(event.target.value); setError('') }}
        />
      </label>
      <button className="btn btn-secondary" type="submit" disabled={submitting}>
        {submitting ? 'Sending…' : 'Send confirmation'}
      </button>
      {error && <p className="field-message" role="alert">{error}</p>}
    </form>
  )
}
