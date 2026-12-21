/**
 * Cabecera de la portada: titulo, sugerencias rapidas y caja de busqueda.
 *
 * Solo pinta y avisa: el estado de la busqueda vive en la portada. La altura
 * en movil esta calculada en CSS para que debajo quepa justo una fila de
 * tarjetas, asi que conviene no anadir elementos aqui sin revisar home.css.
 */

import { useLayoutEffect, useRef } from 'react'
import { FiBookmark, FiSettings } from 'react-icons/fi'
import { QUICK_SEARCHES } from '../../constants/filters'

/**
 * @param {object} props
 * @param {string} props.backgroundImage foto de fondo del hero
 * @param {string} props.search texto escrito en la caja
 * @param {boolean} props.isSearchSaved si la busqueda actual ya esta archivada
 * @param {(value: string) => void} props.onSearchChange
 * @param {(event: KeyboardEvent) => void} props.onSearchKeyDown lanza la busqueda con Enter
 * @param {(filters: object) => void} props.onQuickSearch aplica una sugerencia
 * @param {() => void} props.onToggleSaveSearch archiva o desarchiva la busqueda
 * @param {() => void} props.onOpenFilters abre el panel de filtros avanzados
 */
export default function HeroSearch({
  backgroundImage,
  search,
  isSearchSaved,
  onSearchChange,
  onSearchKeyDown,
  onQuickSearch,
  onToggleSaveSearch,
  onOpenFilters,
}) {
  const heroRef = useRef(null)

  useLayoutEffect(() => {
    const hero = heroRef.current
    const topbar = hero.parentElement?.querySelector(':scope > .topbar')
    let viewportWidth

    function syncViewportHeight() {
      // Facebook en iOS cambia incluso 100svh al ocultar sus barras. Mantener
      // la altura inicial evita desplazar los resultados durante el scroll.
      if (viewportWidth === window.innerWidth) return
      viewportWidth = window.innerWidth
      hero.style.setProperty('--hero-viewport-height', `${window.innerHeight}px`)
    }

    function sizeBackground() {
      // The fixed layer starts at the viewport top so it also covers the hero
      // when the navbar hides. Size the photo to the hero's initial bottom.
      const bottom = Math.ceil(hero.getBoundingClientRect().bottom + window.scrollY)
      hero.style.setProperty('--hero-image-height', `${bottom}px`)
    }

    syncViewportHeight()
    window.addEventListener('resize', syncViewportHeight)
    sizeBackground()
    const observer = new ResizeObserver(sizeBackground)
    observer.observe(hero)
    if (topbar) observer.observe(topbar)
    return () => {
      window.removeEventListener('resize', syncViewportHeight)
      observer.disconnect()
    }
  }, [])

  return (
    <header ref={heroRef} className="hero">
      <div className="hero-backdrop" aria-hidden="true" style={{ backgroundImage: `url(${backgroundImage})` }}>
        <div className="hero-image" />
      </div>
      <div className="hero-inner">
        <h1>Your next ride is out there.</h1>

        <div className="hero-quick-filters" aria-label="Search suggestions">
          {QUICK_SEARCHES.map(suggestion => (
            <button key={suggestion.label} type="button" onClick={() => onQuickSearch(suggestion.filters)}>
              {suggestion.label}
            </button>
          ))}
        </div>

        <div className="hero-search">
          <input
            type="search"
            placeholder="Model, city, WOF..."
            value={search}
            onChange={event => onSearchChange(event.target.value)}
            onKeyDown={onSearchKeyDown}
          />
          <button
            className={`hero-search-save ${isSearchSaved ? 'is-saved' : ''}`}
            type="button"
            onClick={onToggleSaveSearch}
            aria-pressed={isSearchSaved}
            aria-label={isSearchSaved ? 'Remove saved search' : 'Save this search'}
          >
            <FiBookmark />
          </button>
          <span className="hero-search-divider" aria-hidden="true" />
          <button className="hero-search-filters" type="button" onClick={onOpenFilters}>
            <FiSettings />
            Filters
          </button>
        </div>
      </div>
    </header>
  )
}
