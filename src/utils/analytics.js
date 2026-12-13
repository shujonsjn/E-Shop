// GA4 + Meta Pixel.
//
// Both IDs come from Vite env vars so the same build works locally and on
// Vercel:
//   VITE_GA4_ID=G-XXXXXXXXXX
//   VITE_META_PIXEL_ID=1234567890123456
//
// The IDs are public by design (they ship inside the page), so they are safe
// to keep in the frontend. Nothing is loaded and no event is sent until at
// least one ID exists, which keeps local/admin usage clean. Admin routes and
// development builds are never tracked.

import { GA4_MEASUREMENT_ID, META_PIXEL_ID } from '../config/analytics'

const GA_ID = String(import.meta.env.VITE_GA4_ID || GA4_MEASUREMENT_ID || '').trim()
const PIXEL_ID = String(import.meta.env.VITE_META_PIXEL_ID || META_PIXEL_ID || '').trim()
const CURRENCY = 'BDT'
const PURCHASE_PREFIX = 'gb_purchase_tracked:'

const canTrack = typeof window !== 'undefined' && !import.meta.env.DEV

export const analyticsReady = Boolean(canTrack && (GA_ID || PIXEL_ID))

let started = false

const toNumber = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

// Same signature as the official snippets so nothing else has to know which
// vendor is enabled.
function gtag() {
  if (!analyticsReady || !GA_ID) return
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push(arguments)
}

const fbq = (...args) => {
  if (!analyticsReady || !PIXEL_ID || typeof window.fbq !== 'function') return
  window.fbq(...args)
}

// The Google tag drops hits when two events are handed to it in the same
// moment (page_view + view_item on a product open is the common case), so GA4
// events wait in a small queue and leave about a second apart. Meta has its
// own reliable queue and is called directly.
const GA_GAP_MS = 900
let gaQueue = []
let gaTimer = null

const flushGaQueue = () => {
  gaTimer = null
  const next = gaQueue.shift()
  if (!next) return
  gtag('event', next.name, next.params)
  if (gaQueue.length) gaTimer = setTimeout(flushGaQueue, GA_GAP_MS)
}

const queueGa = (name, params) => {
  if (!analyticsReady || !GA_ID) return
  gaQueue.push({ name, params })
  if (!gaTimer) gaTimer = setTimeout(flushGaQueue, 0)
}


const loadGa4 = () => {
  if (window.gtag || !GA_ID) return
  window.dataLayer = window.dataLayer || []
  window.gtag = gtag
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`
  document.head.appendChild(script)
  window.gtag('js', new Date())
  // Page views are sent by trackPageView so SPA route changes are counted once.
  window.gtag('config', GA_ID, { send_page_view: false })
}

const loadMetaPixel = () => {
  if (window.fbq || !PIXEL_ID) return
  ;(function (f, b, e, v, n, t, s) {
    if (f.fbq) return
    n = f.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments)
    }
    if (!f._fbq) f._fbq = n
    n.push = n
    n.loaded = true
    n.version = '2.0'
    n.queue = []
    t = b.createElement(e)
    t.async = true
    t.src = v
    s = b.getElementsByTagName(e)[0]
    s.parentNode.insertBefore(t, s)
  })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
  window.fbq('init', PIXEL_ID)
}

export const initAnalytics = () => {
  if (started || !analyticsReady) return
  started = true
  loadGa4()
  loadMetaPixel()
}

const pagePath = () =>
  typeof window === 'undefined' ? '' : `${window.location.pathname}${window.location.search}`

const isAdminPage = (path) => String(path || '').startsWith('/admin')

export const trackPageView = (path, options = {}) => {
  if (!analyticsReady) return
  const page = path || pagePath()
  if (isAdminPage(page)) return
  // The Google tag (gtag.js) always sends a page_view when a GA4 config is
  // processed, even with send_page_view:false, so the first route is already
  // counted by the tag itself. Later SPA route changes have to be sent here.
  if (!options.skipGa) {
    queueGa('page_view', {
      page_title: document.title,
      page_location: window.location.href,
      page_path: page,
    })
  }
  fbq('track', 'PageView')
}

const gaItems = (items) =>
  (Array.isArray(items) ? items : []).map((item) => ({
    item_id: String(item.id ?? item.productId ?? ''),
    item_name: item.name || item.name_bn || '',
    item_category: item.category || '',
    price: toNumber(item.price),
    quantity: Math.max(1, Math.floor(toNumber(item.quantity) || 1)),
  }))

const metaIds = (items) =>
  (Array.isArray(items) ? items : []).map((item) => String(item.id ?? item.productId ?? ''))

const metaContents = (items) =>
  (Array.isArray(items) ? items : []).map((item) => ({
    id: String(item.id ?? item.productId ?? ''),
    quantity: Math.max(1, Math.floor(toNumber(item.quantity) || 1)),
    item_price: toNumber(item.price),
  }))

const cartValue = (items) =>
  (Array.isArray(items) ? items : []).reduce(
    (sum, item) => sum + toNumber(item.price) * Math.max(1, Math.floor(toNumber(item.quantity) || 1)),
    0
  )

export const trackViewItem = (product) => {
  if (!analyticsReady || !product) return
  const price = toNumber(product.price)
  queueGa('view_item', {
    currency: CURRENCY,
    value: price,
    items: gaItems([{ ...product, quantity: 1 }]),
  })
  fbq('track', 'ViewContent', {
    content_ids: metaIds([product]),
    content_name: product.name || '',
    content_type: 'product',
    value: price,
    currency: CURRENCY,
  })
}

export const trackAddToCart = (product, quantity = 1) => {
  if (!analyticsReady || !product) return
  const qty = Math.max(1, Math.floor(toNumber(quantity) || 1))
  const value = toNumber(product.price) * qty
  queueGa('add_to_cart', {
    currency: CURRENCY,
    value,
    items: gaItems([{ ...product, quantity: qty }]),
  })
  fbq('track', 'AddToCart', {
    content_ids: metaIds([product]),
    content_name: product.name || '',
    content_type: 'product',
    contents: metaContents([{ ...product, quantity: qty }]),
    value,
    currency: CURRENCY,
  })
}

export const trackBeginCheckout = (items, value) => {
  if (!analyticsReady) return
  const amount = toNumber(value) || cartValue(items)
  queueGa('begin_checkout', {
    currency: CURRENCY,
    value: amount,
    items: gaItems(items),
  })
  fbq('track', 'InitiateCheckout', {
    content_ids: metaIds(items),
    contents: metaContents(items),
    num_items: (Array.isArray(items) ? items : []).reduce(
      (count, item) => count + Math.max(1, Math.floor(toNumber(item.quantity) || 1)),
      0
    ),
    value: amount,
    currency: CURRENCY,
  })
}

// Called on the success screen. `order.id` doubles as the GA4 transaction_id
// and the Meta eventID, and a local flag stops a page refresh from sending the
// same sale twice.
export const trackPurchase = (order) => {
  if (!analyticsReady || !order || order.id == null) return
  const key = `${PURCHASE_PREFIX}${order.id}`
  try {
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, '1')
  } catch {
    /* storage may be blocked; tracking is still worth sending once */
  }

  const items = Array.isArray(order.items) ? order.items : []
  const value = toNumber(order.total) || cartValue(items)
  const transactionId = String(order.id)

  queueGa('purchase', {
    transaction_id: transactionId,
    currency: CURRENCY,
    value,
    shipping: toNumber(order.deliveryCharge),
    coupon: order.couponCode || undefined,
    items: gaItems(items),
  })
  fbq(
    'track',
    'Purchase',
    {
      content_ids: metaIds(items),
      contents: metaContents(items),
      content_type: 'product',
      num_items: items.reduce(
        (count, item) => count + Math.max(1, Math.floor(toNumber(item.quantity) || 1)),
        0
      ),
      value,
      currency: CURRENCY,
    },
    { eventID: transactionId }
  )
}

export const trackSearch = (term) => {
  const query = String(term || '').trim()
  if (!analyticsReady || !query) return
  queueGa('search', { search_term: query })
  fbq('track', 'Search', { search_string: query })
}
