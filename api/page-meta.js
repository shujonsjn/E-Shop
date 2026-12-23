// Server-side meta tags for product, category, brand and listing pages.
//
// The SPA updates <title>, description, canonical, Open Graph, Twitter and
// JSON-LD after it boots, but link previews (Facebook/WhatsApp) and crawlers
// that do not run JavaScript only see the HTML that is sent from the server.
// Vercel rewrites those routes here, this function reads the public store rows
// and injects the right tags into the built index.html before returning it.

import { getPublicRows } from './_lib/public-store.js'
import {
  absoluteUrl,
  normalizePath,
  pickText,
  productPath,
  stripHtml,
  titleFromSlug,
  truncateText,
} from '../shared/seo-core.js'

const ORIGIN = 'https://kinile.com'
const PUBLIC_ROBOTS =
  'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
const DEFAULT_SITE_NAME = 'Kinile.com'
const DEFAULT_DESCRIPTION =
  'Shop kitchen and home appliances, televisions, air conditioners, refrigerators, fans, rice cookers, lifestyle products and showpieces online in Bangladesh. Fast home delivery and cash on delivery available.'
const DEFAULT_IMAGE = `${ORIGIN}/images/hero/hero-1.jpg`

const SHELL_TTL_MS = 5 * 60 * 1000
const shellCache = new Map()

const asArray = (value) => (Array.isArray(value) ? value.filter(Boolean) : [])

const decodeParam = (value) => {
  const raw = String(value || '')
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

const cleanSlug = (value) => decodeParam(value).replace(/\/+$/, '')

const fetchWithTimeout = async (url, options, timeoutMs = 6000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const setTitle = (html, title) => {
  const tag = `<title>${escapeHtml(title)}</title>`
  if (/<title[^>]*>[\s\S]*?<\/title>/i.test(html)) {
    return html.replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => tag)
  }
  return html.replace(/<\/head>/i, () => `  ${tag}\n  </head>`)
}

const upsertMeta = (html, attr, key, content) => {
  if (!content) return html
  const re = new RegExp(`<meta\\s+${attr}=["']${escapeRegExp(key)}["'][^>]*>`, 'i')
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`
  if (re.test(html)) return html.replace(re, () => tag)
  return html.replace(/<\/head>/i, () => `  ${tag}\n  </head>`)
}

const setCanonical = (html, href) => {
  if (!href) return html
  const re = /<link\s+rel=["']canonical["'][^>]*>/i
  const tag = `<link rel="canonical" href="${escapeHtml(href)}" />`
  if (re.test(html)) return html.replace(re, () => tag)
  return html.replace(/<\/head>/i, () => `  ${tag}\n  </head>`)
}

const setJsonLd = (html, items) => {
  const list = asArray(items)
  if (list.length === 0) return html
  const json = JSON.stringify(list.length === 1 ? list[0] : list).replace(/</g, '\\u003c')
  const tag = `<script id="seo-jsonld" type="application/ld+json">${json}</script>`
  const re = /<script\s+id=["']seo-jsonld["'][^>]*>[\s\S]*?<\/script>/i
  if (re.test(html)) return html.replace(re, () => tag)
  return html.replace(/<\/head>/i, () => `  ${tag}\n  </head>`)
}

const renderMeta = (html, meta) => {
  let out = html
  if (meta.title) {
    out = setTitle(out, meta.title)
    out = upsertMeta(out, 'property', 'og:title', meta.title)
    out = upsertMeta(out, 'name', 'twitter:title', meta.title)
  }
  if (meta.description) {
    out = upsertMeta(out, 'name', 'description', meta.description)
    out = upsertMeta(out, 'property', 'og:description', meta.description)
    out = upsertMeta(out, 'name', 'twitter:description', meta.description)
  }
  if (meta.robots) out = upsertMeta(out, 'name', 'robots', meta.robots)
  if (meta.canonical) {
    out = setCanonical(out, meta.canonical)
    out = upsertMeta(out, 'property', 'og:url', meta.canonical)
  }
  if (meta.ogType) out = upsertMeta(out, 'property', 'og:type', meta.ogType)
  if (meta.image) {
    out = upsertMeta(out, 'property', 'og:image', meta.image)
    out = upsertMeta(out, 'name', 'twitter:image', meta.image)
  }
  if (meta.imageAlt) out = upsertMeta(out, 'property', 'og:image:alt', meta.imageAlt)
  if (meta.jsonLd) out = setJsonLd(out, meta.jsonLd)
  return out
}

const breadcrumbs = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: asArray(items)
    .filter((item) => item?.name)
    .map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path, ORIGIN),
    })),
})

const itemList = (items) => ({
  '@type': 'ItemList',
  numberOfItems: items.length,
  itemListElement: items.slice(0, 24).map((product, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    url: absoluteUrl(productPath(product), ORIGIN),
    name:
      product.name ||
      product.name_bn ||
      (product.slug ? titleFromSlug(product.slug) : `Product ${index + 1}`),
  })),
})

const collectionSchema = ({ siteName, name, description, path, items = [] }) => ({
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  name,
  description,
  url: absoluteUrl(path, ORIGIN),
  inLanguage: 'bn-BD',
  isPartOf: { '@type': 'WebSite', name: siteName, url: `${ORIGIN}/` },
  ...(items.length > 0 ? { mainEntity: itemList(items) } : {}),
})

const collectImages = (product) => {
  const candidates = [product.image, ...asArray(product.gallery)]
  const out = []
  for (const candidate of candidates) {
    const abs = absoluteUrl(candidate, ORIGIN)
    if (!abs || out.includes(abs)) continue
    out.push(abs)
    if (out.length >= 8) break
  }
  return out
}

const buildProductMeta = ({ product, products, categories, settings }) => {
  const siteName = String(settings?.siteName || '').trim() || DEFAULT_SITE_NAME
  const siteDescription =
    String(settings?.siteDescription || '').trim() ||
    `Shop kitchen and home appliances, electronics, lifestyle products and showpieces online in Bangladesh with fast home delivery from ${siteName}.`
  const name = pickText('en', product.name, product.name_bn) || 'Product'
  const title = `${name} | ${siteName}`
  const canonicalPath = normalizePath(productPath(product))
  const productUrl = absoluteUrl(canonicalPath, ORIGIN)
  const rawDescription = pickText(
    'en',
    product.short || product.description,
    product.short_bn || product.description_bn
  )
  const description = truncateText(
    stripHtml(rawDescription) || `${name} available online at ${siteName}. ${siteDescription}`,
    280
  )
  const images = collectImages(product)
  const image = images[0] || DEFAULT_IMAGE
  const category = asArray(categories).find((cat) => cat.slug === product.category)
  const categoryName = category
    ? pickText('en', category.name, category.name_bn) || titleFromSlug(category.slug)
    : titleFromSlug(product.category || '')
  const schemaDescription = stripHtml(
    pickText('en', product.description, product.description_bn) || rawDescription || description
  ).slice(0, 5000)
  const sku = String(product.sku || product.supplierSku || product.id || product.slug || '')

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    url: productUrl,
    ...(schemaDescription ? { description: schemaDescription } : {}),
    image: images.length ? images : [DEFAULT_IMAGE],
    ...(sku ? { sku } : {}),
    ...(product.brand ? { brand: { '@type': 'Brand', name: String(product.brand) } } : {}),
    ...(categoryName ? { category: categoryName } : {}),
    offers: {
      '@type': 'Offer',
      url: productUrl,
      price: String(Number(product.price) || 0),
      priceCurrency: 'BDT',
      availability:
        product.stock == null || Number(product.stock) > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'OnlineStore', name: siteName },
    },
  }

  const crumbs = [
    { name: 'Home', path: '/' },
    { name: 'Shop', path: '/shop' },
  ]
  if (category) {
    crumbs.push({
      name: categoryName,
      path: `/collections/${encodeURIComponent(category.slug)}`,
    })
  }
  crumbs.push({ name, path: canonicalPath })

  return {
    title,
    description,
    robots: PUBLIC_ROBOTS,
    canonical: productUrl,
    ogType: 'product',
    image,
    imageAlt: name,
    jsonLd: [schema, breadcrumbs(crumbs)],
  }
}

const buildCollectionMeta = ({ slug, sub, products, categories, settings }) => {
  const siteName = String(settings?.siteName || '').trim() || DEFAULT_SITE_NAME
  const siteDescription =
    String(settings?.siteDescription || '').trim() ||
    `Shop kitchen and home appliances, electronics, lifestyle products and showpieces online in Bangladesh with fast home delivery from ${siteName}.`
  const category = asArray(categories).find((cat) => cat.slug === slug)
  const children = asArray(
    (category && (category.children || category.subcategoryList || category.subcategories)) || []
  )
  const subcategory = sub ? children.find((child) => child?.slug === sub) : null
  const categoryName =
    pickText('en', category?.name, category?.name_bn) || (slug ? titleFromSlug(slug) : 'Collections')
  const subcategoryName = subcategory
    ? pickText('en', subcategory.name, subcategory.name_bn) || titleFromSlug(sub)
    : sub
      ? titleFromSlug(sub)
      : ''
  const pageName = subcategoryName ? `${categoryName} - ${subcategoryName}` : categoryName
  const canonicalPath =
    `/collections/${encodeURIComponent(slug)}` + (sub ? `/${encodeURIComponent(sub)}` : '')
  const categoryDescription = category
    ? stripHtml(pickText('en', category.description, category.description_bn))
    : ''
  const description = truncateText(
    categoryDescription ||
      `Shop ${pageName || 'products'} online at ${siteName}. ${siteDescription}`,
    280
  )
  const categoryImage = absoluteUrl(category?.image, ORIGIN)
  const items = asArray(products).filter(
    (product) =>
      (!slug || product.category === slug) && (!sub || product.subcategory === sub)
  )
  const crumbs = [
    { name: 'Home', path: '/' },
    { name: 'Shop', path: '/shop' },
  ]
  if (slug) crumbs.push({ name: categoryName, path: `/collections/${encodeURIComponent(slug)}` })
  if (slug && sub) {
    crumbs.push({
      name: subcategoryName,
      path: `/collections/${encodeURIComponent(slug)}/${encodeURIComponent(sub)}`,
    })
  }

  return {
    title: `${pageName || 'Collections'} | ${siteName}`,
    description,
    robots: PUBLIC_ROBOTS,
    canonical: absoluteUrl(canonicalPath, ORIGIN),
    ogType: 'website',
    image: categoryImage || DEFAULT_IMAGE,
    imageAlt: pageName || siteName,
    jsonLd: [
      collectionSchema({
        siteName,
        name: pageName || 'Collections',
        description,
        path: canonicalPath,
        items,
      }),
      breadcrumbs(crumbs),
    ],
  }
}

const buildBrandMeta = ({ slug, products, brands, settings }) => {
  const siteName = String(settings?.siteName || '').trim() || DEFAULT_SITE_NAME
  const siteDescription =
    String(settings?.siteDescription || '').trim() ||
    `Shop kitchen and home appliances, electronics, lifestyle products and showpieces online in Bangladesh with fast home delivery from ${siteName}.`
  const brand = asArray(brands).find((item) => item.slug === slug)
  const name = pickText('en', brand?.name, brand?.name_bn) || titleFromSlug(slug)
  const brandDescription = stripHtml(
    pickText('en', brand?.description, brand?.description_bn)
  )
  const description = truncateText(
    brandDescription || `Shop ${name} products online at ${siteName}. ${siteDescription}`,
    280
  )
  const canonicalPath = `/brand/${encodeURIComponent(slug)}`
  const brandUrl = absoluteUrl(canonicalPath, ORIGIN)
  const logo = absoluteUrl(brand?.logo, ORIGIN)
  const items = asArray(products).filter(
    (product) => String(product.brand || '').toLowerCase() === String(brand?.name || '').toLowerCase()
  )
  const brandSchema = {
    '@context': 'https://schema.org',
    '@type': 'Brand',
    '@id': `${brandUrl}#brand`,
    name,
    url: brandUrl,
    ...(brandDescription ? { description: brandDescription } : {}),
    ...(logo ? { logo } : {}),
  }

  return {
    title: `${name} | ${siteName}`,
    description,
    robots: PUBLIC_ROBOTS,
    canonical: brandUrl,
    ogType: 'website',
    image: logo || DEFAULT_IMAGE,
    imageAlt: name,
    jsonLd: [
      brandSchema,
      {
        ...collectionSchema({
          siteName,
          name,
          description,
          path: canonicalPath,
          items,
        }),
        about: { '@id': brandSchema['@id'] },
      },
      breadcrumbs([
        { name: 'Home', path: '/' },
        { name: 'Brands', path: '/brands' },
        { name, path: canonicalPath },
      ]),
    ],
  }
}

const buildListingMeta = ({ type, products, brands, settings }) => {
  const siteName = String(settings?.siteName || '').trim() || DEFAULT_SITE_NAME
  const siteDescription =
    String(settings?.siteDescription || '').trim() ||
    `Shop kitchen and home appliances, electronics, lifestyle products and showpieces online in Bangladesh with fast home delivery from ${siteName}.`
  const list = asArray(products)

  if (type === 'shop') {
    const description = truncateText(`Shop all products online at ${siteName}. ${siteDescription}`, 280)
    return {
      title: `Shop All Products | ${siteName}`,
      description,
      robots: PUBLIC_ROBOTS,
      canonical: `${ORIGIN}/shop`,
      ogType: 'website',
      image: DEFAULT_IMAGE,
      imageAlt: siteName,
      jsonLd: [
        collectionSchema({
          siteName,
          name: 'Shop All Products',
          description,
          path: '/shop',
          items: list,
        }),
        breadcrumbs([
          { name: 'Home', path: '/' },
          { name: 'Shop', path: '/shop' },
        ]),
      ],
    }
  }

  if (type === 'offer') {
    const description = truncateText(
      `Shop current offers and discounts online at ${siteName}. ${siteDescription}`,
      280
    )
    const items = list.filter((product) => Number(product.oldPrice) > Number(product.price))
    return {
      title: `Offer Zone | ${siteName}`,
      description,
      robots: PUBLIC_ROBOTS,
      canonical: `${ORIGIN}/offer-zone`,
      ogType: 'website',
      image: DEFAULT_IMAGE,
      imageAlt: siteName,
      jsonLd: [
        collectionSchema({
          siteName,
          name: 'Offer Zone',
          description,
          path: '/offer-zone',
          items,
        }),
        breadcrumbs([
          { name: 'Home', path: '/' },
          { name: 'Offer Zone', path: '/offer-zone' },
        ]),
      ],
    }
  }

  if (type === 'brands') {
    const description = truncateText(`Browse all brands available at ${siteName}. ${siteDescription}`, 280)
    const brandItems = asArray(brands).filter((brand) => brand?.slug)
    return {
      title: `Brands | ${siteName}`,
      description,
      robots: PUBLIC_ROBOTS,
      canonical: `${ORIGIN}/brands`,
      ogType: 'website',
      image: DEFAULT_IMAGE,
      imageAlt: siteName,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Brands',
          description,
          url: `${ORIGIN}/brands`,
          inLanguage: 'bn-BD',
          isPartOf: { '@type': 'WebSite', name: siteName, url: `${ORIGIN}/` },
          ...(brandItems.length
            ? {
                mainEntity: {
                  '@type': 'ItemList',
                  numberOfItems: brandItems.length,
                  itemListElement: brandItems.map((brand, index) => ({
                    '@type': 'ListItem',
                    position: index + 1,
                    name: pickText('en', brand.name, brand.name_bn) || titleFromSlug(brand.slug),
                    url: absoluteUrl(`/brand/${encodeURIComponent(brand.slug)}`, ORIGIN),
                  })),
                },
              }
            : {}),
        },
        breadcrumbs([
          { name: 'Home', path: '/' },
          { name: 'Brands', path: '/brands' },
        ]),
      ],
    }
  }

  return null
}

const buildMeta = ({ type, slug, sub, rows }) => {
  const products = asArray(rows.products)
  const categories = asArray(rows.categories)
  const brands = asArray(rows.brands)
  const settings = rows.settings && typeof rows.settings === 'object' ? rows.settings : {}

  if (type === 'product') {
    const product =
      products.find((item) => String(item.slug) === slug) ||
      products.find((item) => String(item.id) === slug)
    if (!product) return null
    return buildProductMeta({ product, products, categories, settings })
  }
  if (type === 'collection') {
    return buildCollectionMeta({ slug, sub, products, categories, settings })
  }
  if (type === 'brand') {
    if (!slug) return null
    return buildBrandMeta({ slug, products, brands, settings })
  }
  return buildListingMeta({ type, products, brands, settings })
}

const resolveOrigin = (req) => {
  const raw = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim()
  if (!raw || !/^[a-z0-9.-]+(:\d+)?$/i.test(raw)) return ORIGIN
  return `https://${raw}`
}

const loadShell = async (origin) => {
  const hit = shellCache.get(origin)
  if (hit && Date.now() - hit.at < SHELL_TTL_MS) return hit.html
  try {
    const response = await fetchWithTimeout(`${origin}/index.html`, {
      headers: { Accept: 'text/html' },
    })
    if (response.ok) {
      const html = await response.text()
      if (html && /<html[\s>]/i.test(html)) {
        shellCache.set(origin, { html, at: Date.now() })
        return html
      }
    }
  } catch {
    // fall through to the stale copy below
  }
  return hit ? hit.html : ''
}

const minimalDocument = (meta) => {
  const title = meta?.title || DEFAULT_SITE_NAME
  const description = meta?.description || DEFAULT_DESCRIPTION
  const canonical = meta?.canonical || `${ORIGIN}/`
  return `<!doctype html>
<html lang="bn">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(canonical)}" />
  </head>
  <body>
    <div id="root"><p><a href="${escapeHtml(canonical)}">${escapeHtml(title)}</a></p></div>
  </body>
</html>
`
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    res.end('Method not allowed')
    return
  }

  const requestUrl = new URL(req.url || '/', 'http://localhost')
  const type = String(requestUrl.searchParams.get('type') || '').trim()
  const slug = cleanSlug(requestUrl.searchParams.get('slug'))
  const sub = cleanSlug(requestUrl.searchParams.get('sub'))
  const origin = resolveOrigin(req)

  let rows = { products: null, categories: null, brands: null, settings: null }
  try {
    rows = await getPublicRows(['products', 'categories', 'brands', 'settings'])
  } catch {
    // leave rows empty; the plain shell is served below
  }

  let meta = null
  try {
    meta = buildMeta({ type, slug, sub, rows })
  } catch {
    meta = null
  }

  const shell = await loadShell(origin)
  let html = shell || minimalDocument(meta)
  if (meta) {
    try {
      html = renderMeta(html, meta)
    } catch {
      // keep the unmodified shell
    }
  }

  res.statusCode = 200
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader(
    'Cache-Control',
    meta
      ? 'public, s-maxage=600, stale-while-revalidate=86400'
      : 'public, s-maxage=60, stale-while-revalidate=600'
  )
  res.end(req.method === 'HEAD' ? undefined : html)
}
