import { useEffect, useState } from 'react'
import { supabase } from '../services/supabase'
import { getUnreadMessageCount, MESSAGES_UPDATED_EVENT } from '../services/messaging'

export function useUnreadMessages(user) {
  const userId = user?.isDevUser ? null : user?.id
  const [result, setResult] = useState({ userId: null, count: 0 })

  useEffect(() => {
    if (!userId) return
    let ignore = false
    let busy = false
    let refreshPending = false
    let timer
    const refresh = async () => {
      if (ignore || document.visibilityState === 'hidden') return
      if (busy) { refreshPending = true; return }
      refreshPending = false
      busy = true
      clearTimeout(timer)
      try {
        const count = await getUnreadMessageCount(supabase, userId)
        if (!ignore && !refreshPending) setResult({ userId, count })
      } catch {
        // Retain the last confirmed count during a temporary connection error.
      } finally {
        busy = false
        if (!ignore) timer = setTimeout(refresh, refreshPending ? 0 : 10000)
      }
    }
    refresh()
    window.addEventListener(MESSAGES_UPDATED_EVENT, refresh)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      ignore = true
      clearTimeout(timer)
      window.removeEventListener(MESSAGES_UPDATED_EVENT, refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [userId])

  return userId && result.userId === userId ? result.count : 0
}
