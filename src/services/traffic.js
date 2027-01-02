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
// A site page view also carries its traffic source and coarse location in the
// user_id string, because the reviews table has no dedicated columns for them:
//
//   sv:<device>:<random>:<source>:<country>:<city>
//
// source is one of facebook, instagram, whatsapp, messenger, x, google,
// youtube, tiktok, linkedin, telegram, bing, yahoo, pinterest, snapchat,
// reddit, direct, other (older rows have no source and are shown as unknown).
// country is a two-letter code and city is URI-encoded. The source comes from
// the referrer / UTM tag / in-app browser, and the location comes from the
// CDN's own geo headers (api/geo.js) — no IP address is ever stored.
//
// Real reviews never use that marker, and fetchReviewsRemote() filters it out,
// so customers and the admin review screen never see these rows. No personal
// data (name, phone, IP, address) is stored. The id is a random anonymous
// device id created in localStorage.
//
// The traffic screen reads these rows back and aggregates them in the browser.
// A dedicated table/RPC can replace this later without changing the screen.

import { getSupabase, isSupabaseConfigured } from '../lib/supabase'
import { resolveDateRange } from '../utils/dateRange'

export const TRAFFIC_MARKER = '__view__'
const SITE_KEY = '__site__'
const DEVICE_KEY = 'gb_traffic_device'
const ADMIN_DEVICES_KEY = 'gb_traffic_admin_devices'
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

/* ---------------------------------------------------------- admin exclusion */

// Admin/staff visits must never be counted as customer traffic. The device ids
// of admin browsers are remembered permanently (even after logout), and rows
// tagged with those ids are also hidden from the Traffic screen, so an admin
// who browsed before signing in does not pollute the real visit numbers.
const readAdminDevices = () => {
  try {
    const raw = localStorage.getItem(ADMIN_DEVICES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : []
  } catch {
    return []
  }
}

export const markAdminDevice = () => {
  if (typeof window === 'undefined') return
  try {
    const device = String(getDeviceId() || '')
    if (!device) return
    const list = readAdminDevices()
    if (!list.includes(device)) {
      list.push(device)
      localStorage.setItem(ADMIN_DEVICES_KEY, JSON.stringify(list))
      cache.clear()
    }
  } catch {
    /* ignore */
  }
}

export const isAdminDevice = () => {
  if (typeof window === 'undefined') return false
  try {
    const saved = JSON.parse(localStorage.getItem('shoeshop_user') || 'null')
    if (saved && (saved.role === 'admin' || saved.role === 'staff')) {
      markAdminDevice()
      return true
    }
  } catch {
    /* ignore */
  }
  let device = ''
  try {
    device = String(deviceCache || localStorage.getItem(DEVICE_KEY) || '')
  } catch {
    device = ''
  }
  return Boolean(device && readAdminDevices().includes(device))
}

// AuthContext marks admin devices on login, but on a fresh browser tab the
// async Supabase session restore can finish after the first route effect. A
// direct session check closes that race so an admin's first page view is not
// written either.
const confirmNotAdmin = async () => {
  if (isAdminDevice()) return false
  if (!canUseCloud()) return true
  try {
    const supabase = await getSupabase().catch(() => null)
    if (!supabase) return true
    const { data } = await supabase.auth.getSession()
    if (data?.session?.user?.app_metadata?.role === 'admin') {
      markAdminDevice()
      return false
    }
  } catch {
    /* ignore — an ordinary visitor is tracked normally */
  }
  return !isAdminDevice()
}

/* ------------------------------------------------------- source + location */

const SOURCE_CACHE_KEY = 'gb_traffic_source'
const GEO_KEY = 'gb_geo'
const GEO_TTL = 6 * 60 * 60 * 1000

const HOST_SOURCES = [
  ['facebook', ['facebook.com', 'fb.com', 'fb.me', 'facebook.net']],
  ['instagram', ['instagram.com', 'instagr.am']],
  ['whatsapp', ['whatsapp.com', 'wa.me', 'whatsapp.net']],
  ['messenger', ['messenger.com']],
  ['x', ['x.com', 'twitter.com', 't.co']],
  ['google', ['google.com', 'google.com.bd', 'google.co', 'g.co']],
  ['youtube', ['youtube.com', 'youtu.be']],
  ['tiktok', ['tiktok.com']],
  ['linkedin', ['linkedin.com', 'lnkd.in']],
  ['telegram', ['telegram.org', 't.me', 'telegram.me']],
  ['bing', ['bing.com']],
  ['yahoo', ['yahoo.com']],
  ['pinterest', ['pinterest.com']],
  ['snapchat', ['snapchat.com']],
  ['reddit', ['reddit.com']],
]

const hostMatches = (host, domain) => host === domain || host.endsWith(`.${domain}`)

const sourceFromHost = (host) => {
  const clean = String(host || '').toLowerCase()
  for (const [source, domains] of HOST_SOURCES) {
    if (domains.some((domain) => hostMatches(clean, domain))) return source
  }
  return ''
}

// A UTM tag is the most explicit signal, so it wins over the referrer.
const normalizeSource = (value) => {
  const raw = String(value || '').trim().toLowerCase()
  if (!raw) return ''
  if (raw.includes('facebook') || raw === 'fb' || raw === 'meta') return 'facebook'
  if (raw.includes('instagram') || raw === 'ig') return 'instagram'
  if (raw.includes('whatsapp') || raw === 'wa') return 'whatsapp'
  if (raw.includes('messenger')) return 'messenger'
  if (raw === 'x' || raw.includes('twitter')) return 'x'
  if (raw.includes('google')) return 'google'
  if (raw.includes('youtube')) return 'youtube'
  if (raw.includes('tiktok')) return 'tiktok'
  if (raw.includes('linkedin')) return 'linkedin'
  if (raw.includes('telegram')) return 'telegram'
  if (raw.includes('bing')) return 'bing'
  if (raw.includes('yahoo')) return 'yahoo'
  if (raw.includes('pinterest')) return 'pinterest'
  if (raw.includes('snapchat')) return 'snapchat'
  if (raw.includes('reddit')) return 'reddit'
  return 'other'
}

// Links opened inside a social app often carry no referrer at all; the in-app
// browser's user agent still tells us where the visitor came from.
const sourceFromUserAgent = () => {
  if (typeof navigator === 'undefined') return ''
  const ua = String(navigator.userAgent || '')
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return 'facebook'
  if (/Instagram/i.test(ua)) return 'instagram'
  if (/WhatsApp/i.test(ua)) return 'whatsapp'
  if (/Twitter/i.test(ua)) return 'x'
  if (/Line\//i.test(ua)) return 'other'
  return ''
}

const detectSource = () => {
  try {
    const cached = sessionStorage.getItem(SOURCE_CACHE_KEY)
    if (cached) return cached
  } catch {
    /* sessionStorage can be blocked; fall through */
  }

  let source = ''
  try {
    const params = new URLSearchParams(window.location.search)
    source = normalizeSource(params.get('utm_source') || params.get('source') || '')
  } catch {
    source = ''
  }

  if (!source) {
    const referrer = String(document.referrer || '')
    if (referrer) {
      try {
        const host = new URL(referrer).hostname.toLowerCase()
        if (host && host !== String(window.location.hostname || '').toLowerCase()) {
          source = sourceFromHost(host) || 'other'
        }
      } catch {
        source = 'other'
      }
    }
  }

  if (!source) source = sourceFromUserAgent()
  if (!source) source = 'direct'

  try {
    sessionStorage.setItem(SOURCE_CACHE_KEY, source)
  } catch {
    /* ignore */
  }
  return source
}

const cleanGeo = (value, max = 60) =>
  String(value || '')
    .replace(/[\u0000-\u001f:]/g, '')
    .trim()
    .slice(0, max)

/* ------------------------------------------------------- bot / datacenter filter */

// Crawlers, link previews and command-line clients should never count as
// customers. The list is explicit on purpose: a generic /bot/ pattern would
// match real phone brands (for example CUBOT) in the user agent.
const BOT_UA_RE =
  /(googlebot|google-inspectiontool|bingbot|bingpreview|yandexbot|baiduspider|duckduckbot|slurp|facebookexternalhit|facebot|meta-externalagent|twitterbot|linkedinbot|telegrambot|discordbot|slackbot|applebot|pinterestbot|embedly|quora link preview|outbrain|vkshare|w3c_validator|redditbot|skypeuripreview|curl\/|wget\/|python-requests|python-urllib|node-fetch|axios\/|go-http-client|headlesschrome|phantomjs|lighthouse|pagespeed|pingdom|uptimerobot|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|perplexitybot|amazonbot)/i

export const isBotUserAgent = () => {
  if (typeof navigator === 'undefined') return false
  if (navigator.webdriver) return true
  return BOT_UA_RE.test(String(navigator.userAgent || ''))
}

// Cloud regions and CDN/crawler exit locations that produce fake "visitors"
// from a Bangladesh-focused shop (Meta/Facebook previews from San Jose and
// Boardman, Google/AWS bots from Santa Clara, Ashburn, etc.). Matching is
// country + city so a real visitor in the same-named city elsewhere is kept.
const DATACENTER_PLACES = new Set([
  'US|san jose',
  'US|santa clara',
  'US|boardman',
  'US|ashburn',
  'US|council bluffs',
  'US|the dalles',
  'US|prineville',
  'US|moses lake',
  'US|quincy',
  'US|boydton',
  'US|new albany',
  'US|gallatin',
  'US|altoona',
  'US|forest city',
  'US|los lunas',
  'US|papillion',
  'US|henrico',
  'US|sterling',
  'US|manassas',
  'US|chantilly',
  'US|herndon',
  'US|dublin',
  'US|heath',
  'US|moncks corner',
  'US|lenoir',
  'US|pryor',
])

const normalizePlace = (value) => {
  try {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  } catch {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
  }
}

export const isDatacenterLocation = (country, city) => {
  const code = String(country || '').trim().toUpperCase()
  const place = normalizePlace(city)
  if (!code || !place) return false
  return DATACENTER_PLACES.has(`${code}|${place}`)
}

const readGeoCache = () => {
  try {
    const raw = localStorage.getItem(GEO_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || !parsed.at || Date.now() - Number(parsed.at) > GEO_TTL) return null
    return {
      country: cleanGeo(parsed.country, 2).toUpperCase(),
      city: cleanGeo(parsed.city),
    }
  } catch {
    return null
  }
}

let geoPromise = null
let geoUnavailable = false

/**
 * Coarse visitor location (country + city) from the CDN's own geo headers.
 * Returns an empty object when the endpoint is unavailable (local dev), so
 * events are still saved and simply show as unknown location.
 */
export const resolveGeo = () => {
  const cached = readGeoCache()
  if (cached) return Promise.resolve(cached)
  if (geoUnavailable) return Promise.resolve({ country: '', city: '' })
  if (geoPromise) return geoPromise
  geoPromise = (async () => {
    try {
      const response = await fetch('/api/geo', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      if (!response.ok) throw new Error('geo unavailable')
      const data = await response.json()
      const geo = {
        country: cleanGeo(data?.country, 2).toUpperCase(),
        city: cleanGeo(data?.city),
      }
      if (!geo.country) {
        // Headers missing (self-hosting/local): do not retry on every page view.
        geoUnavailable = true
        return geo
      }
      try {
        localStorage.setItem(GEO_KEY, JSON.stringify({ ...geo, at: Date.now() }))
      } catch {
        /* ignore */
      }
      return geo
    } catch {
      geoUnavailable = true
      return { country: '', city: '' }
    } finally {
      geoPromise = null
    }
  })()
  return geoPromise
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
  typeof window !== 'undefined' && isSupabaseConfigured

const shouldTrackCloud = () => {
  if (!canUseCloud()) return false
  if (isLocalHost()) return false
  if (String(window.location.pathname || '').startsWith('/admin')) return false
  if (isAdminDevice()) return false
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return false
  if (isBotUserAgent()) return false
  return true
}

const shouldTrackLocal = () => {
  if (typeof window === 'undefined') return false
  if (String(window.location.pathname || '').startsWith('/admin')) return false
  if (isAdminDevice()) return false
  if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return false
  if (isBotUserAgent()) return false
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
    const supabase = await getSupabase().catch(() => null)
    if (!supabase) return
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
    data.days[key] = { siteViews: 0, siteVisitors: [], products: {}, sources: {}, locations: {} }
  }
  const day = data.days[key]
  if (!Array.isArray(day.siteVisitors)) day.siteVisitors = []
  if (!day.products || typeof day.products !== 'object') day.products = {}
  if (!day.sources || typeof day.sources !== 'object') day.sources = {}
  if (!day.locations || typeof day.locations !== 'object') day.locations = {}
  return day
}

const recordLocalSiteView = (key, device, source, geo) => {
  if (!shouldTrackLocal()) return
  const data = readLocal()
  const day = localDay(data, key)
  day.siteViews += 1
  if (!day.siteVisitors.includes(device)) day.siteVisitors.push(device)

  const sourceKey = source || 'unknown'
  const sourceEntry = day.sources[sourceKey] || { views: 0, visitors: [] }
  sourceEntry.views += 1
  if (!Array.isArray(sourceEntry.visitors)) sourceEntry.visitors = []
  if (!sourceEntry.visitors.includes(device)) sourceEntry.visitors.push(device)
  day.sources[sourceKey] = sourceEntry

  if (geo?.country) {
    const locationKey = `${geo.country}|${geo.city || ''}`
    const location = day.locations[locationKey] || {
      country: geo.country,
      city: geo.city || '',
      views: 0,
      visitors: [],
    }
    location.views += 1
    if (!Array.isArray(location.visitors)) location.visitors = []
    if (!location.visitors.includes(device)) location.visitors.push(device)
    day.locations[locationKey] = location
  }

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
  if (isAdminDevice()) return
  if (isBotUserAgent()) return

  confirmNotAdmin().then((allowed) => {
    if (!allowed) return

    const key = dayKey()
    const device = getDeviceId()
    const source = detectSource()
    const cachedGeo = readGeoCache() || { country: '', city: '' }
    recordLocalSiteView(key, device, source, cachedGeo)

    if (!shouldTrackCloud()) return
    const now = new Date()
    const random = `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
    const sendPageView = (geo) => {
      insertViewRow({
        id: nextRowId(),
        product_id: SITE_KEY,
        user_id: `sv:${device}:${random}:${source}:${geo.country || ''}:${encodeURIComponent(
          geo.city || ''
        )}`,
        user_name: TRAFFIC_MARKER,
        rating: 5,
        comment: '',
        created_at: now.toISOString(),
      })
    }
    if (cachedGeo.country) {
      sendPageView(cachedGeo)
    } else {
      // The first visit of a session waits for the CDN geo lookup (usually a few
      // milliseconds) so the event is not saved without a location.
      resolveGeo().then(sendPageView)
    }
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
  })
}

export const trackProductView = (product) => {
  if (typeof window === 'undefined' || product == null || product.id == null) return
  if (isAdminDevice()) return
  if (isBotUserAgent()) return

  confirmNotAdmin().then((allowed) => {
    if (!allowed) return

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
  })
}

/* --------------------------------------------------------------- reporting */

const rangeBounds = (range, from, to) => {
  const resolved = resolveDateRange({ preset: range, from, to })
  if (!resolved.from && !resolved.to) return { from: '', to: '', start: null, end: null }
  const [fy, fm, fd] = resolved.from.split('-').map(Number)
  const [ty, tm, td] = resolved.to.split('-').map(Number)
  return {
    from: resolved.from,
    to: resolved.to,
    start: new Date(fy, fm - 1, fd, 0, 0, 0, 0),
    end: new Date(ty, tm - 1, td, 23, 59, 59, 999),
  }
}

const dayKeysBetween = (from, to) => {
  if (!from || !to) return []
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  const cursor = new Date(fy, fm - 1, fd)
  const last = new Date(ty, tm - 1, td)
  const keys = []
  while (cursor <= last && keys.length < 366) {
    keys.push(dayKey(cursor))
    cursor.setDate(cursor.getDate() + 1)
  }
  return keys
}

const fillDaily = (dailyMap, range, bounds) => {
  let keys = []
  if (range === 'all' || !bounds?.from || !bounds?.to) {
    const end = new Date()
    end.setHours(0, 0, 0, 0)
    for (let offset = 13; offset >= 0; offset -= 1) {
      const date = new Date(end)
      date.setDate(end.getDate() - offset)
      keys.push(dayKey(date))
    }
  } else {
    keys = dayKeysBetween(bounds.from, bounds.to)
    if (keys.length > 60) keys = keys.slice(-60)
    if (keys.length === 0) keys = [dayKey(new Date())]
  }
  return keys.map((key) => {
    const entry = dailyMap.get(key)
    return {
      date: key,
      views: entry?.views || 0,
      visitors: entry?.visitorSet ? entry.visitorSet.size : entry?.visitors || 0,
    }
  })
}

const emptyProduct = (id) => ({ id: String(id), views: 0, visitorSet: new Set() })

const buildResult = ({ dailyMap, productsMap, sourcesMap, locationsMap, siteViews, siteVisitors, range, bounds, source, capped, error }) => {
  const topProducts = [...productsMap.values()]
    .map((entry) => ({
      id: entry.id,
      views: entry.views,
      visitors: entry.visitorSet.size,
    }))
    .filter((entry) => entry.views > 0 || entry.visitors > 0)
    .sort((a, b) => b.views - a.views || b.visitors - a.visitors)

  const sources = [...(sourcesMap || new Map()).entries()]
    .map(([key, entry]) => ({
      key,
      views: entry.views,
      visitors: entry.visitorSet ? entry.visitorSet.size : 0,
    }))
    .sort((a, b) => b.views - a.views || b.visitors - a.visitors)

  const locations = [...(locationsMap || new Map()).entries()]
    .map(([key, entry]) => ({
      key,
      country: entry.country,
      city: entry.city,
      views: entry.views,
      visitors: entry.visitorSet ? entry.visitorSet.size : 0,
    }))
    .sort((a, b) => b.views - a.views || b.visitors - a.visitors)

  const productViews = topProducts.reduce((sum, entry) => sum + entry.views, 0)
  const productVisitors = topProducts.reduce((sum, entry) => sum + entry.visitors, 0)
  const daily = fillDaily(dailyMap, range, bounds)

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
    sources,
    locations,
    daily,
    totalEvents: siteViews + productViews,
  }
}

const fetchViewRows = async (start, end) => {
  const supabase = await getSupabase().catch(() => null)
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

const aggregateCloud = (rows, range, capped, error, bounds) => {
  isAdminDevice()
  const ignoredDevices = new Set(readAdminDevices())
  // Devices seen behind a known datacenter/crawler location (including old
  // rows recorded before this filter existed) are excluded from every metric,
  // not only the Locations table, so visit counts stay consistent.
  const datacenterDevices = new Set()
  rows.forEach((row) => {
    const parts = String(row.user_id || '').split(':')
    if (parts[0] !== 'sv') return
    const device = String(parts[1] || '')
    if (!device) return
    const country = String(parts[4] || '').toUpperCase()
    let city = ''
    try {
      city = decodeURIComponent(parts[5] || '')
    } catch {
      city = ''
    }
    if (isDatacenterLocation(country, city)) datacenterDevices.add(device)
  })

  const dailyMap = new Map()
  const productsMap = new Map()
  const sourcesMap = new Map()
  const locationsMap = new Map()
  const siteVisitorSet = new Set()
  let siteViews = 0

  rows.forEach((row) => {
    const userId = String(row.user_id || '')
    const parts = userId.split(':')
    const [kind, first, second] = parts
    if (!kind) return
    const rowDevice =
      kind === 'sv' || kind === 'pv'
        ? String(first || '')
        : kind === 'su' || kind === 'pu'
          ? String(second || '')
          : ''
    if (rowDevice && (ignoredDevices.has(rowDevice) || datacenterDevices.has(rowDevice))) return
    const key = dayKey(row.created_at)
    if (!key) return

    if (kind === 'sv') {
      const device = String(first || '')
      const sourceKey = parts[3] || 'unknown'
      const country = String(parts[4] || '').toUpperCase()
      let city = ''
      try {
        city = decodeURIComponent(parts[5] || '')
      } catch {
        city = ''
      }
      if (isDatacenterLocation(country, city)) return

      let day = dailyMap.get(key)
      if (!day) {
        day = { views: 0, visitorSet: new Set() }
        dailyMap.set(key, day)
      }
      siteViews += 1
      day.views += 1

      const sourceEntry = sourcesMap.get(sourceKey) || { views: 0, visitorSet: new Set() }
      sourceEntry.views += 1
      if (device) sourceEntry.visitorSet.add(device)
      sourcesMap.set(sourceKey, sourceEntry)

      if (country) {
        const locationKey = `${country}|${city}`
        const location = locationsMap.get(locationKey) || {
          country,
          city,
          views: 0,
          visitorSet: new Set(),
        }
        location.views += 1
        if (device) location.visitorSet.add(device)
        locationsMap.set(locationKey, location)
      }
      return
    }

    let day = dailyMap.get(key)
    if (!day) {
      day = { views: 0, visitorSet: new Set() }
      dailyMap.set(key, day)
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
    sourcesMap,
    locationsMap,
    siteViews,
    siteVisitors: siteVisitorSet.size,
    range,
    bounds,
    source: 'cloud',
    capped,
    error,
  })
}

const aggregateLocal = (range, error, bounds) => {
  const data = readLocal()
  const startKey = bounds?.from || ''
  const endKey = bounds?.to || ''
  const dailyMap = new Map()
  const productsMap = new Map()
  const sourcesMap = new Map()
  const locationsMap = new Map()
  const siteVisitorSet = new Set()
  let siteViews = 0

  Object.keys(data.days)
    .sort()
    .forEach((key) => {
      if (startKey && key < startKey) return
      if (endKey && key > endKey) return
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

      Object.entries(day.sources || {}).forEach(([sourceKey, entry]) => {
        if (!entry) return
        const target = sourcesMap.get(sourceKey) || { views: 0, visitorSet: new Set() }
        target.views += Number(entry.views) || 0
        ;(Array.isArray(entry.visitors) ? entry.visitors : []).forEach((device) =>
          target.visitorSet.add(device)
        )
        sourcesMap.set(sourceKey, target)
      })

      Object.entries(day.locations || {}).forEach(([locationKey, entry]) => {
        if (!entry || !entry.country) return
        if (isDatacenterLocation(entry.country, entry.city)) return
        const target = locationsMap.get(locationKey) || {
          country: entry.country,
          city: entry.city || '',
          views: 0,
          visitorSet: new Set(),
        }
        target.views += Number(entry.views) || 0
        ;(Array.isArray(entry.visitors) ? entry.visitors : []).forEach((device) =>
          target.visitorSet.add(device)
        )
        locationsMap.set(locationKey, target)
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
    sourcesMap,
    locationsMap,
    siteViews,
    siteVisitors: siteVisitorSet.size,
    range,
    bounds,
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
export const fetchTrafficAnalytics = async ({
  range = 'today',
  from = '',
  to = '',
  force = false,
} = {}) => {
  const useLocalOnly = isLocalHost() || !canUseCloud()
  const bounds = rangeBounds(range, from, to)
  const key = `${useLocalOnly ? 'local' : 'cloud'}:${range}:${bounds.from}:${bounds.to}`
  const cached = cache.get(key)
  if (!force && cached && Date.now() - cached.at < CACHE_MS) return cached.value

  if (useLocalOnly) {
    const value = aggregateLocal(range, null, bounds)
    cache.set(key, { at: Date.now(), value })
    return value
  }

  const { rows, capped, error } = await fetchViewRows(bounds.start, bounds.end)
  if (error) {
    const value = aggregateLocal(range, error, bounds)
    cache.set(key, { at: Date.now(), value })
    return value
  }

  const value = aggregateCloud(rows, range, capped, null, bounds)
  cache.set(key, { at: Date.now(), value })
  return value
}

/** Refresh the screen immediately after a visitor event on this device. */
export const clearTrafficCache = () => cache.clear()
