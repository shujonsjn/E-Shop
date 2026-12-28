// IndexNow lets Bing (and other participating engines such as Yandex, Seznam
// and Naver) know immediately when a URL is added, updated or removed instead
// of waiting for the next crawl. The key is public by design: it is hosted at
// https://kinile.com/<KEY>.txt (public/<KEY>.txt) so search engines can prove
// we own the domain before accepting URLs.

import { FALLBACK_ORIGIN } from '../../shared/seo-core.js'

export const INDEXNOW_KEY = 'e7bb0d5f937b14b2bf5b27064d060eba'
export const INDEXNOW_ORIGIN = FALLBACK_ORIGIN
export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow'
export const INDEXNOW_KEY_LOCATION = `${INDEXNOW_ORIGIN}/${INDEXNOW_KEY}.txt`

const MAX_URLS_PER_REQUEST = 10000

// Admin store keys mapped to the sitemap URL sections they can change.
const SECTION_PREFIXES = {
  products: ['/products/', '/product/'],
  categories: ['/collections/', '/shop', '/offer-zone'],
  brands: ['/brand/', '/brands'],
  pages: ['/page/'],
}

/** Keep only absolute https URLs on the canonical host and strip duplicates. */
export const normalizeIndexNowUrls = (urls) => {
  const originHost = new URL(INDEXNOW_ORIGIN).host.replace(/^www\./, '')
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(urls) ? urls : []) {
    let url
    try {
      url = new URL(String(raw || '').trim(), `${INDEXNOW_ORIGIN}/`)
    } catch {
      continue
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
    const host = url.hostname.replace(/^www\./, '')
    if (host !== originHost) continue
    const canonical = `${INDEXNOW_ORIGIN}${url.pathname}${url.search}`
    if (seen.has(canonical)) continue
    seen.add(canonical)
    out.push(canonical)
    if (out.length >= MAX_URLS_PER_REQUEST) break
  }
  return out
}

/**
 * Narrow URLs to the sections changed by an admin save (e.g. ['products']).
 * An empty or unknown key list means "submit everything".
 */
export const filterIndexNowUrls = (urls, keys) => {
  const list = Array.isArray(urls) ? urls : []
  const sections = (Array.isArray(keys) ? keys : [])
    .map((key) => String(key || '').trim().toLowerCase())
    .filter((key) => Object.prototype.hasOwnProperty.call(SECTION_PREFIXES, key))
  if (sections.length === 0) return list
  const prefixes = sections.flatMap((section) => SECTION_PREFIXES[section])
  return list.filter((raw) => {
    let pathname = ''
    try {
      pathname = new URL(String(raw || ''), `${INDEXNOW_ORIGIN}/`).pathname
    } catch {
      return false
    }
    return prefixes.some(
      (prefix) =>
        pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)
    )
  })
}

/** Best-effort POST to the IndexNow endpoint. Never throws. */
export const submitIndexNow = async (urls, { timeoutMs = 8000 } = {}) => {
  const urlList = normalizeIndexNowUrls(urls)
  if (urlList.length === 0) return { ok: true, submitted: 0, skipped: true }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(INDEXNOW_ORIGIN).host,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_LOCATION,
        urlList,
      }),
      signal: controller.signal,
    })
    return {
      ok: response.ok,
      status: response.status,
      submitted: response.ok ? urlList.length : 0,
      ...(response.ok ? {} : { message: `IndexNow returned HTTP ${response.status}` }),
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      submitted: 0,
      message: String(error?.message || error).slice(0, 200),
    }
  } finally {
    clearTimeout(timer)
  }
}
