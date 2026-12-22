import { getSupabase } from '../lib/supabase'
import { pullStore, readLocal, readRemote, saveStore } from './store'
import {
  buildCategoryCatalog,
  mergeCategoryCatalog,
  mergeFeedProducts,
  RESELLERHUB_SOURCE,
} from '../../shared/resellerhub-core.js'

const basePath = () => {
  const base = import.meta.env.BASE_URL || '/'
  return base.endsWith('/') ? base : `${base}/`
}

const adminToken = async () => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return ''
  try {
    const { data } = await supabase.auth.getSession()
    return data?.session?.access_token || ''
  } catch {
    return ''
  }
}

const fetchJson = async (url, options = {}, timeoutMs = 30000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...options, signal: controller.signal })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { message: text.slice(0, 300) }
    }
    return { response, data, text }
  } finally {
    clearTimeout(timer)
  }
}

export const fetchResellerHubFeed = async () => {
  const token = await adminToken()
  if (!token) {
    throw new Error('অ্যাডমিন লগইন পাওয়া যায়নি। আবার লগইন করে চেষ্টা করুন।')
  }
  const { response, data } = await fetchJson(`${basePath()}api/resellerhub/feed`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!response.ok || !data?.ok) {
    const error = new Error(
      data?.message ||
        (response.status === 404
          ? 'সিঙ্ক API এখনো ডিপ্লয় হয়নি। একটু পরে আবার চেষ্টা করুন।'
          : `সিঙ্ক API এরর (HTTP ${response.status})`)
    )
    error.code = data?.code || 'api_error'
    throw error
  }
  return data
}

export const fetchResellerHubCatalog = async () => {
  const { response, data } = await fetchJson(
    `${basePath()}data/resellerhub-catalog.json`,
    { cache: 'no-store' },
    60000
  )
  if (!response.ok || !Array.isArray(data?.products)) {
    throw new Error('বান্ডল করা ResellerHub ক্যাটালগ পাওয়া যায়নি।')
  }
  return data
}

/**
 * The live API feed only returns price/stock/basic fields — its `sub` and
 * `subsub` are empty for every product. The bundled catalogue has the scraped
 * supplier section, all photos and the cleaned description for the same
 * supplier ids, so blend them in. Stock always comes from the live feed.
 * Prices: an existing product keeps the shop's own selling price (the API
 * `price` is a fixed 1.8× markup, not the reseller's customer price), while a
 * brand-new product starts from the bundled catalogue's real retail price.
 * Taxonomy, photos and description prefer the richer bundle.
 */
export const blendCatalogIntoFeed = (feedProducts, catalogProducts) => {
  const bySupplier = new Map()
  ;(Array.isArray(catalogProducts) ? catalogProducts : []).forEach((product) => {
    if (product?.supplierId) bySupplier.set(String(product.supplierId), product)
  })
  return (Array.isArray(feedProducts) ? feedProducts : []).map((product) => {
    const base = bySupplier.get(String(product?.id ?? product?.supplierId)) || null
    if (!base) return product
    return {
      ...base,
      ...product,
      name: base.name || product.name,
      category: product.category || base.category,
      price: Number(base.price) > 0 ? base.price : product.price,
      sub: base.section || product.sub || '',
      subsub: base.subSection || product.subsub || '',
      images:
        Array.isArray(base.images) && base.images.length > 0 ? base.images : product.images,
      description: base.description || product.description,
      colors: Array.isArray(base.colors) && base.colors.length > 0 ? base.colors : product.colors,
    }
  })
}

/**
 * Merge a feed/catalog into the local product list and return the new list,
 * categories and a short summary. The caller decides when to persist.
 */
export const mergeResellerHubData = ({
  feed,
  products,
  categories,
  path = 'api/v1/products',
  now = new Date().toISOString(),
}) => {
  const merged = mergeFeedProducts(products, feed?.products || [], { path, now })
  const catalogCategories =
    Array.isArray(feed?.categories) && feed.categories.length > 0
      ? feed.categories
      : buildCategoryCatalog(feed?.products || [])
  const mergedCategories = mergeCategoryCatalog(categories, catalogCategories)

  return {
    ...merged,
    categories: mergedCategories || categories,
    categoriesChanged: Boolean(mergedCategories),
    source: RESELLERHUB_SOURCE,
  }
}

export const forwardOrderToResellerHub = async (order, { admin = false } = {}) => {
  if (!order?.id) return { ok: false, code: 'bad_order' }
  const token = admin ? await adminToken() : ''
  const phone = order.shippingAddress?.phone || order.phone || ''
  const { response, data } = await fetchJson(
    `${basePath()}api/resellerhub/order`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ orderId: order.id, phone, admin }),
    },
    30000
  )
  if (!response.ok) {
    return {
      ok: false,
      code: data?.code || 'api_error',
      message: data?.message || `ResellerHub API এরর (HTTP ${response.status})`,
      supplierOrder: data?.supplierOrder || null,
    }
  }
  return data || { ok: false, code: 'empty_response' }
}

export const resellerHubLastSyncKey = 'gb_rh_last_sync'
export const resellerHubLastAttemptKey = 'gb_rh_last_attempt'
export const resellerHubAutoSyncKey = 'gb_rh_auto_sync'

/** How often the admin panel picks up new supplier products / fresh stock. */
export const RESELLERHUB_AUTO_INTERVAL_MS = 20 * 60 * 1000

// One run at a time inside this tab. The localStorage timestamp below is the
// cross-tab guard: whichever tab starts first records the attempt, the others
// skip until the next 20-minute window. A memory fallback keeps the guard
// working when localStorage is full or blocked (otherwise every 60-second
// tick would run a full supplier sync).
let backgroundSyncRunning = false
let lastAttemptMemory = 0

const parseAttemptTime = (raw) => {
  if (raw === null || raw === undefined || raw === '') return 0
  const numeric = Number(raw)
  if (Number.isFinite(numeric) && numeric > 0) return numeric
  const parsed = Date.parse(String(raw))
  return Number.isFinite(parsed) ? parsed : 0
}

/** True when the auto-sync switch is on and the last attempt is 20+ min old. */
export const resellerHubAutoSyncDue = (now = Date.now()) => {
  try {
    if (localStorage.getItem(resellerHubAutoSyncKey) === 'off') return false
  } catch {
    /* localStorage unavailable; fall back to the in-memory guard */
  }
  let stored = 0
  try {
    stored = parseAttemptTime(localStorage.getItem(resellerHubLastAttemptKey))
  } catch {
    stored = 0
  }
  const lastAttempt = Math.max(stored, lastAttemptMemory)
  return !lastAttempt || now - lastAttempt >= RESELLERHUB_AUTO_INTERVAL_MS
}

/**
 * Runs one quiet supplier sync straight from the admin panel (no React state):
 * pulls the live feed, blends the bundled taxonomy/photos, merges it into the
 * cloud list and saves only when something actually changed.
 *
 * Used by AdminLayout every 20 minutes, so a new ResellerHub product shows up
 * on the storefront without the admin pressing anything. Selling prices are
 * never overwritten (see mergeFeedProducts).
 */
export const runResellerHubAutoSync = async ({ force = false } = {}) => {
  if (backgroundSyncRunning) return { ok: false, skipped: 'running' }
  if (!force && !resellerHubAutoSyncDue()) return { ok: false, skipped: 'not_due' }
  backgroundSyncRunning = true
  const attemptStamp = () => {
    lastAttemptMemory = Date.now()
    try {
      localStorage.setItem(resellerHubLastAttemptKey, new Date(lastAttemptMemory).toISOString())
    } catch {
      /* private mode or storage full */
    }
  }
  attemptStamp()
  try {
    const [live, catalog] = await Promise.all([
      fetchResellerHubFeed(),
      fetchResellerHubCatalog().catch(() => null),
    ])
    const feed = catalog
      ? { ...live, products: blendCatalogIntoFeed(live.products, catalog.products) }
      : live

    // Pull first so a product added on another device is not dropped, then
    // union the cloud row in as a second safety net.
    await pullStore()
    const byId = new Map()
    ;(Array.isArray(readLocal('products')) ? readLocal('products') : []).forEach((product) => {
      if (product && product.id != null) byId.set(String(product.id), product)
    })
    const remoteProducts = await readRemote('products')
    if (Array.isArray(remoteProducts)) {
      remoteProducts.forEach((product) => {
        if (product && product.id != null && !byId.has(String(product.id))) {
          byId.set(String(product.id), product)
        }
      })
    }

    let categories = readLocal('categories')
    if (!Array.isArray(categories) || categories.length === 0) {
      const remoteCategories = await readRemote('categories')
      if (Array.isArray(remoteCategories)) categories = remoteCategories
    }
    if (!Array.isArray(categories)) categories = []

    const merged = mergeResellerHubData({
      feed,
      products: [...byId.values()],
      categories,
      path: 'api/v1/products',
      now: new Date().toISOString(),
    })

    // saveStore skips cloud writes when the value is identical, so an idle
    // 20-minute check does not create needless Supabase traffic.
    if (merged.categoriesChanged) saveStore('categories', merged.categories)
    saveStore('products', merged.products)

    const now = new Date().toISOString()
    lastAttemptMemory = Date.parse(now) || Date.now()
    try {
      localStorage.setItem(resellerHubLastSyncKey, now)
      localStorage.setItem(resellerHubLastAttemptKey, now)
    } catch {
      /* private mode or storage full */
    }
    window.dispatchEvent(new CustomEvent('gb:remote', { detail: ['categories', 'products'] }))
    window.dispatchEvent(
      new CustomEvent('gb:rh-sync', {
        detail: {
          at: now,
          added: merged.added.length,
          updated: merged.updated.length,
          total: merged.products.length,
        },
      })
    )
    return {
      ok: true,
      added: merged.added.length,
      updated: merged.updated.length,
      total: merged.products.length,
    }
  } catch (error) {
    attemptStamp()
    return { ok: false, message: error?.message || 'ResellerHub sync failed' }
  } finally {
    backgroundSyncRunning = false
  }
}

