export const PRICE_MODES = { plant: 'Planta', delivery: 'Delivery', wholesale: 'Mayor' } as const
export type PriceMode = keyof typeof PRICE_MODES

export function productPrice(
  product: { price_usd: number; delivery_price_usd: number | null; wholesale_price_usd: number | null },
  mode: PriceMode,
) {
  if (mode === 'delivery') return product.delivery_price_usd ?? product.price_usd
  if (mode === 'wholesale') return product.wholesale_price_usd ?? product.price_usd
  return product.price_usd
}

export function normalizeCustomerDocument(value: string) {
  const cleaned = value.trim().toUpperCase().replace(/[ .-]/g, '')
  const normalized = /^\d+$/.test(cleaned) ? `V${cleaned}` : cleaned
  return /^[VE][1-9][0-9]{5,8}$/.test(normalized) ? normalized : ''
}
