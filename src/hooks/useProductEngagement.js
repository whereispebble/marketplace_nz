import { useEffect, useState } from 'react'
import { getProductEngagement } from '../services/productEngagement'
import { FAVORITES_UPDATED_EVENT } from '../services/favorites'

export function useProductEngagement(product, { recordView = false, viewerId } = {}) {
  const [result, setResult] = useState({ id: null, metrics: null })
  useEffect(() => {
    if (!product) return
    let ignore = false
    let timer
    let busy = false
    let refreshPending = false
    let recorded = false
    const refresh = async () => {
      if (ignore || document.visibilityState === 'hidden') return
      if (busy) { refreshPending = true; return }
      refreshPending = false
      clearTimeout(timer)
      busy = true
      try {
        const metrics = await getProductEngagement(product, recordView && !recorded)
        recorded = true
        if (!ignore) setResult({ id: product.id, metrics })
      } catch {
        if (!ignore) setResult({ id: product.id, metrics: null })
      } finally {
        busy = false
        if (!ignore) timer = setTimeout(refresh, refreshPending ? 0 : 30000)
      }
    }
    refresh()
    window.addEventListener(FAVORITES_UPDATED_EVENT, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      ignore = true
      clearTimeout(timer)
      window.removeEventListener(FAVORITES_UPDATED_EVENT, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [product, recordView, viewerId])
  return result.id === product?.id ? result.metrics : null
}
