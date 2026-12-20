/**
 * Pagina de inicio de sesion.
 *
 * Supabase Auth comprueba la contrasena y crea la sesion, tanto para el acceso
 * por correo como para el acceso por nombre de usuario.
 */

import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { FaGoogle } from 'react-icons/fa'
import { FiArrowRight, FiEye, FiEyeOff, FiLock, FiMail } from 'react-icons/fi'
import { getAuthErrorMessage, supabase } from '../services/supabase'
import { signInWithIdentifier } from '../services/passwordSignIn'
import { getAuthRedirectUrl, hasAuthLinkError, getLoginDestination, rememberLoginDestination, clearLoginDestination } from '../services/authRedirects'
import { useSession } from '../services/session'
import Footer from '../components/Footer'
import BrandLogo from '../components/BrandLogo'
import LoadingScreen from '../components/LoadingScreen'
import { markHomeIntroSeen } from '../services/homeIntro'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, loading: sessionLoading } = useSession()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [destination] = useState(() => getLoginDestination(location.state?.from, window.sessionStorage))

  /**
   * Con sesion ya iniciada esta pantalla no pinta nada, asi que se sale de
   * ella. Cubre tres casos: volver al login teniendo sesion, identificarse con
   * un proveedor externo (que no pasa por handleLogin) y activar la sesion de
   * prueba de desarrollo desde aqui.
   */
  useEffect(() => {
    if (sessionLoading || !user) return
    markHomeIntroSeen()
    clearLoginDestination(window.sessionStorage)
    navigate(destination, { replace: true })
  }, [user, sessionLoading, navigate, destination])

  const handleLogin = async event => {
    event.preventDefault()
    const nameOrEmail = identifier.trim()
    if (loading) return
    if (!nameOrEmail || !password) { setError('Please fill in all fields'); return }
    setLoading(true)
    setError('')
    try {
      const { error } = await signInWithIdentifier(supabase, nameOrEmail, password)
      if (error) {
        setError(getAuthErrorMessage(error))
        setLoading(false)
        return
      }
    } catch (authError) {
      setError(getAuthErrorMessage(authError))
      setLoading(false)
      return
    }
    clearLoginDestination(window.sessionStorage)
    markHomeIntroSeen()
    navigate(destination, { replace: true })
  }

  const handleGoogleSignIn = async () => {
    setLoading(true)
    setError('')
    try {
      rememberLoginDestination(destination, window.sessionStorage)
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: getAuthRedirectUrl('/login') },
      })
      if (error) {
        setError(getAuthErrorMessage(error))
        setLoading(false)
      }
    } catch (authError) {
      setError(getAuthErrorMessage(authError))
      setLoading(false)
    }
  }

  if (loading) return <LoadingScreen label="Signing in to RoadMarket" />

  return (
    <div className="login-photo-shell">
    <main className="form-shell">
      <section className="panel panel-pad auth-card">
        <div className="login-heading">
          <Link to="/" className="brand" aria-label="RoadMarket home">
            <BrandLogo />
          </Link>
          <h1 className="section-title">Welcome back</h1>
          <p className="section-subtitle">Buy and sell cars &amp; campers in New Zealand.</p>
        </div>

        {(error || hasAuthLinkError(location)) && (
          <div className="alert" role="alert">{error || 'This sign-in link is invalid or expired. Try signing in again.'}</div>
        )}

        <button className="social-auth-btn" type="button" disabled={loading} onClick={handleGoogleSignIn}>
          <FaGoogle aria-hidden="true" />
          Continue with Google
        </button>

        <div className="auth-divider"><span>or sign in with a password</span></div>

        <form className="form-grid" onSubmit={handleLogin}>
          <label className="field-group">
            <span>Username or email</span>
            <input className="field" type="text" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={event => setIdentifier(event.target.value)} />
          </label>
          <label className="field-group">
            <span>Password</span>
            <div className="password-field">
              <input
                className="field"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="current-password"
                placeholder="Password"
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
              <button
                className="password-toggle"
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(current => !current)}
              >
                {showPassword ? <FiEyeOff /> : <FiEye />}
              </button>
            </div>
          </label>
          <button className="btn btn-primary btn-full" type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in'}
            {loading ? null : <FiArrowRight />}
          </button>
        </form>

        <div className="stats-grid login-trust">
          <div className="stat-box"><FiMail /><span>Email access</span></div>
          <div className="stat-box"><FiLock /><span>Secure login</span></div>
          <div className="stat-box"><strong>NZ</strong><span>Cars &amp; campers</span></div>
        </div>

        <div className="login-account-links">
          <Link to="/forgot-password">Forgot your password?</Link>
          <Link to="/help#contact">Contact support</Link>
          <p>New here? <Link to="/register">Create an account</Link></p>
        </div>
      </section>
    </main>
    <Footer />
    </div>
  )
}
