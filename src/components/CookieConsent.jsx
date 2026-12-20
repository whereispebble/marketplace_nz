import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FiShield, FiX } from 'react-icons/fi'
import {
  clearStoredHomeStates,
  saveCookiePreference,
  useCookiePreference,
} from '../services/browserPreferences'

const CookieSettingsContext = createContext(null)

export function CookieSettingsButton() {
  const openSettings = useContext(CookieSettingsContext)

  return (
    <button type="button" className="site-footer-settings" onClick={event => openSettings(event.currentTarget)}>
      Cookie settings
    </button>
  )
}

export default function CookieConsent({ children }) {
  const preference = useCookiePreference()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const headingRef = useRef(null)
  const triggerRef = useRef(null)

  useEffect(() => {
    if (preference !== 'accepted') clearStoredHomeStates()
  }, [preference])

  useEffect(() => {
    if (settingsOpen) headingRef.current?.focus()
  }, [settingsOpen])

  function openSettings(trigger) {
    triggerRef.current = trigger
    setSettingsOpen(true)
  }

  function closeSettings() {
    setSettingsOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
    triggerRef.current = null
  }

  function choosePreference(choice) {
    saveCookiePreference(choice)
    closeSettings()
  }

  return (
    <CookieSettingsContext.Provider value={openSettings}>
      {children}
      {(!preference || settingsOpen) && (
        <section
          className="cookie-consent"
          aria-labelledby="cookie-consent-title"
          onKeyDown={event => {
            if (event.key === 'Escape' && preference && settingsOpen) closeSettings()
          }}
        >
          <div className="cookie-consent-header">
            <span className="cookie-consent-icon"><FiShield aria-hidden="true" /></span>
            <h2 id="cookie-consent-title" ref={headingRef} tabIndex={-1}>Cookie settings</h2>
            {preference && settingsOpen && (
              <button type="button" className="cookie-consent-close" aria-label="Close cookie settings" onClick={closeSettings}>
                <FiX aria-hidden="true" />
              </button>
            )}
          </div>
          <p>
            Essential storage keeps RoadMarket working. Optional storage remembers your filters and results view when you reload this tab.{' '}
            <Link to="/privacy">Privacy policy</Link>
          </p>
          <div className="cookie-consent-actions">
            <button type="button" className="btn btn-secondary" onClick={() => choosePreference('essential')}>Essential only</button>
            <button type="button" className="btn btn-primary" onClick={() => choosePreference('accepted')}>Accept all</button>
          </div>
        </section>
      )}
    </CookieSettingsContext.Provider>
  )
}
