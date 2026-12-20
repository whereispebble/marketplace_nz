const INVALID_SIGN_IN = 'Check your username or email and password, then try again.'
const USERNAME_UNAVAILABLE = 'Username sign-in is temporarily unavailable. Try signing in with your email.'
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/

export async function signInWithIdentifier(supabase, identifier, password) {
  const emailResult = EMAIL_PATTERN.test(identifier)
    ? await supabase.auth.signInWithPassword({ email: identifier, password })
    : null
  // Older accounts may have chosen a username that looks like an email address.
  if (emailResult && emailResult.error?.code !== 'invalid_credentials') return emailResult

  const response = await fetch('/api/username-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: identifier, password }),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null)

  if (response?.status === 401 || response?.status === 400) throw new Error(INVALID_SIGN_IN)
  if (response?.status === 429) throw new Error('Too many sign-in attempts. Please wait a few minutes and try again.')

  const session = response?.ok ? await response.json().catch(() => null) : null
  if (!session?.access_token || !session.refresh_token) {
    if (emailResult) return emailResult
    throw new Error(USERNAME_UNAVAILABLE)
  }
  return supabase.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token })
}
