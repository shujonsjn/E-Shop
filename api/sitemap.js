// Dynamic XML sitemap for search engines. Reads the public storefront rows
// from Supabase so newly added products, categories, brands and pages appear
// automatically without a redeploy. Falls back to the static pages whenever
// the database is not configured or unreachable.

import { getPublicRows } from './_lib/public-store.js'

const ORIGIN = 'https://kinile.com'

// Default content pages bundled with the site. Admin can delete one (stored
// as { hidden: true }) or add custom slugs; both are handled below.
const DEFAULT_PAGE_SLUGS = [
  'about-us',
  'contact-us',
  'company-information',
  'our-story',
  'terms-and-conditions',
  'privacy-policy',
  'careers',
  'support-center',
  'how-to-order',
  'payment',
  'shipping',
  'faq',
  'happy-return',
  'refund-policy',
  'exchange',
  'cancellation',
  'pre-order',
  'extra-discount',
]

const xmlEscape = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const isoDate = (value) => {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
}

const slugify = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09FF]+/g, '-')
    .replace(/^-+|-+$/g, '')

const parseValue = (value) => {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

const absoluteUrl = (value) => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  if (raw.startsWith('//')) return `https:${raw}`
  if (/^(data|blob|javascript):/i.test(raw)) return ''
  return `${ORIGIN}/${raw.replace(/^\/+/, '')}`
}

const collectProductImages = (product) => {
  const candidates = [product.image, ...(Array.isArray(product.gallery) ? product.gallery : [])]
  const title = String(product.name || product.name_bn || '').trim().slice(0, 200)
  const out = []
  const seen = new Set()
  for (const candidate of candidates) {
    const loc = absoluteUrl(candidate)
    if (!loc || seen.has(loc)) continue
    seen.add(loc)
    out.push({ loc, title })
    if (out.length >= 10) break
  }
  return out
}

const buildSitemap = ({ products, categories, brands, pages }) => {
  const entries = new Map()
  const add = (
    path,
    { lastmod = '', changefreq = 'weekly', priority = '0.5', images = [] } = {}
  ) => {
    if (!path) return
    const loc = `${ORIGIN}${path.startsWith('/') ? path : `/${path}`}`
    if (entries.has(loc)) return
    const cleanImages = []
    const seen = new Set()
    for (const image of Array.isArray(images) ? images : []) {
      const raw = typeof image === 'string' ? { loc: image } : image || {}
      const imageLoc = absoluteUrl(raw.loc)
      if (!imageLoc || seen.has(imageLoc)) continue
      seen.add(imageLoc)
      cleanImages.push({ loc: imageLoc, title: raw.title ? String(raw.title).slice(0, 200) : '' })
    }
    entries.set(loc, { loc, lastmod, changefreq, priority, images: cleanImages })
  }

  add('/', { changefreq: 'daily', priority: '1.0' })
  add('/shop', { changefreq: 'daily', priority: '0.9' })
  add('/offer-zone', { changefreq: 'daily', priority: '0.8' })
  add('/brands', { changefreq: 'weekly', priority: '0.6' })

  const productList = Array.isArray(products) ? products.filter(Boolean) : []
  const categoryList = Array.isArray(categories) ? categories.filter(Boolean) : []
  const brandList = Array.isArray(brands) ? brands.filter(Boolean) : []

  // Products
  for (const product of productList) {
    if (product.hidden) continue
    let path = ''
    if (product.slug) path = `/products/${encodeURIComponent(String(product.slug))}`
    else if (product.id != null) path = `/product/${encodeURIComponent(String(product.id))}`
    if (!path) continue
    add(path, {
      lastmod: isoDate(product.updatedAt || product.modifiedAt || product.createdAt),
      changefreq: 'weekly',
      priority: '0.7',
      images: collectProductImages(product),
    })
  }

  // Categories and subcategories
  const categoryPaths = new Set()
  const addCategory = (slug, children) => {
    const cleanSlug = String(slug || '').trim()
    if (!cleanSlug) return
    const path = `/collections/${encodeURIComponent(cleanSlug)}`
    categoryPaths.add(path)
    add(path, { changefreq: 'weekly', priority: '0.7' })
    const childList = Array.isArray(children) ? children : []
    for (const child of childList) {
      if (!child) continue
      const childSlug =
        typeof child === 'string' ? slugify(child) : String(child.slug || slugify(child.name) || '').trim()
      if (!childSlug || child.hidden) continue
      const childPath = `${path}/${encodeURIComponent(childSlug)}`
      categoryPaths.add(childPath)
      add(childPath, { changefreq: 'weekly', priority: '0.6' })
    }
  }
  for (const category of categoryList) {
    if (category.hidden) continue
    const savedChildren =
      (Array.isArray(category.children) && category.children.length > 0 && category.children) ||
      (Array.isArray(category.subcategoryList) && category.subcategoryList) ||
      (Array.isArray(category.subcategories) && category.subcategories) ||
      []
    addCategory(category.slug, savedChildren)
  }
  // Make sure categories that are actually used by products are listed even
  // when the saved category list is missing or incomplete.
  if (productList.length > 0) {
    for (const product of productList) {
      const cat = String(product.category || '').trim()
      if (!cat) continue
      const basePath = `/collections/${encodeURIComponent(cat)}`
      if (!categoryPaths.has(basePath)) {
        categoryPaths.add(basePath)
        add(basePath, { changefreq: 'weekly', priority: '0.6' })
      }
      const sub = String(product.subcategory || '').trim()
      if (sub) {
        const subPath = `${basePath}/${encodeURIComponent(sub)}`
        if (!categoryPaths.has(subPath)) {
          categoryPaths.add(subPath)
          add(subPath, { changefreq: 'weekly', priority: '0.5' })
        }
      }
    }
  }

  // Brands
  for (const brand of brandList) {
    if (brand.hidden || !brand.slug) continue
    add(`/brand/${encodeURIComponent(String(brand.slug))}`, {
      changefreq: 'weekly',
      priority: '0.6',
    })
  }

  // Content pages
  const savedPages = (() => {
    const raw = parseValue(pages)
    if (Array.isArray(raw)) {
      return raw.reduce((acc, page) => {
        if (page?.slug) acc[page.slug] = page
        return acc
      }, {})
    }
    return raw && typeof raw === 'object' ? raw : {}
  })()
  const hasSavedPages = pages && typeof pages === 'object'
  const pageSlugs = new Set()
  if (hasSavedPages) {
    for (const slug of Object.keys(savedPages)) {
      if (slug && !savedPages[slug]?.hidden) pageSlugs.add(slug)
    }
  }
  // Bundled pages remain reachable unless the admin stored a tombstone.
  for (const slug of DEFAULT_PAGE_SLUGS) {
    if (!savedPages[slug]?.hidden) pageSlugs.add(slug)
  }
  for (const slug of pageSlugs) {
    if (!slug) continue
    const lowerPriority = ['terms-and-conditions', 'privacy-policy', 'refund-policy'].includes(slug)
    add(`/page/${encodeURIComponent(slug)}`, {
      changefreq: 'monthly',
      priority: lowerPriority ? '0.3' : '0.5',
    })
  }

  const body = [...entries.values()]
    .map((entry) => {
      const images = entry.images.length
        ? entry.images
            .map(
              (image) =>
                `<image:image><image:loc>${xmlEscape(image.loc)}</image:loc>${
                  image.title ? `<image:title>${xmlEscape(image.title)}</image:title>` : ''
                }</image:image>`
            )
            .join('')
        : ''
      return `  <url><loc>${xmlEscape(entry.loc)}</loc>${
        entry.lastmod ? `<lastmod>${xmlEscape(entry.lastmod)}</lastmod>` : ''
      }<changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority>${images}</url>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${body}\n</urlset>\n`
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    res.end('Method not allowed')
    return
  }

  let rows = { products: null, categories: null, brands: null, pages: null }
  try {
    rows = await getPublicRows(['products', 'categories', 'brands', 'pages'])
  } catch {
    // Keep serving the static fallback sitemap if Supabase is unreachable.
  }

  let xml = ''
  try {
    xml = buildSitemap(rows)
  } catch {
    xml = buildSitemap({})
  }

  res.statusCode = 200
  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
  res.end(xml)
}
