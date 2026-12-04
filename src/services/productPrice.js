import { PUBLIC_LISTING_STATUSES } from '../constants/listingStatus.js'

const priceFormatter = new Intl.NumberFormat('en-NZ')

export function formatProductPrice(value) {
  return `NZ$${priceFormatter.format(Number(value || 0))}`
}

export function getOriginalListingPrice(product) {
  if (product.original_price != null) return product.original_price
  if (PUBLIC_LISTING_STATUSES.includes(product.status)) {
    const price = Number(product.price)
    if (Number.isFinite(price) && price > 0) return price
  }
  return null
}

export function getDiscountedFromPrice(product) {
  const currentPrice = Number(product.price)
  const originalPrice = Number(product.original_price)
  return currentPrice > 0 && Number.isFinite(originalPrice) && originalPrice > currentPrice
    ? originalPrice
    : null
}
