// One CDN-cached request that returns every public storefront row.
//
// Guests used to load products/categories/brands/settings/pages with five
// separate Supabase queries on every visit, and the products row alone is a few
// megabytes. This endpoint reads the same `store_public` view once, gzips the
// JSON (so it stays well under the serverless response limit) and lets Vercel's
// edge serve it for a minute. The storefront falls back to the direct Supabase
// reads whenever this endpoint is unavailable.

import { gzipSync } from 'node:zlib'
import { getPublicRows } from './_lib/public-store.js'

const KEYS = ['products', 'categories', 'brands', 'settings', 'pages']

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.setHeader('Allow', 'GET, HEAD')
    res.end('Method not allowed')
    return
  }

  let rows = {}
  try {
    rows = await getPublicRows(KEYS)
  } catch {
    rows = {}
  }

  const hasData = Object.values(rows).some((value) => value !== null && value !== undefined)
  if (!hasData) {
    res.statusCode = 503
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify({ ok: false, rows: {} }))
    return
  }

  const payload = JSON.stringify({ ok: true, rows })
  const acceptsGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))
  const body = acceptsGzip ? gzipSync(payload) : payload

  res.statusCode = 200
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=600')
  if (acceptsGzip) res.setHeader('Content-Encoding', 'gzip')
  res.end(req.method === 'HEAD' ? undefined : body)
}
