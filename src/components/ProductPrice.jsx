import { formatProductPrice, getDiscountedFromPrice } from '../services/productPrice'

export default function ProductPrice({ product }) {
  const discountedFrom = getDiscountedFromPrice(product)

  return (
    <span className="product-price-amounts">
      <span>{formatProductPrice(product.price)}</span>
      {discountedFrom != null && (
        <s className="product-price-original">
          <span className="sr-only">Original price: </span>
          {formatProductPrice(discountedFrom)}
        </s>
      )}
    </span>
  )
}
