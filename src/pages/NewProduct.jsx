/**
 * Publicar o editar un anuncio.
 *
 * Asistente de cuatro pasos: datos del vehiculo, detalles de NZ, fotos y
 * previsualizacion. Solo son obligatorios titulo, marca y modelo, precio, tipo,
 * condicion, ubicacion y una foto; el resto son campos que mejoran la ficha y
 * hacen que el anuncio aparezca en mas filtros.
 *
 * Los bloques de camper (layout, medidas, deposito, certificacion) solo se
 * muestran para vehiculos habitables, y sus datos se limpian si se cambia a un
 * tipo que no lo es, para no publicar informacion oculta que no corresponde.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { FiArrowLeft, FiArrowRight, FiCamera, FiCheck, FiChevronDown, FiMove, FiTrash2, FiX } from 'react-icons/fi'
import { supabase } from '../services/supabase'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { FormSkeleton } from '../components/Skeletons'
import ProductCard from '../components/ProductCard'
import ProductPrice from '../components/ProductPrice'
import LocationField from '../components/LocationField'
import ListingModelField from '../components/ListingModelField'
import { NZ_VEHICLE_CATALOG, VEHICLE_TYPES } from '../data/nzVehicleCatalog'
import { findDevListing, saveDevListing } from '../services/devData'
import { DEV_USER, isDevSessionActive } from '../services/devAuth'
import { hasCoordinates } from '../services/validation'
import { isNewZealandCoordinate } from '../services/geocoding'
import { assertPublicationSchema, getPublicationErrorMessage, MAX_LISTING_PHOTOS } from '../services/publicationSchema'
import { formatProductPrice, getOriginalListingPrice } from '../services/productPrice'
// Misma foto que el hero de la home, asi que ya viene de cache al navegar
import sellBackground from '../assets/nz-coastal-hills-background.jpg'

// Los bloques de camper solo tienen sentido en un vehiculo habitable.
const CAMPER_TYPES = ['campervan', 'motorhome', 'van', 'car-camper']

const CAMPER_ONLY_FIELDS = {
  sleeps: '',
  layout: '',
  lengthM: '',
  weightKg: '',
  freshWaterL: '',
  greyWaterL: '',
  batteryAh: '',
  solarW: '',
  toiletType: '',
  selfContained: false,
  scExpiry: '',
}

const CONDITIONS = ['Excellent', 'Very good', 'Good', 'Needs work', 'Project vehicle']
const FUELS = ['Diesel', 'Petrol', 'Hybrid', 'Electric', 'LPG']
const DRIVETRAINS = ['2WD', '4WD', 'AWD']
const LAYOUTS = ['Rear bed', 'Rear garage', 'End lounge', 'Pop-top', 'Bunks', 'Open plan', 'Fixed double']
const TOILET_TYPES = [
  { id: '', name: 'Select toilet' },
  { id: 'none', name: 'No toilet' },
  { id: 'portable', name: 'Portable toilet' },
  { id: 'fixed', name: 'Fixed toilet' },
]
// La tarjeta verde es la unica valida para freedom camping desde el 6/6/2026.
const NEW_LISTING_STATUSES = [
  { id: 'available', name: 'Active' },
  { id: 'draft', name: 'Draft' },
]
const LISTING_STATUS_NAMES = {
  available: 'Active',
  reserved: 'Booked',
  draft: 'Draft',
  paused: 'Paused',
  sold: 'Sold',
}
const STEPS = ['Vehicle', 'NZ details', 'Photos', 'Preview']
function fieldErrorClass(errors, field) {
  return errors[field] ? 'field field-error' : 'field'
}

export default function NewProduct() {
  const { id: editingId } = useParams()
  return <NewProductContent key={editingId || 'new'} editingId={editingId} />
}

function NewProductContent({ editingId }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const isEditing = Boolean(editingId)
  const [locating, setLocating] = useState(false)
  const locationRequest = useRef(0)
  const [form, setForm] = useState({
    title: '',
    make: '',
    model: '',
    description: '',
    price: '',
    vehicleType: '',
    condition: '',
    transmission: '',
    year: '',
    mileage: '',
    wofExpiry: '',
    regoExpiry: '',
    fuel: '',
    drivetrain: '',
    engineCc: '',
    seats: '',
    doors: '',
    layout: '',
    lengthM: '',
    weightKg: '',
    freshWaterL: '',
    greyWaterL: '',
    batteryAh: '',
    solarW: '',
    toiletType: '',
    scExpiry: '',
    sleeps: '',
    belts: '',
    selfContained: false,
    location: '',
    region: '',
    lat: null,
    lng: null,
    listingStatus: 'available',
  })
  const [images, setImages] = useState([])
  const [originalPrice, setOriginalPrice] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loadingListing, setLoadingListing] = useState(Boolean(editingId))
  const [loadedListingId, setLoadedListingId] = useState(null)
  const canEdit = isEditing && loadedListingId === editingId
  const [generalError, setGeneralError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [step, setStep] = useState(1)
  const [openEditSection, setOpenEditSection] = useState('basics')
  const [draggedImageId, setDraggedImageId] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const imagesRef = useRef(images)
  const pendingListingId = useRef(null)
  const submitLock = useRef(false)
  // Una ubicacion vale cuando viene del geocodificador: solo entonces hay
  // coordenadas con las que colocar el anuncio en el mapa.
  const selectedCity = useMemo(() => (
    hasCoordinates({ lat: form.lat, lng: form.lng })
      ? { location: form.location, region: form.region, lat: Number(form.lat), lng: Number(form.lng) }
      : null
  ), [form.location, form.region, form.lat, form.lng])
  const isCamper = CAMPER_TYPES.includes(form.vehicleType)
  const makeModels = useMemo(() => (
    NZ_VEHICLE_CATALOG.find(entry => entry.make === form.make)?.models || []
  ), [form.make])

  useEffect(() => {
    imagesRef.current = images
  }, [images])

  // Modo edicion: se rellena el formulario con el anuncio y solo lo puede
  // abrir su dueno.
  useEffect(() => {
    if (!editingId) return undefined
    let ignore = false

    async function loadListing() {
      const isDevListing = isDevSessionActive()
      const { data: { user: supabaseUser } } = isDevListing
        ? { data: { user: DEV_USER } }
        : await supabase.auth.getUser()
      if (!supabaseUser) { navigate('/login'); return }

      const { data, error } = isDevListing
        ? { data: await findDevListing(editingId), error: null }
        : await supabase.from('products').select('*').eq('id', editingId).single()
      if (ignore) return
      if (error || !data) { setGeneralError('This listing could not be loaded.'); setLoadingListing(false); return }
      if (data.user_id !== supabaseUser.id) { navigate(`/product/${editingId}`); return }

      setOriginalPrice(getOriginalListingPrice(data))
      setForm(current => ({
        ...current,
        title: data.title || '',
        make: data.make || '',
        model: data.model || '',
        description: data.description || '',
        price: data.price ?? '',
        vehicleType: data.vehicleType || '',
        condition: data.condition || '',
        transmission: data.transmission || '',
        year: data.year ?? '',
        mileage: data.mileage ?? '',
        wofExpiry: data.wofExpiry || '',
        regoExpiry: data.regoExpiry || '',
        fuel: data.fuel || '',
        drivetrain: data.drivetrain || '',
        engineCc: data.engineCc ?? '',
        seats: data.seats ?? '',
        doors: data.doors ?? '',
        layout: data.layout || '',
        lengthM: data.lengthM ?? '',
        weightKg: data.weightKg ?? '',
        freshWaterL: data.freshWaterL ?? '',
        greyWaterL: data.greyWaterL ?? '',
        batteryAh: data.batteryAh ?? '',
        solarW: data.solarW ?? '',
        toiletType: data.toiletType || '',
        scExpiry: data.scExpiry || '',
        sleeps: data.sleeps ?? '',
        belts: data.belts ?? '',
        selfContained: Boolean(data.selfContained),
        location: data.location || '',
        region: data.region || '',
        lat: data.lat ?? null,
        lng: data.lng ?? null,
        listingStatus: data.status || 'available',
      }))

      const storedImages = (data.images?.length ? data.images : [data.image]).filter(Boolean)
      setImages(storedImages.map((url, index) => ({ id: `stored-${index}-${url}`, file: null, preview: url, url })))
      setLoadedListingId(editingId)
      setLoadingListing(false)
    }

    loadListing().catch(() => { if (!ignore) { setGeneralError('Could not load this listing. Please reload.'); setLoadingListing(false) } })
    return () => { ignore = true }
  }, [editingId, navigate])

  useEffect(() => (
    () => imagesRef.current.forEach(image => image.file && URL.revokeObjectURL(image.preview))
  ), [])

  const previewProduct = useMemo(() => ({
    id: 'preview',
    title: form.title || 'Your listing title',
    make: form.make,
    model: form.model || 'Model pending',
    description: form.description || 'The seller has not added a description yet.',
    price: Number(form.price || 0),
    original_price: canEdit ? originalPrice : null,
    vehicleType: form.vehicleType,
    condition: form.condition || 'Used',
    transmission: form.transmission,
    year: form.year ? Number(form.year) : null,
    mileage: Number(form.mileage || 0),
    wofExpiry: form.wofExpiry || null,
    regoExpiry: form.regoExpiry || null,
    fuel: form.fuel,
    drivetrain: form.drivetrain,
    engineCc: form.engineCc ? Number(form.engineCc) : null,
    seats: form.seats ? Number(form.seats) : null,
    doors: form.doors ? Number(form.doors) : null,
    layout: form.layout,
    lengthM: form.lengthM ? Number(form.lengthM) : null,
    weightKg: form.weightKg ? Number(form.weightKg) : null,
    freshWaterL: form.freshWaterL ? Number(form.freshWaterL) : null,
    greyWaterL: form.greyWaterL ? Number(form.greyWaterL) : null,
    batteryAh: form.batteryAh ? Number(form.batteryAh) : null,
    solarW: form.solarW ? Number(form.solarW) : null,
    toiletType: form.toiletType,
    scExpiry: form.scExpiry || null,
    sleeps: Number(form.sleeps || 0),
    belts: Number(form.belts || 0),
    selfContained: form.selfContained,
    location: selectedCity?.location || form.location || 'Location pending',
    region: selectedCity?.region,
    lat: selectedCity?.lat,
    lng: selectedCity?.lng,
    status: form.listingStatus,
    image: images[0]?.preview,
    images: images.map(image => image.preview),
  }), [canEdit, form, images, originalPrice, selectedCity])

  const setFieldValue = (name, value) => {
    setForm(current => ({ ...current, [name]: value }))
    setFieldErrors(current => {
      if (!current[name]) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  const handleChange = event => {
    const { name, type, checked, value } = event.target
    const nextValue = type === 'checkbox' ? checked : value

    // Al dejar de ser un vehiculo habitable se limpian los datos de camper:
    // si no, quedarian ocultos en el formulario pero se publicarian igual.
    if (name === 'vehicleType' && !CAMPER_TYPES.includes(nextValue)) {
      setForm(current => ({ ...current, ...CAMPER_ONLY_FIELDS, vehicleType: nextValue }))
      return
    }

    // Si deja de ser self-contained, la fecha de la certificacion sobra.
    if (name === 'selfContained' && !nextValue) {
      setForm(current => ({ ...current, selfContained: false, scExpiry: '' }))
      return
    }

    // Cambiar de marca invalida el modelo anterior.
    if (name === 'make') {
      setFieldValue('make', nextValue)
      setFieldValue('model', '')
      return
    }

    setFieldValue(name, nextValue)
  }

  // Escribir a mano invalida las coordenadas anteriores: hay que volver a
  // elegir una sugerencia para que el anuncio se pueda situar en el mapa.
  const handleLocationChange = value => {
    locationRequest.current += 1
    setLocating(false)
    setForm(current => ({ ...current, location: value, region: '', lat: null, lng: null }))
    setFieldErrors(current => {
      if (!current.location) return current
      const next = { ...current }
      delete next.location
      return next
    })
  }

  const handleLocationSelect = place => {
    locationRequest.current += 1
    setLocating(false)
    setForm(current => ({
      ...current,
      location: place.isAddress ? place.label : place.name,
      region: place.region || '',
      lat: place.lat,
      lng: place.lng,
    }))
    setFieldErrors(current => {
      if (!current.location) return current
      const next = { ...current }
      delete next.location
      return next
    })
  }

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setFieldErrors(current => ({ ...current, location: 'Location is unavailable on this device. Search for a town, city or street address.' }))
      return
    }
    const request = ++locationRequest.current
    setLocating(true)
    navigator.geolocation.getCurrentPosition(position => {
      if (request !== locationRequest.current) return
      setLocating(false)
      const { latitude: lat, longitude: lng } = position.coords
      if (!isNewZealandCoordinate({ lat, lng })) {
        setFieldErrors(current => ({ ...current, location: 'Choose a location in New Zealand. Search for an address or place.' }))
        return
      }
      handleLocationSelect({ name: 'Current location', lat, lng, source: 'gps' })
    }, () => {
      if (request !== locationRequest.current) return
      setLocating(false)
      setFieldErrors(current => ({ ...current, location: 'Could not access your position. Allow location access or search for a town, city or street address.' }))
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
  }

  const handleImages = event => {
    const files = Array.from(event.target.files || [])
    const availableSlots = Math.max(0, MAX_LISTING_PHOTOS - images.length)
    const nextImages = files.slice(0, availableSlots).map(file => ({
      id: `${file.name}-${file.lastModified}-${globalThis.crypto?.randomUUID?.() || Date.now()}`,
      file,
      preview: URL.createObjectURL(file),
    }))

    setImages(current => [...current, ...nextImages])
    setFieldErrors(current => ({
      ...current,
      images: files.length > availableSlots ? `Only the first ${MAX_LISTING_PHOTOS} photos were kept.` : '',
    }))
    event.target.value = ''
  }

  const removeImage = imageId => {
    setFieldErrors(current => ({ ...current, images: '' }))
    setImages(current => {
      const removed = current.find(image => image.id === imageId)
      if (removed?.file) URL.revokeObjectURL(removed.preview)
      return current.filter(image => image.id !== imageId)
    })
  }

  const moveImage = (imageId, direction) => {
    setImages(current => {
      const index = current.findIndex(image => image.id === imageId)
      const nextIndex = index + direction
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current
      const next = [...current]
      const [item] = next.splice(index, 1)
      next.splice(nextIndex, 0, item)
      return next
    })
  }

  const handleImageDrop = targetImageId => {
    if (!draggedImageId || draggedImageId === targetImageId) return
    setImages(current => {
      const draggedIndex = current.findIndex(image => image.id === draggedImageId)
      const targetIndex = current.findIndex(image => image.id === targetImageId)
      if (draggedIndex < 0 || targetIndex < 0) return current
      const next = [...current]
      const [item] = next.splice(draggedIndex, 1)
      next.splice(targetIndex, 0, item)
      return next
    })
    setDraggedImageId('')
  }

  const validateStep = (targetStep = step, mode = 'active') => {
    const nextErrors = {}
    const isDraft = mode === 'draft'

    if (targetStep >= 1) {
      if (!form.title.trim()) nextErrors.title = 'Add a clear listing title.'
      if (!isDraft && !form.make.trim()) nextErrors.make = 'Choose the vehicle make.'
      if (!isDraft && !form.model.trim()) nextErrors.model = 'Add the vehicle make and model.'
      if (!isDraft && (!form.price || Number(form.price) <= 0)) nextErrors.price = 'Add a valid price above NZ$0.'
    }

    if (!isDraft && targetStep >= 2) {
      if (!form.vehicleType) nextErrors.vehicleType = 'Choose the type of vehicle.'
      if (!form.condition) nextErrors.condition = 'Choose the vehicle condition.'
      if (!form.location.trim()) nextErrors.location = 'Choose where the vehicle is located.'
      if (!selectedCity) nextErrors.location = 'Select a matching location from the suggestions or use My location.'
      if (form.mileage && Number(form.mileage) < 0) nextErrors.mileage = 'Mileage cannot be negative.'
      if (form.sleeps && Number(form.sleeps) < 0) nextErrors.sleeps = 'Sleeps cannot be negative.'
      if (form.belts && Number(form.belts) < 0) nextErrors.belts = 'Seat belts cannot be negative.'
    }

    if (!isDraft && targetStep >= 3 && images.length === 0) {
      nextErrors.images = 'Add at least one photo before publishing.'
    }
    if (images.length > MAX_LISTING_PHOTOS) {
      nextErrors.images = `Remove photos until you have at most ${MAX_LISTING_PHOTOS}.`
    }

    const firstError = Object.keys(nextErrors)[0]
    setFieldErrors(nextErrors)
    setGeneralError(nextErrors[firstError] || '')
    return firstError
  }

  const handleNext = () => {
    if (validateStep(step)) return
    setGeneralError('')
    setStep(step + 1)
  }

  const createPayload = statusOverride => {
    const city = selectedCity || {}
    return {
      title: form.title.trim(),
      make: form.make || null,
      model: form.model.trim(),
      description: form.description.trim(),
      price: form.price ? Number(form.price) : null,
      vehicleType: form.vehicleType,
      condition: form.condition,
      transmission: form.transmission || null,
      year: form.year ? Number(form.year) : null,
      mileage: form.mileage ? Number(form.mileage) : null,
      wofExpiry: form.wofExpiry || null,
      regoExpiry: form.regoExpiry || null,
      fuel: form.fuel || null,
      drivetrain: form.drivetrain || null,
      engineCc: form.engineCc ? Number(form.engineCc) : null,
      seats: form.seats ? Number(form.seats) : null,
      doors: form.doors ? Number(form.doors) : null,
      layout: form.layout || null,
      lengthM: form.lengthM ? Number(form.lengthM) : null,
      weightKg: form.weightKg ? Number(form.weightKg) : null,
      freshWaterL: form.freshWaterL ? Number(form.freshWaterL) : null,
      greyWaterL: form.greyWaterL ? Number(form.greyWaterL) : null,
      batteryAh: form.batteryAh ? Number(form.batteryAh) : null,
      solarW: form.solarW ? Number(form.solarW) : null,
      toiletType: form.toiletType || null,
      scExpiry: form.scExpiry || null,
      sleeps: form.sleeps ? Number(form.sleeps) : null,
      belts: form.belts ? Number(form.belts) : null,
      selfContained: form.selfContained,
      location: city.location || form.location.trim(),
      region: city.region || '',
      lat: city.lat ?? null,
      lng: city.lng ?? null,
      status: statusOverride || form.listingStatus,
    }
  }

  const handleSubmit = async (statusOverride = form.listingStatus) => {
    if (submitLock.current || deleteBusy || (isEditing && !canEdit)) return
    const firstError = validateStep(3, statusOverride)
    if (firstError) {
      const stepWithError = ['title', 'make', 'model', 'price'].includes(firstError) ? 1 : firstError === 'images' ? 3 : 2
      if (isEditing) setOpenEditSection(['basics', 'details', 'photos'][stepWithError - 1])
      setStep(stepWithError)
      return
    }

    submitLock.current = true
    setLoading(true)
    setGeneralError('')
    try {
    const isDevListing = isDevSessionActive()
    const { data: { user } } = isDevListing
      ? { data: { user: DEV_USER } }
      : await supabase.auth.getUser()
    if (!user) { setLoading(false); navigate('/login'); return }

    if (!isDevListing) await assertPublicationSchema(supabase)

    const payload = createPayload(statusOverride)
    let listing

    if (isDevListing) {
      listing = { id: editingId || pendingListingId.current || `dev-${crypto.randomUUID()}`, user_id: DEV_USER.id, ...payload }
      pendingListingId.current = listing.id
    } else if (isEditing || pendingListingId.current) {
      listing = { id: editingId || pendingListingId.current }
    } else {
      // Reserve a private draft; retries reuse it rather than duplicating listings.
      const { data, error } = await supabase.from('products').insert({ title: payload.title, status: 'draft', user_id: user.id }).select().single()
      if (error) throw error
      listing = data
      pendingListingId.current = listing.id
    }

    // Las fotos existentes conservan su URL; las nuevas se suben. Al terminar,
    // se reescribe la lista ordenada del MISMO anuncio, no se crea otro.
    const finalUrls = []
    for (const [index, image] of images.entries()) {
      if (!image.file) {
        finalUrls.push(image.url || image.preview)
        continue
      }
      if (isDevListing) {
        finalUrls.push(await fileToDataUrl(image.file))
        continue
      }
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[image.file.type]
      if (!ext || image.file.size > 8 * 1024 * 1024) throw new Error('Use JPEG, PNG or WebP images under 8 MB.')
      const path = `${listing.id}/${Date.now()}-${index}.${ext}`
      const { data: upload, error: uploadError } = await supabase.storage.from('product-images').upload(path, image.file)
      if (uploadError) {
        setGeneralError(uploadError.message)
        setLoading(false)
        return
      }
      if (upload) {
        const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(path)
        finalUrls.push(urlData.publicUrl)
      }
    }

    if (isDevListing) {
      saveDevListing(listing.id, {
        ...payload,
        original_price: (canEdit ? originalPrice : null) ?? getOriginalListingPrice(payload),
        user_id: DEV_USER.id,
        image: finalUrls[0] || null,
        images: finalUrls,
      })
      setLoading(false)
      navigate(`/product/${listing.id}`)
      return
    }

    // A database trigger updates product_images in the same transaction.
    const { error: coverError } = await supabase
      .from('products')
      .update({ ...payload, image: finalUrls[0] || null, images: finalUrls })
      .eq('id', listing.id)
      .eq('user_id', user.id).select('id').single()
    if (coverError) throw coverError

    setLoading(false)
    navigate(statusOverride === 'draft' ? '/profile' : `/product/${listing.id}`)
    } catch (error) {
      setGeneralError(getPublicationErrorMessage(error))
    } finally {
      submitLock.current = false
      setLoading(false)
    }
  }

  const handleDeleteListing = async () => {
    if (!canEdit || submitLock.current || deleteBusy) return
    setDeleteBusy(true)
    setGeneralError('')

    if (isDevSessionActive()) {
      saveDevListing(editingId, { deleted: true })
      navigate('/profile', { replace: true })
      return
    }

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setDeleteBusy(false)
      navigate('/login', { replace: true })
      return
    }

    const { data: deletedListing, error } = await supabase
      .from('products')
      .delete()
      .eq('id', editingId)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle()

    if (error || !deletedListing) {
      setDeleteBusy(false)
      setDeleteOpen(false)
      setGeneralError('Could not delete the listing. Please try again.')
      return
    }

    navigate('/profile', { replace: true })
  }

  if (loadingListing) {
    return (
      <div className="app-shell photo-shell sell-shell">
        <div className="photo-background" style={{ backgroundImage: `url(${sellBackground})` }} aria-hidden="true" />
        <Navbar compact />
        <main className="container page-section" style={{ maxWidth: 980 }}>
          <div className="section-header"><h1 className="page-title">Edit listing</h1></div>
          <div className="panel panel-pad"><FormSkeleton label="Loading listing" /></div>
        </main>
        <Footer />
      </div>
    )
  }

  return (
    <div className="app-shell photo-shell sell-shell">
      <div className="photo-background" style={{ backgroundImage: `url(${sellBackground})` }} aria-hidden="true" />

      <Navbar compact />

      <main className="container page-section" style={{ maxWidth: 980 }}>
        <div className="section-header">
          <div>
            <h1 className="page-title">{isEditing ? 'Edit listing' : 'List a vehicle'}</h1>
            <p className="section-subtitle">
              {isEditing
                ? 'Review the live preview and update any detail of your listing in one place. Changes go live when you save.'
                : 'Create a NZ-ready listing with a map-ready city, ordered photos and a final preview before publishing.'}
            </p>
          </div>
        </div>

        {isEditing && (
          <div className="edit-listing-summary panel">
            {images[0]?.preview && <img src={images[0].preview} alt="" />}
            <div>
              <span className="edit-listing-label">Live preview</span>
              <strong>{form.title || 'Untitled listing'}</strong>
              <span>{formatProductPrice(form.price)} · {LISTING_STATUS_NAMES[form.listingStatus] || 'Active'} · {images.length} photo{images.length === 1 ? '' : 's'}</span>
            </div>
          </div>
        )}

        {/* En movil no caben cuatro pastillas durante la publicación. */}
        {!isEditing && <div className="stepper-compact">
          <span className="step-number">{step}</span>
          <div className="stepper-compact-text">
            <strong>{STEPS[step - 1]}</strong>
          </div>
          <div className="stepper-progress" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step}>
            <span style={{ width: `${(step / STEPS.length) * 100}%` }} />
          </div>
        </div>}

        {!isEditing && <div className="stepper stepper-wide">
          {STEPS.map((label, index) => {
            const number = index + 1
            return (
              <button
                key={label}
                className={`step ${step === number ? 'is-active' : ''} ${step > number ? 'is-done' : ''}`}
                type="button"
                onClick={() => number < step && setStep(number)}
              >
                <span className="step-number">{step > number ? <FiCheck /> : number}</span>
                {label}
              </button>
            )
          })}
        </div>}

        {generalError ? (
          <div className="alert" role="alert" style={{ marginBottom: 16 }}>{generalError}</div>
        ) : canEdit && state?.completeToPublish ? (
          <p className="alert" style={{ marginBottom: 16 }}>Review the listing details, then publish the listing.</p>
        ) : null}

        {canEdit && (
          <div className="publish-actions edit-listing-actions">
            <div className="publish-actions-left">
              <button className="btn btn-danger" type="button" disabled={loading || deleteBusy} onClick={() => setDeleteOpen(true)}>
                <FiTrash2 />
                Delete listing
              </button>
              <button className="btn btn-secondary" type="button" disabled={loading || deleteBusy} onClick={() => navigate(`/product/${editingId}`)}>
                Cancel
              </button>
            </div>
            <div className="publish-actions-right">
              <button className={`btn ${form.listingStatus === 'available' ? 'btn-primary' : 'btn-secondary'}`} type="button" disabled={loading || deleteBusy} onClick={() => handleSubmit(form.listingStatus)}>
                {loading ? 'Saving...' : 'Save changes'}
              </button>
              {form.listingStatus !== 'available' && (
                <button className="btn btn-primary" type="button" disabled={loading || deleteBusy} onClick={() => handleSubmit('available')}>
                  {form.listingStatus === 'draft' ? 'Publish listing' : 'Activate listing'}
                  <FiCheck />
                </button>
              )}
            </div>
          </div>
        )}

        <section className="panel panel-pad">
          {(isEditing || step === 1) && (
            <EditSection editing={isEditing} title="Title, price and description" description="The essentials buyers see first." isOpen={openEditSection === 'basics'} onToggle={() => setOpenEditSection('basics')}>
            <div className="form-grid">
              <FieldError errors={fieldErrors} name="title">
                <label className="field-group">
                  <span>Listing title <em className="field-required" title="Required" aria-hidden="true">*</em></span>
                  <input className={fieldErrorClass(fieldErrors, 'title')} name="title" placeholder="Toyota Hiace Self-Contained Camper" value={form.title} onChange={handleChange} />
                </label>
              </FieldError>
              <div className="dual-field">
                <FieldError errors={fieldErrors} name="make">
                  <label className="field-group">
                    <span>Make <em className="field-required" title="Required" aria-hidden="true">*</em></span>
                    <select className={fieldErrorClass(fieldErrors, 'make')} name="make" value={form.make} onChange={handleChange}>
                      <option value="">Select make</option>
                      {NZ_VEHICLE_CATALOG.map(entry => <option key={entry.make} value={entry.make}>{entry.make}</option>)}
                    </select>
                  </label>
                </FieldError>
                <FieldError errors={fieldErrors} name="model">
                  <ListingModelField
                    key={`${editingId || 'new'}:${form.make}`}
                    make={form.make}
                    models={makeModels}
                    value={form.model}
                    invalid={Boolean(fieldErrors.model)}
                    onChange={value => setFieldValue('model', value)}
                  />
                </FieldError>
              </div>
              <FieldError errors={fieldErrors} name="price">
                <label className="field-group">
                  <span>Price (NZD) <em className="field-required" title="Required" aria-hidden="true">*</em></span>
                  <input className={fieldErrorClass(fieldErrors, 'price')} name="price" type="number" min="0" placeholder="38500" value={form.price} onChange={handleChange} />
                </label>
              </FieldError>
              <label className="field-group">
                <span>Description</span>
                <textarea className="field" name="description" placeholder="Engine, layout, service history, solar, heater, water, storage, known issues..." value={form.description} onChange={handleChange} />
              </label>
            </div>
            </EditSection>
          )}

          {(isEditing || step === 2) && (
            <EditSection editing={isEditing} title="Vehicle details" description="Location, condition, paperwork and technical specifications." isOpen={openEditSection === 'details'} onToggle={() => setOpenEditSection('details')}>
            <div className="form-grid publish-sections">
              <section className="publish-section">
                <header className="publish-section-head">
                  <h3>Vehicle basics</h3>
                </header>
                <div className="filter-grid publish-grid">
                  <FieldError errors={fieldErrors} name="vehicleType">
                    <label className="field-group">
                      <span>Vehicle type <em className="field-required" title="Required" aria-hidden="true">*</em></span>
                      <select className={fieldErrorClass(fieldErrors, 'vehicleType')} name="vehicleType" value={form.vehicleType} onChange={handleChange}>
                        <option value="">Select type</option>
                        {VEHICLE_TYPES.filter(type => type.id !== 'all').map(type => (
                          <option key={type.id} value={type.id}>{type.name}</option>
                        ))}
                      </select>
                    </label>
                  </FieldError>
                  <FieldError errors={fieldErrors} name="condition">
                    <label className="field-group">
                      <span>Condition <em className="field-required" title="Required" aria-hidden="true">*</em></span>
                      <select className={fieldErrorClass(fieldErrors, 'condition')} name="condition" value={form.condition} onChange={handleChange}>
                        <option value="">Select condition</option>
                        {CONDITIONS.map(condition => <option key={condition} value={condition}>{condition}</option>)}
                      </select>
                    </label>
                  </FieldError>
                  <FieldError errors={fieldErrors} name="location" className="field-group-wide publish-location">
                    <LocationField
                      idPrefix="publish"
                      label="Location"
                      placeholder="NZ address, place or GPS coordinates"
                      hint="Select a town, city or street address from the suggestions."
                      onUseMyLocation={handleUseMyLocation}
                      locating={locating}
                      required
                      invalid={Boolean(fieldErrors.location)}
                      value={form.location}
                      selected={selectedCity}
                      onChange={handleLocationChange}
                      onSelect={handleLocationSelect}
                    />
                  </FieldError>

                </div>
              </section>

              <section className="publish-section">
                <header className="publish-section-head">
                  <h3>Engine and running gear</h3>
                </header>
                <p className="publish-section-note">Buyers filter by these, so every field you fill puts the listing in front of more people.</p>
                <div className="filter-grid publish-grid">
                  <label className="field-group">
                    <span>Year</span>
                    <input className="field" name="year" type="number" min="1950" max="2100" placeholder="2014" value={form.year} onChange={handleChange} />
                  </label>
                  <FieldError errors={fieldErrors} name="mileage">
                    <label className="field-group"><span>Mileage (km)</span><input className={fieldErrorClass(fieldErrors, 'mileage')} name="mileage" type="number" min="0" placeholder="168000" value={form.mileage} onChange={handleChange} /></label>
                  </FieldError>
                  <label className="field-group">
                    <span>Fuel</span>
                    <select className="field" name="fuel" value={form.fuel} onChange={handleChange}>
                      <option value="">Select fuel</option>
                      {FUELS.map(item => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                  <label className="field-group">
                    <span>Transmission</span>
                    <select className="field" name="transmission" value={form.transmission} onChange={handleChange}>
                      <option value="">Select transmission</option>
                      <option value="Automatic">Automatic</option>
                      <option value="Manual">Manual</option>
                    </select>
                  </label>
                  <label className="field-group">
                    <span>Drivetrain</span>
                    <select className="field" name="drivetrain" value={form.drivetrain} onChange={handleChange}>
                      <option value="">Select drivetrain</option>
                      {DRIVETRAINS.map(item => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                  <label className="field-group"><span>Engine (cc)</span><input className="field" name="engineCc" type="number" min="0" placeholder="2982" value={form.engineCc} onChange={handleChange} /></label>
                </div>
              </section>

              <section className="publish-section">
                <header className="publish-section-head">
                  <h3>Space and seats</h3>
                </header>
                <div className="filter-grid publish-grid">
                  <FieldError errors={fieldErrors} name="belts">
                    <label className="field-group"><span>Seat belts</span><input className={fieldErrorClass(fieldErrors, 'belts')} name="belts" type="number" min="0" placeholder="3" value={form.belts} onChange={handleChange} /></label>
                  </FieldError>
                  <label className="field-group"><span>Seats</span><input className="field" name="seats" type="number" min="0" placeholder="5" value={form.seats} onChange={handleChange} /></label>
                  <label className="field-group"><span>Doors</span><input className="field" name="doors" type="number" min="0" placeholder="4" value={form.doors} onChange={handleChange} /></label>
                </div>
              </section>

              <section className="publish-section">
                <header className="publish-section-head">
                  <h3>Paperwork</h3>
                </header>
                <div className="filter-grid publish-grid">
                  <label className="field-group"><span>WOF expiry</span><input className="field" name="wofExpiry" type="date" value={form.wofExpiry} onChange={handleChange} /></label>
                  <label className="field-group"><span>Rego expiry</span><input className="field" name="regoExpiry" type="date" value={form.regoExpiry} onChange={handleChange} /></label>
                </div>
              </section>

              {isCamper && (
              <section className="publish-section">
                <header className="publish-section-head">
                  <h3>Camper layout</h3>
                </header>
                <div className="filter-grid publish-grid">
                  <FieldError errors={fieldErrors} name="sleeps">
                    <label className="field-group"><span>Sleeps</span><input className={fieldErrorClass(fieldErrors, 'sleeps')} name="sleeps" type="number" min="0" placeholder="2" value={form.sleeps} onChange={handleChange} /></label>
                  </FieldError>
                  <label className="field-group">
                    <span>Layout</span>
                    <select className="field" name="layout" value={form.layout} onChange={handleChange}>
                      <option value="">Select layout</option>
                      {LAYOUTS.map(item => <option key={item} value={item}>{item}</option>)}
                    </select>
                  </label>
                  <label className="field-group"><span>Length (m)</span><input className="field" name="lengthM" type="number" min="0" step="0.1" placeholder="5.4" value={form.lengthM} onChange={handleChange} /></label>
                  <label className="field-group"><span>Weight (kg)</span><input className="field" name="weightKg" type="number" min="0" placeholder="3200" value={form.weightKg} onChange={handleChange} /></label>
                </div>
              </section>
              )}

              {isCamper && (
              <section className="publish-section">
                <header className="publish-section-head">
                  <h3>Off-grid and self-containment</h3>
                </header>
                <div className="filter-grid publish-grid">
                  <label className="field-group"><span>Fresh water (L)</span><input className="field" name="freshWaterL" type="number" min="0" placeholder="80" value={form.freshWaterL} onChange={handleChange} /></label>
                  <label className="field-group"><span>Grey water (L)</span><input className="field" name="greyWaterL" type="number" min="0" placeholder="80" value={form.greyWaterL} onChange={handleChange} /></label>
                  <label className="field-group"><span>Battery (Ah)</span><input className="field" name="batteryAh" type="number" min="0" placeholder="100" value={form.batteryAh} onChange={handleChange} /></label>
                  <label className="field-group"><span>Solar (W)</span><input className="field" name="solarW" type="number" min="0" placeholder="200" value={form.solarW} onChange={handleChange} /></label>
                  <label className="field-group">
                    <span>Toilet</span>
                    <select className="field" name="toiletType" value={form.toiletType} onChange={handleChange}>
                      {TOILET_TYPES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                  <div className="self-contained-controls">
                    <label className="field-group">
                      <span>Self-contained expiry</span>
                      <input
                        className="field"
                        name="scExpiry"
                        type="date"
                        value={form.scExpiry}
                        onChange={handleChange}
                        disabled={!form.selfContained}
                      />
                    </label>
                    <label className="toggle-row publish-toggle">
                      <input type="checkbox" name="selfContained" checked={form.selfContained} onChange={handleChange} />
                      Self-contained
                    </label>
                  </div>
                </div>
              </section>
              )}

              {!isCamper && form.vehicleType && (
                <p className="publish-section-note">
                  Layout, berths and off-grid details only apply to campervans, motorhomes, van conversions and camperised cars.
                </p>
              )}
            </div>
            </EditSection>
          )}

          {(isEditing || step === 3) && (
            <EditSection editing={isEditing} title="Photos" description="The first photo is the cover. Drag to reorder them." isOpen={openEditSection === 'photos'} onToggle={() => setOpenEditSection('photos')}>
            <div>
              <FieldError errors={fieldErrors} name="images">
                <label className="upload-zone">
                  <input type="file" multiple accept="image/*" onChange={handleImages} style={{ display: 'none' }} />
                  <span>
                    <FiCamera size={38} />
                    <strong style={{ display: 'block', marginTop: 12, color: 'var(--ink)' }}>Upload up to {MAX_LISTING_PHOTOS} photos ({images.length}/{MAX_LISTING_PHOTOS})</strong>
                    <span>Drag photos to reorder. The first photo becomes the cover.</span>
                  </span>
                </label>
              </FieldError>

              {images.length > 0 && (
                <div className="preview-row sortable-preview-row">
                  {images.map((image, index) => (
                    <div
                      className="preview-tile sortable-preview-tile"
                      draggable
                      key={image.id}
                      onDragStart={() => setDraggedImageId(image.id)}
                      onDragOver={event => event.preventDefault()}
                      onDrop={() => handleImageDrop(image.id)}
                    >
                      <img src={image.preview} alt="" loading="lazy" decoding="async" />
                      <span className="photo-order">{index === 0 ? 'Cover' : index + 1}</span>
                      <button className="icon-btn drag-handle" type="button" aria-label="Drag photo">
                        <FiMove />
                      </button>
                      <div className="photo-actions">
                        <button className="icon-btn" type="button" disabled={index === 0} onClick={() => moveImage(image.id, -1)} aria-label="Move photo left">
                          <FiArrowLeft />
                        </button>
                        <button className="icon-btn" type="button" disabled={index === images.length - 1} onClick={() => moveImage(image.id, 1)} aria-label="Move photo right">
                          <FiArrowRight />
                        </button>
                        <button className="icon-btn" type="button" onClick={() => removeImage(image.id)} aria-label="Remove photo">
                          <FiX />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            </EditSection>
          )}

          {(isEditing || step === 4) && (
            <EditSection editing={isEditing} title="Preview and status" description="Check how the listing looks and choose its visibility." isOpen={openEditSection === 'preview'} onToggle={() => setOpenEditSection('preview')}>
            <div className="publish-preview-layout">
              <div>
                <h2 className="section-title" style={{ fontSize: '1.35rem', marginBottom: 14 }}>Preview</h2>
                <ProductCard product={previewProduct} preview />
              </div>

              <div className="panel preview-summary">
                {isEditing ? (
                  <div className="preview-summary-row">
                    <span>Status</span>
                    <strong>{LISTING_STATUS_NAMES[form.listingStatus] || 'Active'}</strong>
                  </div>
                ) : (
                  <label className="preview-summary-row preview-summary-field">
                    <span>Status</span>
                    <select className="field" name="listingStatus" value={form.listingStatus} onChange={handleChange}>
                      {NEW_LISTING_STATUSES.map(status => <option key={status.id} value={status.id}>{status.name}</option>)}
                    </select>
                  </label>
                )}
                <div className="preview-summary-row">
                  <span>Price</span>
                  <strong><ProductPrice product={previewProduct} /></strong>
                </div>
                <div className="preview-summary-row">
                  <span>Location</span>
                  <strong>{selectedCity ? [selectedCity.location, selectedCity.region].filter(Boolean).join(', ') : form.location || '-'}</strong>
                </div>
                <div className="preview-summary-row">
                  <span>Photos</span>
                  <strong>{images.length}/{MAX_LISTING_PHOTOS}</strong>
                </div>
                <p className="section-subtitle">{previewProduct.description}</p>
              </div>
            </div>
            </EditSection>
          )}

          {!isEditing && (
            <div className="publish-actions">
              {step > 1 ? (
                <button className="btn btn-secondary" type="button" onClick={() => { setStep(step - 1); setGeneralError('') }}>
                  <FiArrowLeft />Back
                </button>
              ) : <span />}

              <div className="publish-actions-right">
                <button className="btn btn-secondary" type="button" disabled={loading || !form.title.trim()} onClick={() => handleSubmit('draft')}>
                  Save draft
                </button>
                {step < 4 ? (
                  <button className="btn btn-primary" type="button" onClick={handleNext}>Next<FiArrowRight /></button>
                ) : (
                  <button className="btn btn-primary" type="button" disabled={loading} onClick={() => handleSubmit(form.listingStatus)}>
                    {loading ? 'Saving...' : form.listingStatus === 'available' ? 'Publish listing' : 'Save listing'}
                    {loading ? null : <FiCheck />}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </main>

      {deleteOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="manage-delete-listing-title" onClick={() => { if (!deleteBusy) setDeleteOpen(false) }}>
          <div className="panel panel-pad modal-card" onClick={event => event.stopPropagation()}>
            <h2 id="manage-delete-listing-title" className="section-title" style={{ fontSize: '1.2rem' }}>Delete listing?</h2>
            <p className="section-subtitle">“{form.title || 'This listing'}” will be permanently deleted. This action cannot be undone.</p>
            <div className="modal-actions">
              <button className="btn btn-secondary" type="button" disabled={deleteBusy} onClick={() => setDeleteOpen(false)}>Cancel</button>
              <button className="btn btn-danger" type="button" disabled={deleteBusy} onClick={handleDeleteListing}>
                {deleteBusy ? 'Deleting...' : 'Delete listing'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  )
}

function EditSection({ editing, title, description, isOpen, onToggle, children }) {
  if (!editing) return children

  return (
    <section className={`edit-form-section ${isOpen ? 'is-open' : ''}`}>
      <button
        className="edit-form-section-head"
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
      >
        <span>
          <strong>{title}</strong>
          <small>{description}</small>
        </span>
        <FiChevronDown aria-hidden="true" />
      </button>
      {isOpen && <div className="edit-form-section-body">{children}</div>}
    </section>
  )
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('The image could not be read.'))
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(file)
  })
}

function FieldError({ errors, name, children, className = '' }) {
  return (
    <div className={`field-shell ${className}`}>
      {children}
      {errors[name] && <span className="field-message">{errors[name]}</span>}
    </div>
  )
}
