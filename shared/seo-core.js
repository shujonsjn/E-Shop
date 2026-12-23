// Shared helpers for the dynamic SEO tags in SeoManager, the static HTML and
// the server-side page-meta endpoint. Keeping them pure makes them safe to use
// in both the browser bundle and the Vercel functions.

export const DEFAULT_OG_IMAGE_PATH = '/images/hero/hero-1.jpg'
export const FALLBACK_ORIGIN = 'https://kinile.com'

export const stripHtml = (value) => {
  if (Array.isArray(value)) return value.map(stripHtml).filter(Boolean).join(' ')
  return String(value ?? '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

export const truncateText = (value, max = 160) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(' ')
  const safeCut = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut
  return `${safeCut.trim()}…`
}

export const absoluteUrl = (value, origin = FALLBACK_ORIGIN) => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  if (raw.startsWith('//')) return `https:${raw}`
  if (/^(data|blob|javascript):/i.test(raw)) return ''
  return `${String(origin || FALLBACK_ORIGIN).replace(/\/+$/, '')}/${raw.replace(/^\/+/, '')}`
}

export const imageUrl = (value, origin) => absoluteUrl(value, origin)

export const pickText = (lang, en, bn) => (lang === 'bn' ? bn || en || '' : en || bn || '')

export const normalizePath = (path) => {
  const raw = String(path || '/').split('?')[0].split('#')[0] || '/'
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`
  if (withSlash.length > 1) return withSlash.replace(/\/+$/, '') || '/'
  return '/'
}

export const productPath = (product) => {
  if (!product) return '/shop'
  if (product.slug) return `/products/${encodeURIComponent(String(product.slug))}`
  if (product.id != null) return `/product/${encodeURIComponent(String(product.id))}`
  return '/shop'
}

export const titleFromSlug = (slug) =>
  String(slug || '')
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
