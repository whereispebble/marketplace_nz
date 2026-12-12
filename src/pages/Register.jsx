/**
 * Pagina de registro.
 *
 * Crea la cuenta en Supabase Auth. El perfil asociado lo crea un trigger de la
 * base de datos (handle_new_user), no esta pagina: asi no queda una cuenta sin
 * perfil si el navegador se cierra entre las dos llamadas.
 *
 * La contrasena viaja por HTTPS y la cifra Supabase con bcrypt; aqui solo se
 * valida su forma antes de mandarla.
 */

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FaFacebookF, FaGoogle } from 'react-icons/fa'
import { FiArrowRight, FiCheckCircle, FiEye, FiEyeOff } from 'react-icons/fi'
import { getAuthErrorMessage, supabase } from '../services/supabase'
import { getAuthRedirectUrl } from '../services/authRedirects'
import { useSession } from '../services/session'
import BrandLogo from '../components/BrandLogo'

/**
 * Comprueba los campos del formulario antes de mandarlos.
 *
 * Estas reglas son una primera barrera para dar un mensaje claro al momento.
 * La exigencia real la impone Supabase Auth con la longitud minima y la
 * comprobacion de contrasenas filtradas configuradas en el panel.
 *
 * @param {{username: string, email: string, password: string, confirmPassword: string}} form
 * @returns {string} mensaje de error, o cadena vacia si todo es correcto
 */
function validatePassword(form) {
  if (!form.username.trim() || !form.email.trim() || !form.password) {
    return 'Please fill in all fields'
  }
  if (form.password !== form.confirmPassword) {
    return 'Passwords do not match'
  }
  if (form.password.length < 8) {
    return 'Password must be at least 8 characters'
  }
  if (!/[a-zA-Z]/.test(form.password) || !/[0-9]/.test(form.password)) {
    return 'Password must include at least one letter and one number'
  }
  return ''
}

/**
 * Comprueba si un nombre ya está publicado en un perfil. El índice único de la
 * base de datos sigue siendo la protección definitiva ante registros a la vez.
 */
async function usernameIsTaken(username) {
  const { data, error } = await supabase
    .from('public_profiles')
    .select('id')
    .ilike('username', username.trim().replace(/[\\%_]/g, value => `\\${value}`))
    .limit(1)

  if (error) throw error
  return (data || []).length > 0
}

export default function Register() {
  const navigate = useNavigate()
  const { user, loading: sessionLoading } = useSession()
  const [form, setForm] = useState({ username: '', email: '', password: '', confirmPassword: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [visiblePasswords, setVisiblePasswords] = useState({ password: false, confirmPassword: false })

  // Con sesion iniciada no tiene sentido seguir en el registro. Tambien cubre
  // el caso de activar la sesion de prueba de desarrollo desde esta pantalla.
  useEffect(() => {
    if (sessionLoading || !user || success) return
    navigate('/', { replace: true })
  }, [user, sessionLoading, success, navigate])

  const handleChange = event => setForm({ ...form, [event.target.name]: event.target.value })

  const handleOAuthSignUp = async provider => {
    setLoading(true)
    setError('')
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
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

  /**
   * Crea la cuenta.
   *
   * El nombre de usuario viaja dentro de options.data y el trigger de la base
   * lo copia al perfil. Esta pagina ya no inserta en profiles: hacerlo desde el
   * navegador dejaba cuentas sin perfil cuando la segunda llamada fallaba.
   */
  const handleRegister = async event => {
    event.preventDefault()
    if (loading) return
    const validationError = validatePassword(form)
    if (validationError) { setError(validationError); return }

    setLoading(true)
    setError('')
    try {
      const username = form.username.trim()
      if (await usernameIsTaken(username)) {
        setError('This username is already registered. Please choose another one.')
        setLoading(false)
        return
      }

      const { data, error } = await supabase.auth.signUp({
        email: form.email.trim(),
        password: form.password,
        options: { data: { username }, emailRedirectTo: getAuthRedirectUrl('/login') },
      })
      if (error) { setError(getAuthErrorMessage(error)); setLoading(false); return }

      if (data?.session) { navigate('/', { replace: true }); return }
    } catch (authError) {
      setError(getAuthErrorMessage(authError))
      setLoading(false)
      return
    }
    setLoading(false)
    setSuccess(true)
  }

  if (success) {
    return (
      <div className="login-photo-shell">
      <main className="form-shell">
        <section className="panel panel-pad auth-card" style={{ textAlign: 'center' }}>
          <div className="login-heading">
            <Link to="/" className="brand" aria-label="RoadMarket home">
              <BrandLogo />
            </Link>
            <h1 className="section-title"><FiCheckCircle className="auth-confirm-icon" aria-hidden="true" /> Check your email</h1>
          </div>
          <p className="section-subtitle">If this address can be registered, you will receive a confirmation email. If you already have an account, sign in.</p>
          <Link to="/login" className="btn btn-primary" style={{ marginTop: 18 }}>Go to login</Link>
        </section>
      </main>
      </div>
    )
  }

  return (
    <div className="login-photo-shell">
    <main className="form-shell">
      <section className="panel panel-pad auth-card">
        <div className="login-heading">
          <Link to="/" className="brand" aria-label="RoadMarket home">
            <BrandLogo />
          </Link>
          <h1 className="section-title">Create account</h1>
          <p className="section-subtitle">Save cars &amp; campers, message sellers and list your NZ vehicle.</p>
        </div>

        {error && <div className="alert">{error}</div>}

        <div className="social-auth-grid">
          <button className="social-auth-btn" type="button" disabled={loading} onClick={() => handleOAuthSignUp('google')}>
            <FaGoogle />
            Continue with Google
          </button>
          <button className="social-auth-btn" type="button" disabled={loading} onClick={() => handleOAuthSignUp('facebook')}>
            <FaFacebookF />
            Continue with Facebook
          </button>
        </div>

        <div className="auth-divider"><span>or create with email</span></div>

        <form className="form-grid" onSubmit={handleRegister}>
          {[
            { name: 'username', label: 'Username', type: 'text', placeholder: 'yourname' },
            { name: 'email', label: 'Email', type: 'email', placeholder: 'you@email.com' },
            { name: 'password', label: 'Password', type: 'password', placeholder: 'Password' },
            { name: 'confirmPassword', label: 'Confirm password', type: 'password', placeholder: 'Repeat password' },
          ].map(field => (
            <label className="field-group" key={field.name}>
              <span>{field.label}</span>
              {field.type === 'password' ? (
                <div className="password-field">
                  <input
                    className="field"
                    name={field.name}
                    type={visiblePasswords[field.name] ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder={field.placeholder}
                    value={form[field.name]}
                    onChange={handleChange}
                    required
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    aria-label={visiblePasswords[field.name] ? 'Hide password' : 'Show password'}
                    onClick={() => setVisiblePasswords(current => ({ ...current, [field.name]: !current[field.name] }))}
                  >
                    {visiblePasswords[field.name] ? <FiEyeOff /> : <FiEye />}
                  </button>
                </div>
              ) : (
                <input
                  className="field"
                  name={field.name}
                  type={field.type}
                  autoComplete={field.name}
                  placeholder={field.placeholder}
                  value={form[field.name]}
                  onChange={handleChange}
                  required
                />
              )}
            </label>
          ))}

          <button className="btn btn-primary btn-full" type="submit" disabled={loading}>
            {loading ? 'Creating account...' : 'Create account'}
            {loading ? null : <FiArrowRight />}
          </button>
        </form>

        <p className="section-subtitle" style={{ textAlign: 'center' }}>
          Already registered? <Link to="/login" style={{ color: 'var(--accent)', fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
        </p>
      </section>
    </main>
    </div>
  )
}
