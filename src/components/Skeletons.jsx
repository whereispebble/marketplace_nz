export function Skeleton({ className = '' }) {
  return <span aria-hidden="true" className={`skeleton ${className}`} />
}

export function LoadingRegion({ label, className = '', children }) {
  return (
    <div className={className}>
      <span className="sr-only" role="status">{label}</span>
      <div aria-hidden="true" aria-busy="true">{children}</div>
    </div>
  )
}

export function VehicleGridSkeleton({ label = 'Loading vehicles', gridClassName = 'products-grid', count = 6 }) {
  return (
    <LoadingRegion label={label}>
      <div className={gridClassName}>
        {Array.from({ length: count }, (_, index) => (
          <div className="product-card vehicle-skeleton" key={index}>
            <Skeleton className="skeleton-vehicle-photo" />
            <div className="skeleton-stack vehicle-skeleton-copy">
              <Skeleton className="skeleton-line skeleton-price" />
              <Skeleton className="skeleton-line skeleton-wide" />
              <Skeleton className="skeleton-line skeleton-medium" />
            </div>
          </div>
        ))}
      </div>
    </LoadingRegion>
  )
}

export function InboxSkeleton({ label = 'Loading conversations', count = 5 }) {
  return (
    <LoadingRegion label={label}>
      {Array.from({ length: count }, (_, index) => (
        <div className="chat-item inbox-skeleton" key={index}>
          <Skeleton className="skeleton-chat-avatar" />
          <div className="skeleton-stack">
            <Skeleton className="skeleton-line skeleton-medium" />
            <Skeleton className="skeleton-line skeleton-wide" />
          </div>
          <Skeleton className="skeleton-line skeleton-time" />
        </div>
      ))}
    </LoadingRegion>
  )
}

export function MessagesSkeleton() {
  return (
    <LoadingRegion label="Loading messages" className="messages-skeleton">
      <div className="skeleton-stack skeleton-bubbles">
        <Skeleton />
        <Skeleton />
        <Skeleton />
        <Skeleton />
      </div>
    </LoadingRegion>
  )
}

export function ConversationSkeleton() {
  return (
    <>
      <div className="panel-pad skeleton-profile-head" aria-hidden="true">
        <Skeleton className="skeleton-chat-avatar" />
        <div className="skeleton-stack"><Skeleton className="skeleton-line skeleton-medium" /><Skeleton className="skeleton-line skeleton-wide" /></div>
      </div>
      <div className="messages"><MessagesSkeleton /></div>
      <div className="chat-composer" aria-hidden="true"><Skeleton className="skeleton-field" /></div>
    </>
  )
}

export function DetailSkeleton() {
  return (
    <LoadingRegion label="Loading vehicle">
      <div className="detail-grid">
        <div className="detail-main">
          <Skeleton className="detail-media skeleton-detail-photo" />
          <div className="panel panel-pad detail-description skeleton-stack skeleton-detail-summary">
            <Skeleton className="skeleton-title skeleton-medium" />
            <Skeleton className="skeleton-line skeleton-wide" />
            <Skeleton className="skeleton-line skeleton-medium" />
          </div>
        </div>
        <aside className="detail-sidebar">
          <div className="panel panel-pad detail-price-card skeleton-stack">
            <Skeleton className="skeleton-title skeleton-wide" />
            <Skeleton className="skeleton-title skeleton-medium" />
            <Skeleton className="skeleton-line skeleton-short" />
            <div className="skeleton-fields"><Skeleton /><Skeleton /><Skeleton /><Skeleton /></div>
            <Skeleton className="skeleton-field" />
          </div>
        </aside>
      </div>
    </LoadingRegion>
  )
}

export function ProfileHeaderSkeleton() {
  return (
    <LoadingRegion label="Loading profile">
      <div className="panel panel-pad profile-layout">
        <div className="skeleton-profile-head">
          <Skeleton className="skeleton-profile-avatar" />
          <div className="skeleton-stack"><Skeleton className="skeleton-title skeleton-medium" /><Skeleton className="skeleton-line skeleton-short" /><Skeleton className="skeleton-line skeleton-wide" /></div>
        </div>
        <div className="stats-grid profile-stats">
          <Skeleton className="skeleton-field" /><Skeleton className="skeleton-field" /><Skeleton className="skeleton-field" />
        </div>
      </div>
    </LoadingRegion>
  )
}

export function FormSkeleton({ label = 'Loading form' }) {
  return (
    <LoadingRegion label={label}>
      <div className="skeleton-stack">
        <Skeleton className="skeleton-line skeleton-short" />
        <Skeleton className="skeleton-field" />
        <div className="skeleton-fields"><Skeleton /><Skeleton /></div>
        <Skeleton className="skeleton-field" />
      </div>
    </LoadingRegion>
  )
}

export function ListSkeleton({ label, count = 3 }) {
  return (
    <LoadingRegion label={label}>
      <div className="skeleton-stack">
        {Array.from({ length: count }, (_, index) => (
          <div className="panel panel-pad skeleton-stack" key={index}>
            <Skeleton className="skeleton-line skeleton-medium" />
            <Skeleton className="skeleton-line skeleton-wide" />
            <Skeleton className="skeleton-line skeleton-short" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  )
}
