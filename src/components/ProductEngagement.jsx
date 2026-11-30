import { FiEye, FiHeart } from 'react-icons/fi'
import { useProductEngagement } from '../hooks/useProductEngagement'

export default function ProductEngagement({ product, recordView = false, viewerId, liked = false, detail = false }) {
  const metrics = useProductEngagement(product, { recordView, viewerId })
  return (
    <span className={detail ? 'media-viewer-engagement' : 'product-engagement'}
      aria-label={metrics ? `${metrics.views} users viewed, ${metrics.saves} users liked` : 'Views and likes are currently unavailable'}>
      <span><FiEye aria-hidden="true" />{metrics?.views ?? '—'}</span>
      <span><FiHeart aria-hidden="true" fill={liked ? 'currentColor' : 'none'} />{metrics?.saves ?? '—'}</span>
    </span>
  )
}
