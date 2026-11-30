import { supabase } from './supabase'
import { isDevSessionActive } from './devAuth'
import { isUuid } from './validation'

const pendingCounts = new Map()
let flushScheduled = false

async function flushCounts() {
  flushScheduled = false
  const batch = new Map(pendingCounts)
  pendingCounts.clear()
  const ids = [...batch.keys()]
  for (let offset = 0; offset < ids.length; offset += 100) {
    const chunk = ids.slice(offset, offset + 100)
    try {
      const { data, error } = await supabase.rpc('get_product_engagement_batch', { p_product_ids: chunk })
      if (error) throw error
      const rows = new Map((data || []).map(row => [row.product_id, row]))
      for (const id of chunk) {
        const row = rows.get(id)
        for (const request of batch.get(id)) {
          if (row) request.resolve({ views: Number(row.view_count), saves: Number(row.favorite_count) })
          else request.reject(new Error('Listing counts unavailable'))
        }
      }
    } catch (error) {
      for (const id of chunk) for (const request of batch.get(id)) request.reject(error)
    }
  }
}

export async function getProductEngagement(product, recordView = true) {
  if (!product) return { views: 0, saves: 0 }
  if (isDevSessionActive() || !isUuid(product.id)) {
    return {
      views: Number(product.views || 0),
      saves: Number(product.favorite_count || product.favoriteCount || 0),
    }
  }

  if (!recordView) {
    return new Promise((resolve, reject) => {
      const requests = pendingCounts.get(product.id) || []
      requests.push({ resolve, reject })
      pendingCounts.set(product.id, requests)
      if (!flushScheduled) {
        flushScheduled = true
        setTimeout(flushCounts, 0)
      }
    })
  }

  const { data, error } = await supabase.rpc('get_product_engagement', {
    p_product_id: product.id,
    p_record_view: recordView,
  })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Listing counts unavailable')
  return { views: Number(row?.view_count || 0), saves: Number(row?.favorite_count || 0) }
}
