/**
 * Perfil de usuario.
 *
 * Sirve dos pantallas con el mismo componente:
 *   /profile              perfil propio, con edicion, guardados y gestion de anuncios
 *   /profile/:sellerId    perfil publico de un vendedor, solo sus anuncios publicados
 *
 * Lo que NUNCA debe cruzarse entre ambas: los guardados y los datos de contacto
 * son privados del dueno de la cuenta. El perfil publico se lee de la vista
 * public_profiles, que no expone email ni telefono.
 */

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FiCamera, FiEdit3, FiLogOut, FiMapPin, FiPackage, FiSettings, FiStar, FiTrash2 } from 'react-icons/fi'
import { supabase } from '../services/supabase'
import { getCurrentUser, signOut } from '../services/session'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import ProductCard from '../components/ProductCard'
import ReportButton from '../components/ReportButton'
import PageSkeleton from '../components/PageSkeleton'
import { ListSkeleton, Skeleton, VehicleGridSkeleton } from '../components/Skeletons'
import LocationField from '../components/LocationField'
import ProfileEmailForm from '../components/ProfileEmailForm'
import { getFavoriteProducts } from '../services/favorites'
import { hasCompleteListing } from '../services/publicationSchema'
import { PUBLIC_LISTING_STATUSES } from '../constants/listingStatus'
import { DEV_PROFILE, isDevSessionActive } from '../services/devAuth'
import { loadDevListings, saveDevListing } from '../services/devData'

/** Perfil vacio mientras se cargan los datos reales. */
const EMPTY_PROFILE = {
  username: '',
  email: '',
  pendingEmail: '',
  location: '',
  bio: '',
  avatar_url: null,
  rating: 0,
  total_sales: 0,
  joined: '',
}

export default function Profile() {
  const { sellerId } = useParams()
  return <ProfileContent key={sellerId || 'own'} sellerId={sellerId} />
}

function ProfileContent({ sellerId }) {
  const navigate = useNavigate()
  const isPublicProfile = Boolean(sellerId)

  // Datos del perfil que se esta mostrando y copia editable del formulario.
  const [profile, setProfile] = useState(EMPTY_PROFILE)
  const [form, setForm] = useState(EMPTY_PROFILE)
  const [listings, setListings] = useState([])
  const [profileLoading, setProfileLoading] = useState(true)
  const [listingsLoading, setListingsLoading] = useState(true)
  const [reviewsLoading, setReviewsLoading] = useState(true)
  const [profileError, setProfileError] = useState('')
  const [profileListingsError, setProfileListingsError] = useState('')
  const [reviewsError, setReviewsError] = useState('')
  const [actionError, setActionError] = useState('')
  const [listingActionError, setListingActionError] = useState('')

  // Pestana visible y estado del formulario de edicion.
  const [activeTab, setActiveTab] = useState('listings')
  const [editing, setEditing] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [locationNeedsSelection, setLocationNeedsSelection] = useState(false)
  const [locationError, setLocationError] = useState('')

  // Guardados: solo se cargan en el perfil propio y nunca en uno ajeno.
  const [saved, setSaved] = useState([])
  const [savedLoading, setSavedLoading] = useState(true)
  const [reviews, setReviews] = useState([])

  // Cambio de la foto de perfil.
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarError, setAvatarError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false)
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false)
  const [deleteAccountBusy, setDeleteAccountBusy] = useState(false)

  // Estas cifras proceden de los anuncios que realmente pertenecen al perfil.
  // Evitamos usar total_sales como contador de anuncios: es un campo heredado
  // que puede quedarse desactualizado y nunca representó el total de listings.
  const salesCount = listings.filter(listing => listing.status === 'sold').length
  const profileTabs = [
    { id: 'listings', label: 'Listings' },
    ...(!isPublicProfile ? [{ id: 'saved', label: 'Saved vehicles' }] : []),
    { id: 'reviews', label: reviews.length ? `Reviews (${reviews.length})` : 'Reviews' },
  ]

  const avatarInputRef = useRef(null)
  const avatarMenuRef = useRef(null)
  const settingsMenuRef = useRef(null)
  const profileSaveRequest = useRef(null)
  const updatingListings = useRef(new Set())

  useEffect(() => {
    let ignore = false

    function loadProfileSections(profileId) {
      async function loadListings() {
        try {
          let query = supabase.from('products').select('*').eq('user_id', profileId)
          if (isPublicProfile) query = query.in('status', PUBLIC_LISTING_STATUSES)
          const { data, error } = await query.order('created_at', { ascending: false })
          if (error) throw error
          if (!ignore) setListings(data || [])
        } catch {
          if (!ignore) setProfileListingsError('Could not load listings. Please try again.')
        } finally {
          if (!ignore) setListingsLoading(false)
        }
      }

      async function loadReviews() {
        try {
          const { data: reviewRows, error } = await supabase.from('public_reviews').select('*')
            .eq('reviewed_user_id', profileId).order('created_at', { ascending: false })
          if (error) throw error
          if (ignore || !reviewRows?.length) return
          const reviewerIds = [...new Set(reviewRows.map(review => review.reviewer_id))]
          const { data: reviewers } = await supabase.from('public_profiles').select('id,username,avatar_url').in('id', reviewerIds)
          if (ignore) return
          const byId = new Map((reviewers || []).map(reviewer => [String(reviewer.id), reviewer]))
          setReviews(reviewRows.map(review => ({ ...review, reviewer: byId.get(String(review.reviewer_id)) })))
        } catch {
          if (!ignore) setReviewsError('Could not load reviews. Please try again.')
        } finally {
          if (!ignore) setReviewsLoading(false)
        }
      }

      loadListings()
      loadReviews()
    }

    async function loadProfile() {
      // --- Perfil ajeno: vista publica, sin email ni telefono --------------
      if (isPublicProfile && isDevSessionActive()) {
        const devListings = await loadDevListings()
        if (ignore) return
        const sellerListing = devListings.find(listing => String(listing.seller?.id) === String(sellerId))
        if (String(sellerId) === String(DEV_PROFILE.id)) {
          setProfile({ ...DEV_PROFILE, email: '' })
          setListings(devListings)
        } else if (sellerListing?.seller) {
          setProfile({
            ...EMPTY_PROFILE,
            username: sellerListing.seller.name || 'Seller',
            rating: sellerListing.seller.rating || 0,
            total_sales: sellerListing.seller.sales || 0,
            joined: sellerListing.seller.joined || '',
          })
          setListings(devListings.filter(listing => String(listing.seller?.id) === String(sellerId)))
        } else {
          setProfileError('This profile is not available.')
        }
        setProfileLoading(false)
        setListingsLoading(false)
        setReviewsLoading(false)
        return
      }

      if (isPublicProfile) {
        const { data: publicProfile, error } = await supabase
          .from('public_profiles')
          .select('id, username, location, bio, avatar_url, rating, total_sales, joined, created_at')
          .eq('id', sellerId)
          .maybeSingle()

        if (ignore) return

        if (error || !publicProfile) {
          setProfileError('This profile is not available.')
          setProfileLoading(false)
          return
        }

        setProfile({ ...EMPTY_PROFILE, ...publicProfile })
        setProfileLoading(false)
        loadProfileSections(sellerId)
        return
      }

      // --- Perfil propio ---------------------------------------------------
      const user = await getCurrentUser()
      if (ignore) return

      if (!user) {
        // RequireAuth ya deberia haber redirigido; esto cubre el caso de que
        // la sesion caduque con la pagina abierta.
        navigate('/login', { replace: true })
        return
      }

      // Sesion de prueba de desarrollo: no hay fila en la base de datos, asi
      // que se pintan un perfil y unos anuncios de ejemplo. Esta rama no
      // existe en el paquete de produccion (ver services/devAuth.js).
      if (isDevSessionActive()) {
        const devListings = await loadDevListings()
        if (ignore) return

        setProfile(DEV_PROFILE)
        setListings(devListings)
        setProfileLoading(false)
        setListingsLoading(false)
        setReviewsLoading(false)
        return
      }

      const { data: ownProfile, error: ownError } = await supabase
        .from('profiles')
        .select('username, location, bio, avatar_url, rating, joined')
        .eq('id', user.id)
        .maybeSingle()

      if (ignore) return

      if (ownError || !ownProfile) throw new Error('Profile unavailable')
      const resolvedProfile = { ...EMPTY_PROFILE, ...ownProfile, email: user.email || '', pendingEmail: user.new_email || '' }
      setProfile(resolvedProfile)

      setProfileLoading(false)
      loadProfileSections(user.id)
    }

    loadProfile().catch(() => { if (!ignore) { setProfileError('Could not load this profile. Please try again.'); setProfileLoading(false) } })
    return () => {
      ignore = true
      profileSaveRequest.current?.abort()
      profileSaveRequest.current = null
    }
  }, [isPublicProfile, sellerId, navigate])

  // El menu de la foto se cierra al pulsar fuera, como cualquier desplegable.
  useEffect(() => {
    if (!avatarMenuOpen) return undefined

    const handleClickOutside = event => {
      if (!avatarMenuRef.current?.contains(event.target)) setAvatarMenuOpen(false)
    }
    const handleKeyDown = event => {
      if (event.key === 'Escape') setAvatarMenuOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [avatarMenuOpen])

  // Las opciones de la cuenta se cierran al pulsar fuera o con Escape.
  useEffect(() => {
    if (!settingsMenuOpen) return undefined

    const handleClickOutside = event => {
      if (!settingsMenuRef.current?.contains(event.target)) setSettingsMenuOpen(false)
    }
    const handleKeyDown = event => {
      if (event.key === 'Escape') setSettingsMenuOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [settingsMenuOpen])

  // Los guardados son privados: solo se cargan en el perfil propio.
  useEffect(() => {
    if (isPublicProfile || activeTab !== 'saved') return undefined
    let ignore = false

    async function loadSaved() {
      setSavedLoading(true)
      const savedProducts = await getFavoriteProducts()
      if (ignore) return
      setSaved(savedProducts)
      setSavedLoading(false)
    }

    loadSaved().catch(() => { if (!ignore) { setSavedLoading(false); setActionError('Could not load saved vehicles. Please try again.') } })
    return () => { ignore = true }
  }, [activeTab, isPublicProfile])

  // Al abrir el perfil de otra persona la pestana de guardados no existe.
  const currentTab = isPublicProfile && activeTab === 'saved' ? 'listings' : activeTab

  /**
   * Marca un anuncio propio como vendido o reservado desde su tarjeta.
   * El filtro por user_id es defensa en capas: la politica RLS ya impide
   * actualizar un anuncio ajeno, pero asi la consulta tampoco lo intenta.
   * @param {string} listingId id del anuncio
   * @param {string} status nuevo estado
   */
  const handleListingStatus = async (listingId, status) => {
    if (updatingListings.current.has(listingId)) return
    const listing = listings.find(item => item.id === listingId)
    if (!listing || listing.status === status) return

    setListingActionError('')
    const openEditor = () => navigate(`/product/${listingId}/edit`, { state: { completeToPublish: true } })
    if (status === 'available' && !hasCompleteListing(listing)) {
      openEditor()
      return
    }

    updatingListings.current.add(listingId)
    try {
      const user = await getCurrentUser()
      if (!user) {
        navigate('/login', { replace: true })
        return
      }

      if (isDevSessionActive()) {
        const changes = { status, sold_at: status === 'sold' ? new Date().toISOString() : null }
        saveDevListing(listingId, changes)
        setListings(current => current.map(item => item.id === listingId ? { ...item, ...changes } : item))
        return
      }

      const { data: updatedListing, error } = await supabase
        .from('products')
        .update({ status })
        .eq('id', listingId)
        .eq('user_id', user.id)
        .select('*')
        .maybeSingle()

      if (status === 'available' && error?.code === '23514') {
        openEditor()
        return
      }
      if (error || updatedListing?.status !== status) {
        setListingActionError('Could not change the listing status. Please try again.')
        return
      }
      setListings(current => current.map(item => item.id === listingId ? updatedListing : item))
    } catch {
      setListingActionError('Could not change the listing status. Please try again.')
    } finally {
      updatingListings.current.delete(listingId)
    }
  }

  const handleDeleteListing = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    setActionError('')
    const listingId = deleteTarget.id

    if (isDevSessionActive()) {
      saveDevListing(listingId, { deleted: true })
      setListings(current => current.filter(item => item.id !== listingId))
      setDeleteTarget(null)
      setDeleteBusy(false)
      return
    }

    const user = await getCurrentUser()
    if (!user) { setDeleteBusy(false); navigate('/login', { replace: true }); return }
    const { data: deletedListing, error } = await supabase
      .from('products')
      .delete()
      .eq('id', listingId)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle()
    if (error || !deletedListing) {
      setActionError('Could not delete the listing. Please try again.')
      setDeleteBusy(false)
      return
    }

    setListings(current => current.filter(item => item.id !== listingId))
    setDeleteTarget(null)
    setDeleteBusy(false)
  }

  /**
   * Guarda (o borra, con null) la URL de la foto de perfil.
   * @param {string|null} avatarUrl
   * @returns {Promise<boolean>} true si se guardo
   */
  const persistAvatar = async avatarUrl => {
    const user = await getCurrentUser()
    if (!user) {
      setAvatarError('Sign in again to change your photo.')
      return false
    }

    if (isDevSessionActive()) {
      setProfile(current => ({ ...current, avatar_url: avatarUrl }))
      return true
    }

    const { error } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', user.id)
    if (error) {
      setAvatarError(error.message)
      return false
    }

    setProfile(current => ({ ...current, avatar_url: avatarUrl }))
    return true
  }

  const handleAvatarFile = async event => {
    const file = event.target.files?.[0]
    // El input se limpia siempre para que elegir el mismo fichero dos veces
    // seguidas vuelva a disparar el cambio.
    event.target.value = ''
    if (!file) return

    setAvatarError('')

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAvatarError('Choose an image file.')
      return
    }
    if (file.size > 4 * 1024 * 1024) {
      setAvatarError('The photo must be under 4 MB.')
      return
    }

    setAvatarBusy(true)
    const user = await getCurrentUser()
    if (!user) {
      setAvatarError('Sign in again to change your photo.')
      setAvatarBusy(false)
      return
    }

    if (isDevSessionActive()) {
      await persistAvatar(URL.createObjectURL(file))
      setAvatarBusy(false)
      setAvatarMenuOpen(false)
      return
    }
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type]
    const path = `${user.id}/${Date.now()}.${ext}`
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { upsert: true })

    if (uploadError) {
      setAvatarError(uploadError.message)
      setAvatarBusy(false)
      return
    }

    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path)
    await persistAvatar(urlData.publicUrl)
    setAvatarBusy(false)
    setAvatarMenuOpen(false)
  }

  const handleAvatarRemove = async () => {
    setAvatarError('')
    setAvatarBusy(true)
    await persistAvatar(null)
    setAvatarBusy(false)
    setAvatarMenuOpen(false)
  }

  const startEditing = event => {
    event.preventDefault()
    setForm({ username: profile.username, location: profile.location || '', bio: profile.bio || '' })
    setLocationNeedsSelection(false)
    setLocationError('')
    setActionError('')
    setSettingsMenuOpen(false)
    setEditing(true)
  }

  const handleLocationChange = value => {
    setForm(current => ({ ...current, location: value }))
    setLocationNeedsSelection(Boolean(value.trim()))
    setLocationError('')
  }

  const handleLocationSelect = place => {
    setForm(current => ({ ...current, location: place.label }))
    setLocationNeedsSelection(false)
    setLocationError('')
  }

  const handleSave = async event => {
    event.preventDefault()
    if (profileSaveRequest.current) return
    setActionError('')
    if (locationNeedsSelection) {
      setLocationError('Select a location in New Zealand from the suggestions.')
      return
    }

    const changes = { username: form.username, bio: form.bio }
    const location = form.location.trim()
    // Keep an existing location when the user edits only their name or bio.
    if (form.location !== (profile.location || '')) changes.location = location || null

    if (isDevSessionActive()) {
      setProfile(current => ({ ...current, ...changes }))
      setEditing(false)
      return
    }

    const request = new AbortController()
    profileSaveRequest.current = request
    setSavingProfile(true)
    try {
      const user = await getCurrentUser()
      if (request.signal.aborted) return
      if (!user) {
        navigate('/login', { replace: true })
        return
      }

      const { data: savedProfile, error } = await supabase
        .from('profiles')
        .update(changes)
        .eq('id', user.id)
        .select('username, location, bio')
        .abortSignal(request.signal)
        .single()

      if (request.signal.aborted) return
      if (error || !savedProfile) throw error || new Error('Profile not saved')
      setProfile(current => ({ ...current, ...savedProfile }))
      setEditing(false)
    } catch (error) {
      if (!request.signal.aborted) {
        setActionError(error?.code === '23505'
          ? 'This username is already taken. Please choose another one.'
          : 'Could not save your profile. Please try again.')
      }
    } finally {
      if (profileSaveRequest.current === request) {
        profileSaveRequest.current = null
        setSavingProfile(false)
      }
    }
  }

  /**
   * Cierra la sesion. signOut borra ademas los guardados que quedasen en el
   * navegador, para que no los herede quien use el equipo despues.
   */
  const handleLogout = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch { setActionError('Could not sign out. Please try again.') }
  }

  const handleDeleteAccount = async () => {
    setDeleteAccountBusy(true)
    setActionError('')

    if (isDevSessionActive()) {
      await signOut()
      navigate('/', { replace: true })
      return
    }

    const user = await getCurrentUser()
    if (!user) {
      setDeleteAccountBusy(false)
      navigate('/login', { replace: true })
      return
    }

    const { error } = await supabase.rpc('delete_own_account')
    if (error) {
      setDeleteAccountBusy(false)
      setActionError('Could not delete your account. Please try again or contact support.')
      return
    }

    // La cuenta ya no existe en el servidor; limpiamos la sesion local y
    // devolvemos al visitante a la portada publica.
    await signOut().catch(() => {})
    navigate('/', { replace: true })
  }

  if (profileLoading) {
    return <PageSkeleton />
  }

  // Perfil inexistente o sin permiso para verlo.
  if (profileError) {
    return (
      <div className="app-shell">
        <Navbar compact />
        <main className="container page-section">
          <div className="empty-state panel">
            <div>
              <FiPackage size={42} />
              <h2>{profileError}</h2>
              <Link to="/" className="btn btn-primary">Browse vehicles</Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    )
  }

  return (
    <div className="app-shell">
      <Navbar compact />

      <main className="container page-section profile-page">
        {actionError && <p role="alert">{actionError}</p>}
        <section className="panel panel-pad profile-layout">
          <div className="profile-head">
            {isPublicProfile ? (
              <div className="avatar avatar-lg">
                {profile.avatar_url
                  ? <img src={profile.avatar_url} alt={profile.username || 'Profile photo'} />
                  : profile.username?.[0]?.toUpperCase() || 'U'}
              </div>
            ) : (
              <div className="avatar-editor" ref={avatarMenuRef}>
                <button
                  className="avatar avatar-lg avatar-button"
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={avatarMenuOpen}
                  aria-label="Change profile photo"
                  disabled={avatarBusy}
                  onClick={() => setAvatarMenuOpen(current => !current)}
                >
                  {profile.avatar_url
                    ? <img src={profile.avatar_url} alt="" />
                    : profile.username?.[0]?.toUpperCase() || 'U'}
                  <span className="avatar-overlay" aria-hidden="true">
                    <FiCamera />
                  </span>
                </button>

                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleAvatarFile}
                />

                {avatarMenuOpen && (
                  <div className="avatar-menu" role="menu">
                    <button type="button" role="menuitem" onClick={() => avatarInputRef.current?.click()}>
                      <FiCamera />
                      {profile.avatar_url ? 'Change photo' : 'Upload photo'}
                    </button>
                    {profile.avatar_url && (
                      <button type="button" role="menuitem" className="is-danger" onClick={handleAvatarRemove}>
                        <FiTrash2 />
                        Remove photo
                      </button>
                    )}
                  </div>
                )}

                {avatarBusy && <span className="avatar-status">Saving...</span>}
                {avatarError && <span className="avatar-status is-error">{avatarError}</span>}
              </div>
            )}
            <div className="profile-summary">
              {editing ? (
                <form id="profile-edit" onSubmit={handleSave}>
                  <fieldset className="form-grid" disabled={savingProfile}>
                    <h1 className="section-title">Edit profile</h1>
                    <label className="field-group">
                      <span>Username</span>
                      <input className="field" name="username" value={form.username || ''} onChange={event => setForm({ ...form, username: event.target.value })} />
                    </label>
                    <div className="field-group">
                      <LocationField
                        idPrefix="profile"
                        value={form.location}
                        selected={Boolean(form.location && !locationNeedsSelection)}
                        invalid={Boolean(locationError)}
                        onChange={handleLocationChange}
                        onSelect={handleLocationSelect}
                      />
                      {locationError && <p className="field-message" role="alert">{locationError}</p>}
                      <small className="location-hint">Choose a suggestion. Your location appears on your public profile.</small>
                    </div>
                    <label className="field-group">
                      <span>Bio</span>
                      <textarea className="field" name="bio" value={form.bio} onChange={event => setForm({ ...form, bio: event.target.value })} />
                    </label>
                  </fieldset>
                </form>
              ) : (
                <div className="profile-identity">
                  <h1 className="page-title">{profile.username || 'RoadMarket member'}</h1>
                  {profile.location && <p className="muted-row"><FiMapPin aria-hidden="true" />{profile.location}</p>}
                  {profile.bio && <p className="section-subtitle profile-bio">{profile.bio}</p>}
                </div>
              )}
            </div>
            {isPublicProfile && (
              <div className="profile-public-actions">
                <ReportButton key={sellerId} targetType="profile" targetId={sellerId} />
              </div>
            )}
            {!isPublicProfile && <div className="profile-account-actions">
              {editing ? (
                <>
                  <button className="btn btn-primary" type="submit" form="profile-edit" disabled={savingProfile}>{savingProfile ? 'Saving…' : 'Save'}</button>
                  <button className="btn btn-secondary" type="button" disabled={savingProfile} onClick={() => { setEditing(false); setActionError('') }}>Cancel</button>
                </>
              ) : (
                <>
                  <button className="btn btn-secondary" type="button" onClick={startEditing}>
                    <FiEdit3 aria-hidden="true" />Edit profile
                  </button>
                  <div className="more-menu" ref={settingsMenuRef}>
                    <button
                      className="btn btn-secondary profile-settings-btn"
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={settingsMenuOpen}
                      aria-label="Account settings"
                      onClick={() => setSettingsMenuOpen(current => !current)}
                    >
                      <FiSettings aria-hidden="true" />
                    </button>
                    {settingsMenuOpen && (
                      <div className="avatar-menu more-menu-list" role="menu">
                        <button type="button" role="menuitem" onClick={() => { setSettingsMenuOpen(false); handleLogout() }}>
                          <FiLogOut aria-hidden="true" />Log out
                        </button>
                        <button type="button" role="menuitem" className="is-danger" onClick={() => { setSettingsMenuOpen(false); setDeleteAccountOpen(true) }}>
                          <FiTrash2 aria-hidden="true" />Delete account
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>}
          </div>

          <div className="stats-grid profile-stats">
            <div className="stat-box"><strong><FiStar aria-hidden="true" /> {profile.rating || '-'}</strong><span>Rating</span></div>
            <div className="stat-box"><strong>{listingsLoading ? <Skeleton className="skeleton-line skeleton-stat" /> : profileListingsError ? '–' : salesCount}</strong><span>Vehicles sold</span></div>
            <div className="stat-box"><strong>{profile.joined || '-'}</strong><span>Member since</span></div>
          </div>
          {!isPublicProfile && (profile.email || editing) && (
            <div className="profile-email-settings">
              <dl className="profile-account-email">
                <dt>Account email <span>(private)</span></dt>
                <dd>{profile.email || 'No email set'}</dd>
              </dl>
              {profile.pendingEmail && (
                <p className="section-subtitle" role="status">Check your inboxes to confirm the change to <strong>{profile.pendingEmail}</strong>.</p>
              )}
              {editing && !isDevSessionActive() && (
                <ProfileEmailForm
                  currentEmail={profile.email || ''}
                  onChangeRequested={(email, pendingEmail) => setProfile(current => ({ ...current, email, pendingEmail }))}
                />
              )}
            </div>
          )}
        </section>

        <div className="tabs" style={{ margin: '22px 0' }}>
          {profileTabs.map(tab => (
            <button key={tab.id} className={`chip ${currentTab === tab.id ? 'is-active' : ''}`} type="button" aria-pressed={currentTab === tab.id} onClick={() => {
              if (tab.id === 'saved' && currentTab !== 'saved') setSavedLoading(true)
              setActiveTab(tab.id)
            }}>
              {tab.label}
            </button>
          ))}
        </div>

        {currentTab === 'listings' && listingActionError && (
          <p className="alert" role="alert">{listingActionError}</p>
        )}

        {currentTab === 'listings' && (
          listingsLoading ? <VehicleGridSkeleton label="Loading profile listings" gridClassName="products-grid profile-products-grid" count={4} /> : profileListingsError ? <p role="alert">{profileListingsError}</p> : listings.length === 0 ? (
            <Empty title="No listings yet" action={isPublicProfile ? 'Browse vehicles' : 'List a vehicle'} to={isPublicProfile ? '/' : '/new-product'} />
          ) : (
            <div className="products-grid profile-products-grid">
              {listings.map(item => (
                <ProductCard
                  key={item.id}
                  product={item}
                  owned={!isPublicProfile}
                  onStatusChange={status => handleListingStatus(item.id, status)}
                  onDelete={() => setDeleteTarget(item)}
                />
              ))}
            </div>
          )
        )}

        {currentTab === 'saved' && !isPublicProfile && (
          savedLoading ? (
            <VehicleGridSkeleton label="Loading saved vehicles" gridClassName="products-grid profile-products-grid" count={4} />
          ) : saved.length === 0 ? (
            <Empty title="No saved vehicles yet" action="Browse vehicles" to="/" />
          ) : (
            <div className="products-grid profile-products-grid">
              {saved.map(item => <ProductCard key={`saved-${item.id}`} product={item} initiallyLiked />)}
            </div>
          )
        )}
        {currentTab === 'reviews' && (
          reviewsLoading ? <ListSkeleton label="Loading reviews" /> : reviewsError ? <p role="alert">{reviewsError}</p> : reviews.length === 0 ? <Empty title="No reviews yet" /> : (
            <div className="review-list">
              {reviews.map(review => (
                <article className="panel panel-pad profile-review" key={review.id}>
                  <div className="profile-review-head">
                    <div className="avatar">
                      {review.reviewer?.avatar_url ? <img src={review.reviewer.avatar_url} alt="" /> : review.reviewer?.username?.[0]?.toUpperCase() || 'U'}
                    </div>
                    <div>
                      <strong>{review.reviewer?.username || 'RoadMarket user'}</strong>
                      <span className="profile-review-stars" aria-label={`${review.rating} out of 5 stars`}>{'★'.repeat(review.rating)}{'☆'.repeat(5-review.rating)}</span>
                    </div>
                    <time dateTime={review.created_at}>{new Date(review.created_at).toLocaleDateString('en-NZ')}</time>
                  </div>
                  {review.comment && <p>{review.comment}</p>}
                  {review.product_id && <Link to={`/product/${review.product_id}`}>View related listing</Link>}
                </article>
              ))}
            </div>
          )
        )}
      </main>

      {deleteTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-listing-title" onClick={() => { if (!deleteBusy) setDeleteTarget(null) }}>
          <div className="panel panel-pad modal-card" onClick={event => event.stopPropagation()}>
            <h2 id="delete-listing-title" className="section-title" style={{ fontSize: '1.2rem' }}>Delete listing?</h2>
            <p className="section-subtitle">“{deleteTarget.title}” will be permanently deleted. This action cannot be undone.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" type="button" disabled={deleteBusy} onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="btn btn-danger" type="button" disabled={deleteBusy} onClick={handleDeleteListing}>
                {deleteBusy ? 'Deleting...' : 'Delete listing'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteAccountOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-account-title" onClick={() => { if (!deleteAccountBusy) setDeleteAccountOpen(false) }}>
          <div className="panel panel-pad modal-card" onClick={event => event.stopPropagation()}>
            <h2 id="delete-account-title" className="section-title" style={{ fontSize: '1.2rem' }}>Delete your account?</h2>
            <p className="section-subtitle">Your profile, listings, saved vehicles and messages will be permanently deleted. This action cannot be undone.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" type="button" disabled={deleteAccountBusy} onClick={() => setDeleteAccountOpen(false)}>Cancel</button>
              <button className="btn btn-danger" type="button" disabled={deleteAccountBusy} onClick={handleDeleteAccount}>
                {deleteAccountBusy ? 'Deleting...' : 'Delete account'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  )
}

function Empty({ title, action, to }) {
  return (
    <div className="empty-state panel">
      <div>
        <FiStar size={42} />
        <h2>{title}</h2>
        {action && <Link to={to} className="btn btn-primary">{action}</Link>}
      </div>
    </div>
  )
}
