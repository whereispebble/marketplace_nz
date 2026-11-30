export default function NotificationBadge({ count, inline = false }) {
  if (!count) return null
  return <span className={`notification-badge${inline ? ' notification-badge-inline' : ''}`} aria-hidden="true">
    {count > 99 ? '99+' : count}
  </span>
}
