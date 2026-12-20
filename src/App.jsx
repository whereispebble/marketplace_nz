/**
 * Rutas de la aplicacion.
 *
 * Define que pagina responde a cada direccion y cuales exigen sesion iniciada.
 * Las privadas van envueltas en RequireAuth, que redirige al login cuando no
 * hay usuario. La proteccion real de los datos esta en las politicas RLS de
 * Supabase; esto solo evita que alguien aterrice en una pantalla vacia.
 */

import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, useLocation, useNavigate, Link } from 'react-router-dom'
import RequireAuth from './components/RequireAuth'
import CookieConsent from './components/CookieConsent'
import DevToolbar from './components/DevToolbar'
import PageSkeleton from './components/PageSkeleton'
import Home from './pages/Home'
import Login from './pages/Login'
import { supabase } from './services/supabase'
const PasswordRecovery = lazy(() => import('./pages/PasswordRecovery'))
const Register = lazy(() => import('./pages/Register'))
const ProductDetail = lazy(() => import('./pages/ProductDetail'))
const NewProduct = lazy(() => import('./pages/NewProduct'))
const Profile = lazy(() => import('./pages/Profile'))
const Favorites = lazy(() => import('./pages/Favorites'))
const Chat = lazy(() => import('./pages/Chat'))
const HowItWorks = lazy(() => import('./pages/HowItWorks'))
const Help = lazy(() => import('./pages/Help'))
const Moderation = lazy(() => import('./pages/Moderation'))
const Legal = lazy(() => import('./pages/Legal'))

function App() {
  return (
    <BrowserRouter>
      <CookieConsent>
        <ScrollToTop />
        <PasswordRecoveryRedirect />
        <RouteLoadingBoundary>
          <Routes>
            {/* Portada publica: se puede explorar y abrir anuncios sin cuenta. */}
            <Route path="/" element={<Home />} />

            {/* Publicas: cualquiera puede verlas, con o sin cuenta. */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<PasswordRecovery key="request" />} />
            <Route path="/reset-password" element={<PasswordRecovery key="reset" reset />} />
            <Route path="/product/:id" element={<ProductDetail />} />
            <Route path="/how-it-works" element={<HowItWorks />} />
            <Route path="/help" element={<Help />} />
            <Route path="/privacy" element={<Legal document="privacy" />} />
            <Route path="/terms" element={<Legal document="terms" />} />
            {/* Perfil publico de un vendedor: sus anuncios, sin datos de contacto. */}
            <Route path="/profile/:sellerId" element={<Profile />} />

            {/* Privadas: tocan datos de la cuenta, asi que exigen sesion. */}
            <Route path="/new-product" element={<RequireAuth><NewProduct /></RequireAuth>} />
            <Route path="/product/:id/edit" element={<RequireAuth><NewProduct /></RequireAuth>} />
            <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
            <Route path="/favorites" element={<RequireAuth><Favorites /></RequireAuth>} />
            <Route path="/chats" element={<RequireAuth><Chat /></RequireAuth>} />
            <Route path="/chats/:chatId" element={<RequireAuth><Chat /></RequireAuth>} />
            <Route path="/moderation" element={<RequireAuth><Moderation /></RequireAuth>} />
            <Route path="*" element={<main className="container page-section"><h1>Page not found</h1><Link to="/">Browse vehicles</Link></main>} />
          </Routes>
        </RouteLoadingBoundary>

        {/* Panel de desarrollo. Devuelve null salvo en local con
            VITE_DEV_LOGIN=true, y no llega al paquete de produccion. */}
        <DevToolbar />
      </CookieConsent>
    </BrowserRouter>
  )
}

function RouteLoadingBoundary({ children }) {
  const { pathname } = useLocation()
  const section = pathname.endsWith('/edit') ? 'listing-editor' : pathname.split('/')[1]
  return <Suspense key={section} fallback={<PageSkeleton />}>{children}</Suspense>
}

function PasswordRecoveryRedirect() {
  const navigate = useNavigate()

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY' && window.location.pathname !== '/reset-password') {
        navigate('/reset-password', { replace: true })
      }
    })
    return () => data.subscription.unsubscribe()
  }, [navigate])

  return null
}

/**
 * Al cambiar de ruta la pagina vuelve arriba. Sin esto, entrar en un anuncio
 * desde la mitad de la parrilla deja la ficha empezada por el medio.
 */
function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

export default App
