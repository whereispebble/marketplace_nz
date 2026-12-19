/**
 * Barra superior de navegacion.
 *
 * En escritorio muestra los enlaces de seccion y los accesos de cuenta; en
 * movil muestra el logo, Buy y Sell y el acceso al menu lateral.
 * El prop compact la reduce en las paginas interiores.
 */

import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { FiFileText, FiHeart, FiHome, FiMail, FiMenu, FiPlus, FiShield, FiUser, FiX } from 'react-icons/fi'
import { useSession } from '../services/session'
import BrandLogo from './BrandLogo'
import NotificationBadge from './NotificationBadge'
import { useUnreadMessages } from '../hooks/useUnreadMessages'
import { useModerationAlerts } from '../hooks/useModerationAlerts'

// mobileHidden: los enlaces de seccion adicionales se pasan al panel lateral.
const NAV_LINKS = [
  { to: '/', label: 'Buy', end: true },
  { to: '/new-product', label: 'Sell' },
  { to: '/how-it-works', label: 'How it works', mobileHidden: true },
]

const MENU_SECTIONS = [
  {
    title: 'Marketplace',
    links: [
      { to: '/', label: 'Buy', icon: <FiHome />, end: true },
      { to: '/new-product', label: 'Sell', icon: <FiPlus /> },
      { to: '/how-it-works', label: 'How it works', icon: <FiFileText /> },
      { to: '/help', label: 'Help centre', icon: <FiShield /> },
    ],
  },
  {
    title: 'Your account',
    links: [
      { to: '/profile', label: 'Profile', icon: <FiUser /> },
      { to: '/favorites', label: 'Favorites', icon: <FiHeart /> },
      { to: '/chats', label: 'Messages', icon: <FiMail /> },
    ],
  },
  {
    title: 'Legal',
    links: [
      { to: '/privacy', label: 'Privacy policy', icon: <FiShield /> },
      { to: '/terms', label: 'Terms of use', icon: <FiFileText /> },
    ],
  },
]

export default function Navbar({ compact = false, title }) {
  const { pathname } = useLocation()
  const { user } = useSession()
  const unreadCount = useUnreadMessages(user)
  const newCases = useModerationAlerts(user)
  const moderationLabel = newCases ? `Moderation, ${newCases} new cases` : 'Moderation'
  const [hidden, setHidden] = useState(false)
  const [openPath, setOpenPath] = useState(null)
  const menuOpen = openPath === pathname
  const setMenuOpen = value => setOpenPath((typeof value === 'function' ? value(menuOpen) : value) ? pathname : null)

  useEffect(() => {
    let anchor = Math.max(0, window.scrollY)
    const onScroll = () => {
      const y = Math.max(0, window.scrollY)
      if (y < 60) setHidden(false)
      else if (Math.abs(y - anchor) >= 8) setHidden(y > anchor)
      else return
      anchor = y
    }
    const onResultsScroll = () => {
      anchor = Math.max(0, window.scrollY)
      setHidden(anchor >= 60)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('swapy:results-scroll', onResultsScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('swapy:results-scroll', onResultsScroll)
    }
  }, [pathname])

  const resetHome = event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    try { sessionStorage.removeItem('swapy:home-state:' + (user?.id || 'guest')) } catch { /* optional cache */ }
    setHidden(false)
    setOpenPath(null)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  // Cerrar al navegar, para que el panel no quede abierto sobre la pagina nueva.


  // Con el panel abierto la pagina de detras no debe poder desplazarse.
  useEffect(() => {
    if (!menuOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const handleKeyDown = event => {
      if (event.key === 'Escape') setOpenPath(null)
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  return (
    <>
      <nav className={`topbar ${compact && !title ? 'topbar-compact' : ''} ${hidden && !menuOpen ? 'topbar-hidden' : ''}`}>
        <Link to="/" state={{ resetHome: true }} onClick={resetHome} className="brand" aria-label="RoadMarket home">
          <BrandLogo />
        </Link>

        {title ? (
          <h2 className="section-title" style={{ fontSize: '1.05rem', justifySelf: 'center' }}>{title}</h2>
        ) : (
          <div className="nav-links" aria-label="Sections">
            {NAV_LINKS.map(link => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) => `nav-link ${link.mobileHidden ? 'nav-link-desktop' : ''} ${isActive ? 'is-active' : ''}`.replace(/\s+/g, ' ').trim()}
              >
                {link.label}
              </NavLink>
            ))}
          </div>
        )}

        <button
          className="menu-toggle"
          type="button"
          aria-label={unreadCount ? `Open menu, ${unreadCount} unread messages` : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(true)}
        >
          <FiMenu />
          <NotificationBadge count={unreadCount} />
        </button>

        <div className="nav-actions" aria-label="Main navigation">
          <NavIcon to="/favorites" label="Favorites" icon={<FiHeart />} />
          <NavIcon to="/chats" label="Messages" icon={<FiMail />} unreadCount={unreadCount} />
          {newCases != null && (
            <NavIcon to="/moderation" label="Moderation" accessibleLabel={moderationLabel} icon={<FiShield />} unreadCount={newCases} />
          )}
          <Link to="/profile" className="btn btn-primary nav-profile-btn">
            <FiUser />
            <span className="sell-label-desktop">Profile</span>
          </Link>
        </div>
      </nav>

      {menuOpen && (
        <div className="mobile-menu-overlay" onClick={() => setMenuOpen(false)}>
          <aside
            className="mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            onClick={event => event.stopPropagation()}
          >
            <header className="mobile-menu-head">
              <BrandLogo />
              <button className="icon-btn" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
                <FiX />
              </button>
            </header>

            <div className="mobile-menu-body">
              {MENU_SECTIONS.map(section => (
                <nav className="mobile-menu-section" key={section.title} aria-label={section.title}>
                  <h3>{section.title}</h3>
                  {section.links.map(link => (
                    <NavLink
                      key={`${section.title}-${link.to}`}
                      to={link.to}
                      end={link.end}
                      onClick={() => setMenuOpen(false)}
                      aria-label={link.to === '/chats' && unreadCount ? `Messages, ${unreadCount} unread messages` : undefined}
                      className={({ isActive }) => `mobile-menu-link ${isActive ? 'is-active' : ''}`}
                    >
                      {link.icon}
                      {link.label}
                      {link.to === '/chats' && <NotificationBadge count={unreadCount} inline />}
                    </NavLink>
                  ))}
                </nav>
              ))}
              {newCases != null && (
                <nav className="mobile-menu-section" aria-label="Staff">
                  <NavLink to="/moderation" className="mobile-menu-link" aria-label={moderationLabel}>
                    <FiShield /> Moderation <NotificationBadge count={newCases} inline />
                  </NavLink>
                </nav>
              )}
            </div>

            <footer className="mobile-menu-foot">
              <Link className="btn btn-primary btn-full" to="/new-product">
                <FiPlus />
                List a vehicle
              </Link>
            </footer>
          </aside>
        </div>
      )}
    </>
  )
}

function NavIcon({ to, label, accessibleLabel, icon, className = '', unreadCount = 0 }) {
  return (
    <Link to={to} className={`nav-icon ${className}`.trim()} title={label} aria-label={accessibleLabel || (unreadCount ? `${label}, ${unreadCount} unread messages` : label)}>
      {icon}
      <span className="nav-label">{label}</span>
      <NotificationBadge count={unreadCount} />
    </Link>
  )
}
