import { isIP } from 'node:net'
import { env } from 'node:process'
import { createClient } from '@supabase/supabase-js'
import { isSecureServiceUrl } from '../src/services/runtimeConfig.js'

const INVALID_CREDENTIALS = 'invalid_credentials'
const UNAVAILABLE = 'sign_in_unavailable'

export function makeUsernameLoginHandler({ settings = env, connect = createClient } = {}) {
  return async function usernameLogin(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      return res.status(405).json({ error: 'method_not_allowed' })
    }
    const contentType = req.headers['content-type']
    if (typeof contentType !== 'string' || contentType.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return res.status(415).json({ error: 'unsupported_media_type' })
    }

    const { username, password } = req.body ?? {}
    const name = typeof username === 'string' ? username.trim() : ''
    if (!name || name.length > 512 || name.includes('\0') || typeof password !== 'string' || !password || password.length > 4096) {
      return res.status(400).json({ error: INVALID_CREDENTIALS })
    }

    const rawUrl = settings.SUPABASE_URL || settings.NEXT_PUBLIC_SUPABASE_URL || settings.VITE_SUPABASE_URL
    const url = rawUrl?.replace(/\/+$/, '').replace(/\/rest\/v1$/, '')
    const key = settings.SUPABASE_SECRET_KEY || settings.SUPABASE_SERVICE_ROLE_KEY
    if (!key || !isSecureServiceUrl(url, settings.NODE_ENV === 'development')) {
      return res.status(503).json({ error: UNAVAILABLE })
    }

    const clientIp = req.headers['x-vercel-forwarded-for']
    const forwardClientIp = settings.VERCEL === '1' && key.startsWith('sb_secret_') && typeof clientIp === 'string' && isIP(clientIp)
    try {
      const supabase = connect(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { headers: forwardClientIp ? { 'Sb-Forwarded-For': clientIp } : {} },
      })
      // Match the whole username, including any punctuation used by older accounts.
      const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const { data: profile, error: profileError } = await supabase.from('public_profiles')
        .select('id').filter('username', 'imatch', `^${literal}$`).maybeSingle()
      if (profileError) throw profileError
      if (!profile) return res.status(401).json({ error: INVALID_CREDENTIALS })

      const { data: account, error: lookupError } = await supabase.auth.admin.getUserById(profile.id)
      if (lookupError && lookupError.status !== 404) throw lookupError
      if (!account?.user?.email) return res.status(401).json({ error: INVALID_CREDENTIALS })

      const { data, error } = await supabase.auth.signInWithPassword({ email: account.user.email, password })
      if (error?.status === 429) return res.status(429).json({ error: 'too_many_attempts' })
      if (error && (error.status == null || error.status >= 500)) throw error
      if (error || data?.user?.id !== profile.id || !data.session) {
        return res.status(401).json({ error: INVALID_CREDENTIALS })
      }

      const { access_token, refresh_token } = data.session
      if (!access_token || !refresh_token) throw new Error('Session is incomplete')
      return res.status(200).json({ access_token, refresh_token })
    } catch {
      return res.status(503).json({ error: UNAVAILABLE })
    }
  }
}
