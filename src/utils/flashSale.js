// One place for the flash-sale rules so the home page, the admin page and the
// "flash" product-row filter all agree on what is live right now.

export const defaultFlashSale = {
  enabled: false,
  title: 'Flash Sale',
  titleBn: 'ফ্ল্যাশ সেল',
  subtitle: 'Limited stock at the best prices',
  subtitleBn: 'সীমিত স্টকে সেরা দাম',
  startsAt: '',
  endsAt: '',
  productIds: [],
}

const parseTime = (value) => {
  if (!value) return null
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? null : time
}

/** off | upcoming | active | ended */
export const getFlashSaleStatus = (flashSale, now = Date.now()) => {
  if (!flashSale?.enabled) return 'off'
  const start = parseTime(flashSale.startsAt)
  const end = parseTime(flashSale.endsAt)
  if (start && now < start) return 'upcoming'
  if (end && now >= end) return 'ended'
  return 'active'
}

export const getFlashSaleRemaining = (flashSale, now = Date.now()) => {
  const end = parseTime(flashSale?.endsAt)
  if (!end) return null
  return Math.max(0, end - now)
}

/**
 * Products that belong in the sale, in the order the admin selected them.
 * Falls back to the old badge-driven list when no products were picked, so
 * items marked "Flash Sale" before this page existed keep working.
 */
export const getFlashSaleProducts = (products, flashSale, now = Date.now()) => {
  if (!Array.isArray(products) || getFlashSaleStatus(flashSale, now) !== 'active') return []
  const ids = Array.isArray(flashSale?.productIds) ? flashSale.productIds.map(String) : []
  if (ids.length > 0) {
    const byId = new Map(products.map((product) => [String(product.id), product]))
    return ids.map((id) => byId.get(id)).filter(Boolean)
  }
  return products.filter(
    (product) => product.flashSale === true || product.badges?.includes('Flash Sale')
  )
}
