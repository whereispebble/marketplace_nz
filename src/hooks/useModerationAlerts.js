import { useEffect, useState } from 'react'
import { supabase } from '../services/supabase'

export const MODERATION_UPDATED_EVENT = 'roadmarket:moderation-updated'

export function useModerationAlerts(user) {
  const userId = user?.isDevUser ? null : user?.id
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!userId) return
    let stopped = false
    let busy = false
    let timer
    let moderator = false

    async function refresh() {
      if (stopped || busy || document.hidden) return
      clearTimeout(timer)
      busy = true
      try {
        const { data, error } = await supabase.rpc('moderation_alert_count')
        if (stopped || error) return
        moderator = Number.isInteger(data)
        setResult({ userId, count: moderator ? data : null })
      } catch {
        // Keep the last successful alert until the next refresh.
      } finally {
        busy = false
        if (!stopped && moderator) timer = setTimeout(refresh, 30000)
      }
    }

    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener(MODERATION_UPDATED_EVENT, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener(MODERATION_UPDATED_EVENT, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [userId])

  return userId && result?.userId === userId ? result.count : null
}
