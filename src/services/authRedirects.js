import { safeInternalPath } from './validation.js'

const RETURN_KEY = 'roadmarket.authReturn'

export function getLoginDestination(from, storage) {
  let saved
  try { saved = storage?.getItem(RETURN_KEY) } catch { /* Storage may be disabled. */ }
  const path = safeInternalPath(from || saved)
  return ['/login', '/register'].includes(path.split(/[?#]/)[0]) ? '/' : path
}

export function rememberLoginDestination(path, storage) {
  try { storage?.setItem(RETURN_KEY, getLoginDestination(path)) } catch { /* Optional across OAuth redirects. */ }
}

export function clearLoginDestination(storage) {
  try { storage?.removeItem(RETURN_KEY) } catch { /* Storage may be disabled. */ }
}

export function getAuthRedirectUrl(path = '/', origin = window.location.origin) {
  return `${origin}${safeInternalPath(path)}`
}

export function hasAuthLinkError({ search, hash }) {
  return [search, hash].some(value => {
    const params = new URLSearchParams(value.slice(1))
    return params.has('error') || params.has('error_code')
  })
}
