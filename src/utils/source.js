// Product source helpers.
//
// Supplier products carry `sourceSite` + `sourceUrl`. Older cloud rows still
// have the generic supplier catalogue URL, so the specific product URL is
// derived at runtime from the supplier's own product name. Admin-added
// products may also store a custom source site/link.

import { RESELLERHUB_SOURCE, sourceProductUrl } from '../../shared/resellerhub-core.js'

const trim = (value) => String(value ?? '').trim()

export const hostOf = (url) => {
  try {
    return new URL(trim(url)).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

const looksProductSpecific = (url) => {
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
 * Returns `{ site, url }` for a product, or null when it has no source at all.
 * Supplier rows always resolve to the exact supplier product search URL, even
 * if an older sync stored only the generic catalogue address.
 */
export const getProductSource = (product) => {
  if (!product || typeof product !== 'object') return null

  const supplier = Boolean(trim(product.supplierId))
  const site = trim(product.sourceSite) || (supplier ? RESELLERHUB_SOURCE.site : '')
  const storedUrl = trim(product.sourceUrl)

  if (!site && !storedUrl) return null

  let url = storedUrl
  if (supplier && !looksProductSpecific(url)) {
    const name = trim(product.supplierName) || trim(product.name)
    url = name ? sourceProductUrl(name) : RESELLERHUB_SOURCE.siteUrl
  }
  if (!url && site) url = `https://${site}`

  return {
    site: site || hostOf(url),
    url,
  }
}
