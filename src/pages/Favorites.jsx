/**
 * Vehiculos guardados.
 *
 * Con sesion iniciada salen de la tabla favorites del usuario; sin sesion, de
 * la copia local del navegador, que se borra al entrar o salir de una cuenta.
 */

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiHeart } from 'react-icons/fi'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import ProductCard from '../components/ProductCard'
import { VehicleGridSkeleton } from '../components/Skeletons'
import { FAVORITES_UPDATED_EVENT, getFavoriteProducts } from '../services/favorites'

export default function Favorites() {
  const [favorites, setFavorites] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let ignore = false
    let revision = 0

    async function loadFavorites() {
      const request = ++revision
      setLoading(true)
      setError('')
      try {
        const savedProducts = await getFavoriteProducts()
        if (!ignore && request === revision) setFavorites(savedProducts)
      } catch {
        if (!ignore && request === revision) setError('Could not load saved vehicles. Please try again.')
      } finally {
        if (!ignore && request === revision) setLoading(false)
      }
    }

    loadFavorites()
    window.addEventListener(FAVORITES_UPDATED_EVENT, loadFavorites)
    return () => {
      window.removeEventListener(FAVORITES_UPDATED_EVENT, loadFavorites)
      ignore = true
    }
  }, [])

  return (
    <div className="app-shell">
      <Navbar compact />

      <main className="container page-section favorites-page">
        {error && <p role="alert">{error}</p>}
        <div className="section-header favorites-header">
          <div>
            <h1 className="page-title">Saved vehicles</h1>
            <p className="section-subtitle">The rides you’ve got your eye on.</p>
          </div>
          {!loading && !error && <span className="badge badge-accent"><FiHeart />{favorites.length}</span>}
        </div>

        {loading ? <VehicleGridSkeleton label="Loading saved vehicles" /> : error ? null : favorites.length === 0 ? (
          <div className="empty-state panel">
            <div>
              <FiHeart size={44} />
              <h2>No saved vehicles yet</h2>
              <p>Save campervans and motorhomes to compare them later.</p>
              <Link to="/" className="btn btn-primary">Browse vehicles</Link>
            </div>
          </div>
        ) : (
          <div className="products-grid">
            {favorites.map(product => <ProductCard key={`favorite-${product.id}`} product={product} initiallyLiked />)}
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}
