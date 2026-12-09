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
 *
 * When products are picked, their order is shuffled once per full page load
 * (a module-level cache keeps the same order while navigating between the home
 * page and Offer Zone). Refreshing the site gives a fresh random order, so the
 * home strip does not always show the same 10 products.
 */
let flashOrderCache = { key: '', ids: [] }

const shuffle = (items) => {
  const next = [...items]
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const temp = next[i]
    next[i] = next[j]
    next[j] = temp
  }
  return next
}

const randomOrder = (items, flashSale) => {
  if (items.length <= 1) return items
  const key = [
    flashSale?.startsAt || '',
    flashSale?.endsAt || '',
    items.map((product) => String(product.id)).join(','),
  ].join('|')

  if (flashOrderCache.key === key && flashOrderCache.ids.length === items.length) {
    const byId = new Map(items.map((product) => [String(product.id), product]))
    const ordered = flashOrderCache.ids.map((id) => byId.get(id)).filter(Boolean)
    if (ordered.length === items.length) return ordered
  }

  const shuffled = shuffle(items)
  flashOrderCache = { key, ids: shuffled.map((product) => String(product.id)) }
  return shuffled
}

export const getFlashSaleProducts = (products, flashSale, now = Date.now()) => {
  if (!Array.isArray(products) || getFlashSaleStatus(flashSale, now) !== 'active') return []
  const ids = Array.isArray(flashSale?.productIds) ? flashSale.productIds.map(String) : []
  if (ids.length > 0) {
    const byId = new Map(products.map((product) => [String(product.id), product]))
    const selected = ids.map((id) => byId.get(id)).filter(Boolean)
    return randomOrder(selected, flashSale)
  }
  return products.filter(
    (product) => product.flashSale === true || product.badges?.includes('Flash Sale')
  )
}
