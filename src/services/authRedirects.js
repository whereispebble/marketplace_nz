import { safeInternalPath } from './validation.js'

export function getAuthRedirectUrl(path = '/', origin = window.location.origin) {
  return `${origin}${safeInternalPath(path)}`
}

export function hasAuthLinkError({ search, hash }) {
  return [search, hash].some(value => {
    const params = new URLSearchParams(value.slice(1))
    return params.has('error') || params.has('error_code')
  })
}
