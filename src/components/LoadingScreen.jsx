import BrandLogo from './BrandLogo'

/** Full-screen introduction for the marketplace and sign-in. */
export default function LoadingScreen({ label = 'Loading RoadMarket' }) {
  return (
    <div className="brand-loader" role="status">
      <BrandLogo className="brand-loader-logo" decorative />
      <span className="brand-loader-label">{label}</span>
    </div>
  )
}
