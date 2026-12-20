const HOME_INTRO_KEY = 'roadmarket:home-intro-seen'
let seenInPage = false

export function hasSeenHomeIntro() {
  if (seenInPage) return true
  try { return sessionStorage.getItem(HOME_INTRO_KEY) === '1' } catch { return false }
}

export function markHomeIntroSeen() {
  seenInPage = true
  try { sessionStorage.setItem(HOME_INTRO_KEY, '1') } catch { /* Storage may be blocked. */ }
}
