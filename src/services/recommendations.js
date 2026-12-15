// On-device recommendations for the "Just For You" row.
//
// There is no recommendation server and no third-party profile. Interest is
// learned from what this visitor does in the browser: product pages they open,
// searches they run and products they add to the cart. Everything stays in
// localStorage (`gb_interest`) and the older anonymous view counter
// (`gb_traffic_local`) is reused so a visitor who browsed before this update
// still gets sensible picks. Nothing personal is sent anywhere.
//
// Scoring is a small content-based model:
//   category / subcategory / brand affinity from recent activity
//   keyword overlap with recent search terms
//   price-band similarity to the products they viewed
//   real storefront popularity (sold count, rating, featured/top flags)
// Products already viewed are down-weighted so the row keeps discovering new
// items, and the final list is category-diversified.

const KEY = 'gb_interest'
const TRAFFIC_KEY = 'gb_traffic_local'
const DAY = 24 * 60 * 60 * 1000
const MAX_AGE_DAYS = 120
const MAX_VIEWS = 80
const MAX_SEARCHES = 40

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'this', 'that', 'you', 'your', 'our',
  'new', 'best', 'buy', 'price', 'product', 'products', 'shop', 'online',
  'inch', 'inches', 'liter', 'litre', 'watt', 'pcs', 'set', 'pack', 'size',
  'এবং', 'জন্য', 'সহ', 'এর', 'একটি', 'নতুন', 'দাম', 'পণ্য', 'কিনুন',
])

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const tokenize = (value) =>
  String(value ?? '')
    .toLowerCase()
    .split(/[^a-z0-9\u0980-\u09ff]+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token))

const brandKey = (value) => String(value ?? '').trim().toLowerCase()

const recencyWeight = (timestamp) => {
  const time = new Date(timestamp).getTime()
  if (!Number.isFinite(time)) return 1
  const days = (Date.now() - time) / DAY
  if (days <= 1) return 4
  if (days <= 7) return 3
  if (days <= 30) return 2
  if (days <= MAX_AGE_DAYS) return 1
  return 0.4
}

const emptyData = () => ({ views: {}, carts: {}, browses: {}, searches: [] })

const readData = () => {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (!parsed || typeof parsed !== 'object') return emptyData()
    return {
      views: parsed.views && typeof parsed.views === 'object' ? parsed.views : {},
      carts: parsed.carts && typeof parsed.carts === 'object' ? parsed.carts : {},
      browses: parsed.browses && typeof parsed.browses === 'object' ? parsed.browses : {},
      searches: Array.isArray(parsed.searches) ? parsed.searches : [],
    }
  } catch {
    return emptyData()
  }
}

const prune = (data) => {
  const cutoff = Date.now() - MAX_AGE_DAYS * DAY
  const keepRecent = (entry) => {
    const time = new Date(entry?.last || 0).getTime()
    return Number.isFinite(time) && time >= cutoff
  }
  const trim = (bucket) => {
    const entries = Object.entries(bucket || {})
      .filter(([, entry]) => keepRecent(entry))
      .sort((a, b) => new Date(b[1].last).getTime() - new Date(a[1].last).getTime())
      .slice(0, MAX_VIEWS)
    return Object.fromEntries(entries)
  }
  data.views = trim(data.views)
  data.carts = trim(data.carts)
  data.browses = trim(data.browses)
  data.searches = data.searches
    .filter((entry) => keepRecent(entry) && entry?.term)
    .sort((a, b) => new Date(b.last).getTime() - new Date(a.last).getTime())
    .slice(0, MAX_SEARCHES)
  return data
}

const writeData = (data) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prune(data)))
  } catch {
    /* recommendations are optional; a full localStorage must not break a page */
  }
}

const onStorefront = () => {
  if (typeof window === 'undefined') return false
  return !String(window.location.pathname || '').startsWith('/admin')
}

/** Remember that this visitor opened or added a product. */
export const recordProductInterest = (product, kind = 'view') => {
  if (!onStorefront() || !product || product.id == null) return
  const bucketName = kind === 'cart' ? 'carts' : 'views'
  const data = readData()
  const bucket = data[bucketName]
  const id = String(product.id)
  const now = new Date().toISOString()
  const previous = bucket[id] || {}

  bucket[id] = {
    id,
    name: product.name || previous.name || '',
    name_bn: product.name_bn || previous.name_bn || '',
    category: product.category || previous.category || '',
    subcategory: product.subcategory || previous.subcategory || '',
    brand: product.brand || previous.brand || '',
    price: Number(product.price) || Number(previous.price) || 0,
    count: clamp((Number(previous.count) || 0) + 1, 1, 25),
    first: previous.first || now,
    last: now,
  }
  writeData(data)
}

/** Remember a storefront search term; repeated searches weigh more. */
export const recordSearchInterest = (term) => {
  if (!onStorefront()) return
  const value = String(term || '').trim()
  if (value.length < 2) return
  const data = readData()
  const key = value.toLowerCase()
  const now = new Date().toISOString()
  const existing = data.searches.find((entry) => String(entry.term).toLowerCase() === key)
  if (existing) {
    existing.count = clamp((Number(existing.count) || 1) + 1, 1, 25)
    existing.last = now
  } else {
    data.searches.unshift({ term: value, count: 1, last: now })
  }
  writeData(data)
}

/** Remember a category the visitor browses; repeated visits weigh more. */
export const recordCategoryInterest = (category, subcategory = '') => {
  if (!onStorefront()) return
  const categoryValue = String(category || '').trim()
  if (!categoryValue) return
  const subValue = String(subcategory || '').trim()
  const key = subValue ? `${categoryValue}/${subValue}` : categoryValue
  const data = readData()
  const previous = data.browses[key] || {}
  const now = new Date().toISOString()
  data.browses[key] = {
    key,
    category: categoryValue,
    subcategory: subValue,
    count: clamp((Number(previous.count) || 0) + 1, 1, 25),
    first: previous.first || now,
    last: now,
  }
  writeData(data)
}

const readTrafficViews = () => {
  const out = new Map()
  try {
    const raw = localStorage.getItem(TRAFFIC_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    Object.entries(parsed?.days || {}).forEach(([day, entry]) => {
      Object.entries(entry?.products || {}).forEach(([id, view]) => {
        const previous = out.get(id) || { count: 0, last: '' }
        previous.count += Number(view?.views) || 1
        if (String(day) > previous.last) previous.last = day
        out.set(id, previous)
      })
    })
  } catch {
    /* no local history yet */
  }
  return out
}

const buildProfile = (products) => {
  const data = readData()
  const traffic = readTrafficViews()
  const byId = new Map(products.map((product) => [String(product.id), product]))

  const categories = new Map()
  const subcategories = new Map()
  const brands = new Map()
  const prices = []
  const seen = new Map()

  const add = (map, key, weight) => {
    if (!key) return
    map.set(key, (map.get(key) || 0) + weight)
  }

  const apply = (entry, multiplier) => {
    if (!entry) return
    const weight = clamp(Number(entry.count) || 1, 1, 4) * recencyWeight(entry.last) * multiplier
    if (weight <= 0) return
    add(categories, entry.category, weight)
    add(subcategories, entry.subcategory, weight)
    add(brands, brandKey(entry.brand), weight)
    const price = Number(entry.price) || 0
    if (price > 0) prices.push({ value: price, weight })
    const id = String(entry.id)
    seen.set(id, (seen.get(id) || 0) + weight)
  }

  Object.values(data.views).forEach((entry) => {
    // A product page opened a few times is a stronger signal than one glance.
    const repeat = clamp(Math.log2((Number(entry.count) || 1) + 1), 1, 3)
    apply(entry, repeat)
  })
  Object.values(data.carts).forEach((entry) => {
    const repeat = Math.min(3, Number(entry.count) || 1)
    apply(entry, 2.4 * repeat)
  })

  // Browsing a whole category is a genuine interest, but weaker than opening
  // an actual product, so it is weighted below a product view.
  Object.values(data.browses || {}).forEach((entry) => {
    const weight = clamp(Number(entry.count) || 1, 1, 4) * recencyWeight(entry.last) * 0.8
    if (weight <= 0) return
    add(categories, entry.category, weight)
    add(subcategories, entry.subcategory, weight * 0.6)
  })

  // Reuse the first-party view counter for history from before this feature.
  traffic.forEach((entry, id) => {
    if (data.views[id]) return
    const product = byId.get(id)
    if (!product) return
    apply(
      {
        id,
        name: product.name,
        name_bn: product.name_bn,
        category: product.category,
        subcategory: product.subcategory,
        brand: product.brand,
        price: product.price,
        count: clamp(entry.count, 1, 4),
        last: entry.last,
      },
      1
    )
  })

  const searchTerms = new Map()
  const searchPhrases = []
  data.searches.forEach((entry) => {
    const weight = clamp(Number(entry.count) || 1, 1, 4) * recencyWeight(entry.last)
    if (weight <= 0) return
    tokenize(entry.term).forEach((token) => {
      searchTerms.set(token, Math.max(searchTerms.get(token) || 0, weight))
    })
    const phrase = String(entry.term).trim().toLowerCase()
    if (phrase.length >= 3) searchPhrases.push({ phrase, weight })
  })

  const normalize = (map) => {
    const max = Math.max(0, ...map.values())
    if (max <= 0) return new Map()
    return new Map([...map].map(([key, value]) => [key, value / max]))
  }

  return {
    categories: normalize(categories),
    subcategories: normalize(subcategories),
    brands: normalize(brands),
    searched: searchTerms,
    phrases: searchPhrases,
    seen,
    medianPrice: weightedMedian(prices),
    hasSignals:
      categories.size > 0 || brands.size > 0 || searchTerms.size > 0 || searchPhrases.length > 0,
  }
}

const weightedMedian = (pairs) => {
  if (!pairs.length) return 0
  const sorted = [...pairs].sort((a, b) => a.value - b.value)
  const total = sorted.reduce((sum, item) => sum + item.weight, 0)
  if (total <= 0) return sorted[Math.floor(sorted.length / 2)].value
  let running = 0
  for (const item of sorted) {
    running += item.weight
    if (running >= total / 2) return item.value
  }
  return sorted[sorted.length - 1].value
}

const popularity = (product) => {
  const sold = Math.max(0, Number(product.sold) || 0)
  const rating = clamp(Number(product.rating) || 0, 0, 5)
  return (
    Math.log1p(sold) * 1.1 +
    rating * 0.55 +
    (product.featured ? 0.9 : 0) +
    (product.top || product.topSelling ? 0.5 : 0)
  )
}

const describe = (product) =>
  `${product.name || ''} ${product.name_bn || ''} ${product.brand || ''} ${product.category || ''} ${product.subcategory || ''}`
    .toLowerCase()

const priceFit = (price, median) => {
  const value = Number(price) || 0
  if (!median || value <= 0) return 0
  return 2 / (1 + Math.abs(Math.log((value + 50) / (median + 50))))
}

const hash = (value) => {
  let result = 0
  const text = String(value)
  for (let index = 0; index < text.length; index += 1) {
    result = (result * 31 + text.charCodeAt(index)) % 100000
  }
  return result / 100000
}

/**
 * Rank the catalog for this visitor.
 * @returns {{ items: object[], personalized: boolean }}
 */
export const getRecommendations = (products, limit = 10) => {
  const catalog = Array.isArray(products) ? products.filter(Boolean) : []
  const target = Math.max(1, Math.min(limit, catalog.length || limit))
  if (!catalog.length) return { items: [], personalized: false }

  const profile = buildProfile(catalog)
  const cartIds = new Set(Object.keys(readData().carts))

  const ranked = catalog
    .map((product) => {
      const id = String(product.id ?? '')
      const tokens = tokenize(describe(product))
      const tokenSet = new Set(tokens)
      const text = describe(product)

      let searchScore = 0
      tokenSet.forEach((token) => {
        if (profile.searched.has(token)) searchScore += profile.searched.get(token)
      })
      profile.phrases.forEach(({ phrase, weight }) => {
        if (phrase.length >= 3 && text.includes(phrase)) searchScore += weight * 2
      })

      const category = profile.categories.get(product.category || '') || 0
      const subcategory = profile.subcategories.get(product.subcategory || '') || 0
      const brand = profile.brands.get(brandKey(product.brand)) || 0
      const affinity = category * 5 + subcategory * 3 + brand * 3

      const seenWeight = profile.seen.get(id) || 0
      let score =
        affinity +
        searchScore * 4 +
        priceFit(product.price, profile.medianPrice) +
        popularity(product) +
        hash(id) * 0.01

      // Prefer discovering something new; a viewed product can come back when
      // it matches the visitor's taste strongly (e.g. an accessory).
      if (seenWeight > 0) score *= 0.22
      if (cartIds.has(id)) score -= 4
      if (Number(product.stock) === 0) score -= 2.5

      return { product, score, category: product.category || '' }
    })
    .sort((a, b) => b.score - a.score)

  // Keep the two rows varied: at most six products from one category and two
  // from one subcategory when a real profile exists, so a narrow interest still
  // produces a varied shelf instead of ten identical kettles.
  const perCategoryLimit = profile.hasSignals ? Math.max(3, Math.ceil(target * 0.6)) : 3
  const perSubcategoryLimit = 2
  const picked = []
  const pickedIds = new Set()
  const perCategory = new Map()
  const perSubcategory = new Map()
  for (const entry of ranked) {
    if (picked.length >= target) break
    const count = perCategory.get(entry.category) || 0
    if (count >= perCategoryLimit) continue
    const subKey = `${entry.category}/${entry.product.subcategory || ''}`
    const subCount = perSubcategory.get(subKey) || 0
    if (subCount >= perSubcategoryLimit) continue
    perCategory.set(entry.category, count + 1)
    perSubcategory.set(subKey, subCount + 1)
    picked.push(entry.product)
    pickedIds.add(String(entry.product.id ?? ''))
  }
  if (picked.length < target) {
    for (const entry of ranked) {
      if (picked.length >= target) break
      const id = String(entry.product.id ?? '')
      if (pickedIds.has(id)) continue
      picked.push(entry.product)
      pickedIds.add(id)
    }
  }

  return { items: picked, personalized: profile.hasSignals }
}
