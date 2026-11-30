export default function BrandLogo({ className = '', decorative = false }) {
  return (
    <span className={`brand-logo ${className}`.trim()}>
      <img src="/branding/roadmarket-logo.webp?v=circle" width="1187" height="184" alt={decorative ? '' : 'RoadMarket'} />
    </span>
  )
}
