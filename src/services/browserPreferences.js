import { useSyncExternalStore } from 'react'

const COOKIE_PREFERENCE_KEY = 'roadmarket:cookie-preference:v1'
const COOKIE_PREFERENCE_EVENT = 'roadmarket:cookie-preference-change'
const HOME_STATE_PREFIX = 'swapy:home-state:'
const homeStates = new Map()
let temporaryPreference = null

function readCookiePreference() {
  if (temporaryPreference) return temporaryPreference
  try {
    const preference = localStorage.getItem(COOKIE_PREFERENCE_KEY)
    if (preference === 'accepted' || preference === 'essential') return preference
  } catch { /* Storage can be blocked by the browser. */ }
  return null
}

function subscribeToCookiePreference(onChange) {
  const syncFromOtherTab = event => {
    if (event.key !== COOKIE_PREFERENCE_KEY && event.key !== null) return
    temporaryPreference = null
    onChange()
  }
  window.addEventListener('storage', syncFromOtherTab)
  window.addEventListener(COOKIE_PREFERENCE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', syncFromOtherTab)
    window.removeEventListener(COOKIE_PREFERENCE_EVENT, onChange)
  }
}

export function useCookiePreference() {
  return useSyncExternalStore(subscribeToCookiePreference, readCookiePreference)
}

export function saveCookiePreference(preference) {
  try {
    localStorage.setItem(COOKIE_PREFERENCE_KEY, preference)
    temporaryPreference = null
  } catch {
    temporaryPreference = preference
  }
  if (preference === 'essential') clearStoredHomeStates()
  window.dispatchEvent(new Event(COOKIE_PREFERENCE_EVENT))
}

export function readHomeState(scope) {
  if (homeStates.has(scope)) return homeStates.get(scope)
  if (readCookiePreference() === 'accepted') {
    try {
      const saved = JSON.parse(sessionStorage.getItem(HOME_STATE_PREFIX + scope))
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved
    } catch { /* Missing or invalid browser storage is treated as empty. */ }
  }
  return {}
}

export function saveHomeState(scope, state, preference) {
  homeStates.set(scope, state)
  if (preference !== 'accepted') return
  try {
    sessionStorage.setItem(HOME_STATE_PREFIX + scope, JSON.stringify(state))
  } catch { /* Keep the in-memory state when browser storage is blocked. */ }
}

export function clearHomeState(scope) {
  homeStates.delete(scope)
  try { sessionStorage.removeItem(HOME_STATE_PREFIX + scope) } catch { /* Storage is optional. */ }
}

export function clearStoredHomeStates() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(HOME_STATE_PREFIX)) sessionStorage.removeItem(key)
    }
  } catch { /* Storage is optional. */ }
}

export function clearHomeStates() {
  homeStates.clear()
  clearStoredHomeStates()
}
