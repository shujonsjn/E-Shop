// Anonymous traffic analytics.
//
// Where the data lives
// --------------------
// The project has no dedicated analytics table yet, and the shared `store` row
// is writable only by a signed-in admin (RLS). The public `reviews` table is
// the only append-only, publicly readable table a visitor can write to, so the
// traffic events are stored there under a reserved marker:
//
//   user_name = "__view__"
//   user_id   = "sv:..."  site page view
//               "su:..."  site unique visitor (one per device per day)
//               "pv:..."  product view
//               "pu:..."  product unique visitor (one per device per day)
//
// Real reviews never use that marker, and fetchReviewsRemote() filters it out,
// so customers and the admin review screen never see these rows. No personal
// data (name, phone, IP, address) is stored. The id is a random anonymous
// device id created in localStorage.
//
// The traffic screen reads these rows back and aggregates them in the browser.
// A dedicated table/RPC can replace this later without changing the screen.

import { supabase, isSupabaseConfigured } from '../lib/supabase'

export const TRAFFIC_MARKER = '__view__'
const SITE_KEY = '__site__'
const DEVICE_KEY = 'gb_traffic_device'
const LOCAL_KEY = 'gb_traffic_local'
const ONCE_PREFIX = 'gb_traffic_once:'
const MAX_LOCAL_DAYS = 60
const PAGE_SIZE = 1000
const MAX_ROWS = 12000
const CACHE_MS = 60 * 1000

let deviceCache = null
let warnOnce = false
let idCounter = 0

const randomId = () => {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  } catch {
    /* fall through */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

const getDeviceId = () => {
  if (deviceCache) return deviceCache
  try {
    const saved = localStorage.getItem(DEVICE_KEY)
    if (saved) {
      deviceCache = saved
      return saved
    }
    const fresh = randomId()
    localStorage.setItem(DEVICE_KEY, fresh)
    deviceCache = fresh
    return fresh
  } catch {
    deviceCache = randomId()
    return deviceCache
  }
}

const nextRowId = () => {
  idCounter = (idCounter + 1) % 1000
  return Date.now() * 1000 + idCounter
}

// Local calendar day, because the shop's audience is in Bangladesh.
export const dayKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const local = new Date(date)
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset())
  return local.toISOString().slice(0, 10)
}

const isLocalHost = () => {
  if (typeof window === 'undefined') return true
  const host = String(window.location.hostname || '').toLowerCase()
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local')
  )
}

const canUseCloud = () =>
  typeof window !== 'undefined' && isSupabaseConfigured && Boolean(supabase)

const shouldTrackCloud = () => {
  if (!canUseCloud()) return false
  if (isLocalHost()) return false
  if (String(window.location.pathname || '').startsWith('/admin')) return false
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return false
  return true
}

const shouldTrackLocal = () => {
  if (typeof window === 'undefined') return false
  if (String(window.location.pathname || '').startsWith('/admin')) return false
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return false
  return true
}

// The unique rows only need to be written once per device/day. Checking a local
// flag avoids a guaranteed 23505 duplicate on every later page view.
const firstOnce = (kind, id) => {
  try {
    const key = `${ONCE_PREFIX}${kind}:${id}`
    if (localStorage.getItem(key)) return false
    localStorage.setItem(key, '1')
    return true
  } catch {
    return true
  }
}

const insertViewRow = async (row) => {
  if (!shouldTrackCloud()) return
  try {
    const { error } = await supabase.from('reviews').insert(row)
    if (error && error.code !== '23505' && !warnOnce) {
      warnOnce = true
      console.warn(`[traffic] could not save an anonymous view event: ${error.message}`)
    }
  } catch (error) {
    if (!warnOnce) {
      warnOnce = true
      console.warn(`[traffic] could not save an anonymous view event: ${error?.message || error}`)
    }
  }
}

/* --------------------------------------------------------------- local copy */

const emptyLocal = () => ({ days: {} })

const readLocal = () => {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== 'object' || !parsed.days || typeof parsed.days !== 'object') {
      return emptyLocal()
    }
    return parsed
  } catch {
    return emptyLocal()
  }
}

const pruneLocal = (data) => {
  const oldest = new Date()
  oldest.setDate(oldest.getDate() - MAX_LOCAL_DAYS)
  const minimum = dayKey(oldest)
  Object.keys(data.days).forEach((key) => {
    if (key < minimum) delete data.days[key]
  })
  return data
}

const writeLocal = (data) => {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(pruneLocal(data)))
  } catch {
    /* local analytics is a fallback; a full storage must never break a page */
  }
}

const localDay = (data, key) => {
  if (!data.days[key]) {
    data.days[key] = { siteViews: 0, siteVisitors: [], products: {} }
  }
  const day = data.days[key]
  if (!Array.isArray(day.siteVisitors)) day.siteVisitors = []
  if (!day.products || typeof day.products !== 'object') day.products = {}
  return day
}

const recordLocalSiteView = (key, device) => {
  if (!shouldTrackLocal()) return
  const data = readLocal()
  const day = localDay(data, key)
  day.siteViews += 1
  if (!day.siteVisitors.includes(device)) day.siteVisitors.push(device)
  writeLocal(data)
}

const recordLocalProductView = (productId, key, device) => {
  if (!shouldTrackLocal()) return
  const data = readLocal()
  const day = localDay(data, key)
  const entry = day.products[productId] || { views: 0, visitors: [] }
  entry.views += 1
  if (!Array.isArray(entry.visitors)) entry.visitors = []
  if (!entry.visitors.includes(device)) entry.visitors.push(device)
  day.products[productId] = entry
  writeLocal(data)
}

/* --------------------------------------------------------------- trackers */

export const trackSiteVisit = (path) => {
  if (typeof window === 'undefined') return
  const page = String(path || window.location.pathname || '/')
  if (page.startsWith('/admin')) return

  const key = dayKey()
  const device = getDeviceId()
  recordLocalSiteView(key, device)

  if (!shouldTrackCloud()) return
  const now = new Date()
  insertViewRow({
    id: nextRowId(),
    product_id: SITE_KEY,
    user_id: `sv:${device}:${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    user_name: TRAFFIC_MARKER,
    rating: 5,
    comment: '',
    created_at: now.toISOString(),
  })
  if (firstOnce('site', key)) {
    insertViewRow({
      id: nextRowId(),
      product_id: SITE_KEY,
      user_id: `su:${key}:${device}`,
      user_name: TRAFFIC_MARKER,
      rating: 5,
      comment: '',
      created_at: now.toISOString(),
    })
  }
}

export const trackProductView = (product) => {
  if (typeof window === 'undefined' || product == null || product.id == null) return
  const productId = String(product.id)
  const key = dayKey()
  const device = getDeviceId()
  recordLocalProductView(productId, key, device)

  if (!shouldTrackCloud()) return
  const now = new Date()
  insertViewRow({
    id: nextRowId(),
    product_id: productId,
    user_id: `pv:${device}:${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    user_name: TRAFFIC_MARKER,
    rating: 5,
    comment: '',
    created_at: now.toISOString(),
  })
  if (firstOnce('product', `${productId}:${key}`)) {
    insertViewRow({
      id: nextRowId(),
      product_id: productId,
      user_id: `pu:${key}:${device}`,
      user_name: TRAFFIC_MARKER,
      rating: 5,
      comment: '',
      created_at: now.toISOString(),
    })
  }
}

/* --------------------------------------------------------------- reporting */

const rangeStart = (range) => {
  if (range === 'all') return null
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  if (range === '7d') start.setDate(start.getDate() - 6)
  if (range === '30d') start.setDate(start.getDate() - 29)
  return start
}

const rangeDays = (range) => {
  if (range === 'today') return 1
  if (range === '7d') return 7
  if (range === '30d') return 30
  return 14
}

const fillDaily = (dailyMap, range) => {
  const days = rangeDays(range)
  const end = new Date()
  end.setHours(0, 0, 0, 0)
  const list = []
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(end)
    date.setDate(end.getDate() - offset)
    const key = dayKey(date)
    const entry = dailyMap.get(key)
    list.push({
      date: key,
      views: entry?.views || 0,
      visitors: entry?.visitorSet ? entry.visitorSet.size : entry?.visitors || 0,
    })
  }
  return list
}

const emptyProduct = (id) => ({ id: String(id), views: 0, visitorSet: new Set() })

const buildResult = ({ dailyMap, productsMap, siteViews, siteVisitors, range, source, capped, error }) => {
  const topProducts = [...productsMap.values()]
    .map((entry) => ({
      id: entry.id,
      views: entry.views,
      visitors: entry.visitorSet.size,
    }))
    .filter((entry) => entry.views > 0 || entry.visitors > 0)
    .sort((a, b) => b.views - a.views || b.visitors - a.visitors)

  const productViews = topProducts.reduce((sum, entry) => sum + entry.views, 0)
  const productVisitors = topProducts.reduce((sum, entry) => sum + entry.visitors, 0)
  const daily = fillDaily(dailyMap, range)

  return {
    range,
    source,
    capped: Boolean(capped),
    error: error || null,
    generatedAt: new Date().toISOString(),
    siteViews,
    siteVisitors,
    productViews,
    productVisitors,
    productsViewed: topProducts.length,
    topProducts,
    daily,
    totalEvents: siteViews + productViews,
  }
}

const fetchViewRows = async (start, end) => {
  if (!supabase) return { rows: [], capped: false, error: null }
  const rows = []
  let from = 0
  let capped = false

  while (rows.length < MAX_ROWS) {
    let query = supabase
      .from('reviews')
      .select('product_id, user_id, created_at')
      .eq('user_name', TRAFFIC_MARKER)
      .order('created_at', { ascending: false })
      .range(from, from + PAGE_SIZE - 1)
    if (start) query = query.gte('created_at', start.toISOString())
    if (end) query = query.lte('created_at', end.toISOString())

    const { data, error } = await query
    if (error) return { rows, capped: false, error }
    const batch = Array.isArray(data) ? data : []
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  if (rows.length >= MAX_ROWS) capped = true
  return { rows, capped, error: null }
}

const aggregateCloud = (rows, range, capped, error) => {
  const dailyMap = new Map()
  const productsMap = new Map()
  const siteVisitorSet = new Set()
  let siteViews = 0

  rows.forEach((row) => {
    const userId = String(row.user_id || '')
    const [kind, first, second] = userId.split(':')
    if (!kind) return
    const key = dayKey(row.created_at)
    if (!key) return

    let day = dailyMap.get(key)
    if (!day) {
      day = { views: 0, visitorSet: new Set() }
      dailyMap.set(key, day)
    }

    if (kind === 'sv') {
      siteViews += 1
      day.views += 1
      return
    }
    if (kind === 'su') {
      const device = second || first
      if (device) {
        siteVisitorSet.add(device)
        day.visitorSet.add(device)
      }
      return
    }
    if (kind !== 'pv' && kind !== 'pu') return

    const productId = String(row.product_id || '')
    if (!productId || productId === SITE_KEY) return
    let product = productsMap.get(productId)
    if (!product) {
      product = emptyProduct(productId)
      productsMap.set(productId, product)
    }
    if (kind === 'pv') {
      product.views += 1
    } else {
      const device = second || first
      if (device) product.visitorSet.add(device)
    }
  })

  return buildResult({
    dailyMap,
    productsMap,
    siteViews,
    siteVisitors: siteVisitorSet.size,
    range,
    source: 'cloud',
    capped,
    error,
  })
}

const aggregateLocal = (range, error) => {
  const data = readLocal()
  const start = rangeStart(range)
  const startKey = start ? dayKey(start) : ''
  const dailyMap = new Map()
  const productsMap = new Map()
  const siteVisitorSet = new Set()
  let siteViews = 0

  Object.keys(data.days)
    .sort()
    .forEach((key) => {
      if (startKey && key < startKey) return
      const day = data.days[key]
      if (!day) return
      const views = Number(day.siteViews) || 0
      siteViews += views
      let daily = dailyMap.get(key)
      if (!daily) {
        daily = { views: 0, visitorSet: new Set() }
        dailyMap.set(key, daily)
      }
      daily.views += views
      ;(Array.isArray(day.siteVisitors) ? day.siteVisitors : []).forEach((device) => {
        siteVisitorSet.add(device)
        daily.visitorSet.add(device)
      })

      Object.entries(day.products || {}).forEach(([productId, entry]) => {
        if (!entry) return
        let product = productsMap.get(productId)
        if (!product) {
          product = emptyProduct(productId)
          productsMap.set(productId, product)
        }
        product.views += Number(entry.views) || 0
        ;(Array.isArray(entry.visitors) ? entry.visitors : []).forEach((device) =>
          product.visitorSet.add(device)
        )
      })
    })

  return buildResult({
    dailyMap,
    productsMap,
    siteViews,
    siteVisitors: siteVisitorSet.size,
    range,
    source: 'local',
    capped: false,
    error,
  })
}

const cache = new Map()

/**
 * Aggregated traffic for the admin screen.
 * Cloud data is used in production; a preview/localhost build uses the local
 * copy so test visits never pollute the live numbers.
 */
export const fetchTrafficAnalytics = async ({ range = '7d', force = false } = {}) => {
  const useLocalOnly = isLocalHost() || !canUseCloud()
  const key = `${useLocalOnly ? 'local' : 'cloud'}:${range}`
  const cached = cache.get(key)
  if (!force && cached && Date.now() - cached.at < CACHE_MS) return cached.value

  if (useLocalOnly) {
    const value = aggregateLocal(range, null)
    cache.set(key, { at: Date.now(), value })
    return value
  }

  const start = rangeStart(range)
  const end = new Date()
  const { rows, capped, error } = await fetchViewRows(start, end)
  if (error) {
    const value = aggregateLocal(range, error)
    cache.set(key, { at: Date.now(), value })
    return value
  }

  const value = aggregateCloud(rows, range, capped, null)
  cache.set(key, { at: Date.now(), value })
  return value
}

/** Refresh the screen immediately after a visitor event on this device. */
export const clearTrafficCache = () => cache.clear()
