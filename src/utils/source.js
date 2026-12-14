// Product source helpers.
//
// Supplier products carry `sourceSite` + `sourceUrl`. Older cloud rows still
// have the generic supplier catalogue URL, so the specific product URL is
// derived at runtime from the supplier's own product name. Admin-added
// products may also store a custom source site/link.
//
// Vision has no searchable catalogue URL, so its exact product pages are
// mapped ahead of time from Vision's own product feed (`vision-sources.json`).
// Each entry is `[supplier product title, product path]` keyed by our catalog
// slug. Products missing from the map keep their stored link.

import visionSources from '../data/vision-sources.json'
import { RESELLERHUB_SOURCE, sourceProductUrl } from '../../shared/resellerhub-core.js'

const trim = (value) => String(value ?? '').trim()

export const hostOf = (url) => {
  try {
    return new URL(trim(url)).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

const nameKey = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/^vision\s*/, '')
    .replace(/[^a-z0-9]/g, '')

const VISION_SITE = 'vision.com.bd'
const VISION_ROOT = 'https://vision.com.bd'

const visionBySlug = new Map()
const visionByName = new Map()
for (const [slug, entry] of Object.entries(visionSources)) {
  if (!Array.isArray(entry)) continue
  const [title, path] = entry
  if (!path) continue
  const record = {
    key: 'vision',
    label: 'Vision',
    site: VISION_SITE,
    url: path.startsWith('http') ? path : `${VISION_ROOT}${path}`,
    product: trim(title),
  }
  visionBySlug.set(slug, record)
  const titleKey = nameKey(title)
  if (titleKey && !visionByName.has(titleKey)) visionByName.set(titleKey, record)
}

const visionSourceFor = (product) => {
  const slug = trim(product.slug)
  if (slug && visionBySlug.has(slug)) return visionBySlug.get(slug)
  // Name matching is a fallback for rows whose slug was edited. Only Vision
  // products are eligible, so a same-named product from another supplier never
  // borrows a Vision link.
  const brand = trim(product.brand).toLowerCase()
  const importKey = trim(product.importSource?.key)
  if (!/^vision-/i.test(slug) && brand !== 'vision' && importKey !== 'vision') return null
  const key = nameKey(product.name)
  return key ? visionByName.get(key) || null : null
}

export const isProductUrl = (url) => {
  const value = trim(url)
  if (!value) return false
  // A search URL only points at one product when the query is filled in; the
  // generic catalogue URL contains an empty `?q=` parameter.
  if (/[?&]q=[^&#\s]+/i.test(value)) return true
  if (/\/product\//i.test(value)) return true
  if (/\/products\/[^/?#]+/i.test(value)) return true
  return false
}

/**
 * Returns `{ site, url, product }` for a product, or null when it has no
 * source at all. `product` is the supplier's own product title when known.
 * Supplier rows always resolve to the exact supplier product page/search URL,
 * even if an older sync stored only the generic catalogue address.
 */
export const getProductSource = (product) => {
  if (!product || typeof product !== 'object') return null

  const supplier = Boolean(trim(product.supplierId))
  const site = trim(product.sourceSite) || (supplier ? RESELLERHUB_SOURCE.site : '')
  const storedUrl = trim(product.sourceUrl)
  const mapped = visionSourceFor(product)
  const storedProduct = trim(product.sourceProduct)

  if (!site && !storedUrl && !mapped) return null

  // A real per-product link (admin edit or a newer import) always wins.
  if (storedUrl && isProductUrl(storedUrl)) {
    return {
      site: site || hostOf(storedUrl),
      url: storedUrl,
      product: storedProduct || (mapped ? mapped.product : ''),
    }
  }

  if (supplier) {
    const name = trim(product.supplierName) || trim(product.name)
    return {
      site,
      url: name ? sourceProductUrl(name) : RESELLERHUB_SOURCE.siteUrl,
      product: storedProduct || name,
    }
  }

  if (mapped) return mapped

  return {
    site: site || hostOf(storedUrl),
    url: storedUrl || (site ? `https://${site}` : ''),
    product: storedProduct,
  }
}
