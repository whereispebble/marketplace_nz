import { useLocation } from 'react-router-dom'
import Navbar from './Navbar'
import Footer from './Footer'
import { ConversationSkeleton, DetailSkeleton, FormSkeleton, InboxSkeleton, ListSkeleton, ProfileHeaderSkeleton, VehicleGridSkeleton } from './Skeletons'

export default function PageSkeleton() {
  const { pathname, search } = useLocation()
  const section = pathname.split('/')[1]

  if (['login', 'register', 'forgot-password', 'reset-password'].includes(section)) {
    return <main className="form-shell"><div className="panel panel-pad auth-card"><FormSkeleton /></div></main>
  }

  const isEditor = section === 'new-product' || pathname.endsWith('/edit')
  const openChat = pathname.startsWith('/chats/') || new URLSearchParams(search).has('productId')

  return (
    <div className="app-shell">
      <Navbar compact />
      <main className={`container page-section${section === 'profile' ? ' profile-page' : ''}`}>
        {section === 'chats' ? (
          <section className={`chat-layout${openChat ? ' is-chat-open' : ''}`}>
            <aside className="panel chat-list"><h1 className="section-title panel-pad">Inbox</h1><InboxSkeleton /></aside>
            <section className="panel chat-main"><ConversationSkeleton /></section>
          </section>
        ) : section === 'profile' ? (
          <div className="skeleton-stack"><ProfileHeaderSkeleton /><VehicleGridSkeleton count={4} /></div>
        ) : isEditor ? (
          <div className="skeleton-stack">
            <h1 className="page-title">{section === 'new-product' ? 'List a vehicle' : 'Edit listing'}</h1>
            <div className="panel panel-pad"><FormSkeleton label="Loading listing" /></div>
          </div>
        ) : section === 'product' ? (
          <DetailSkeleton />
        ) : section === 'favorites' ? (
          <div className="skeleton-stack"><h1 className="page-title">Saved vehicles</h1><VehicleGridSkeleton label="Loading saved vehicles" /></div>
        ) : (
          <ListSkeleton label="Loading page" />
        )}
      </main>
      <Footer />
    </div>
  )
}
