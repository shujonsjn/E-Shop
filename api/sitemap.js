// GET  /sitemap.xml (and /api/sitemap) -> dynamic XML sitemap built from the
// public storefront rows in Supabase, so new products, categories, brands and
// pages appear automatically without a redeploy. Falls back to the static
// pages when the database is not configured or unreachable.
//
// POST /api/sitemap -> IndexNow submission for Bing (and Yandex, Seznam,
// Naver). Requires an admin session or the cron secret. Live on this route
// instead of a separate function because the Vercel Hobby plan caps the
// project at 12 serverless functions.

import { buildSitemap, buildSitemapEntries } from '../shared/sitemap-core.js'
import {
  filterIndexNowUrls,
  submitIndexNow,
} from './_lib/indexnow.js'
import { getPublicRows } from './_lib/public-store.js'
import {
  getSupabaseConfig,
  isCronRequest,
  readJsonBody,
  readStoreRow,
  sendJson,
  verifyAdmin,
} from './_lib/resellerhub.js'

const STORE_KEYS = ['products', 'categories', 'brands', 'pages']

// Read rows straight from the private `store` table with the service role so
// an IndexNow ping sent right after an admin save sees the new data instead of
// the 60-second storefront cache. Falls back to the public view when the
// service role is not configured.
const loadIndexNowRows = async () => {
  const { serviceKey } = getSupabaseConfig()
  if (serviceKey) {
    const pairs = await Promise.all(
      STORE_KEYS.map(async (key) => {
        const result = await readStoreRow(key, true)
        return [key, result.ok ? result.value : null]
      })
    )
    const rows = Object.fromEntries(pairs)
    if (Object.values(rows).some((value) => value !== null && value !== undefined)) return rows
  }
  try {
    return await getPublicRows(STORE_KEYS)
  } catch {
    return {}
  }
}

const handleIndexNow = async (req, res) => {
  const cron = isCronRequest(req)
  const admin = cron ? null : await verifyAdmin(req)
  if (!cron && !admin) {
    return sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      message: 'Admin login or cron secret is required.',
    })
  }

  const body = await readJsonBody(req)
  const keys = Array.isArray(body.keys) ? body.keys.map(String) : []
  let urls = Array.isArray(body.urls)
    ? body.urls.filter((url) => typeof url === 'string')
    : []

  if (urls.length === 0) {
    const rows = await loadIndexNowRows()
    urls = buildSitemapEntries(rows).map((entry) => entry.loc)
  }
  urls = filterIndexNowUrls(urls, keys)

  const result = await submitIndexNow(urls)
  return sendJson(res, result.ok ? 200 : 502, {
    ok: result.ok,
    submitted: result.submitted || 0,
    ...(result.status ? { status: result.status } : {}),
    ...(result.skipped ? { skipped: true } : {}),
    ...(result.message ? { message: result.message } : {}),
  })
}

export default async function handler(req, res) {
  if (req.method === 'POST') {
    return handleIndexNow(req, res)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD, POST')
    res.end('Method not allowed')
    return
  }

  let rows = { products: null, categories: null, brands: null, pages: null }
  try {
    rows = await getPublicRows(STORE_KEYS)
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
  res.end(req.method === 'HEAD' ? undefined : xml)
}
