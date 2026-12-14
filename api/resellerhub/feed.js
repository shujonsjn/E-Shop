import {
  fetchSupplierFeed,
  isCronRequest,
  sendJson,
  verifyAdmin,
} from '../_lib/resellerhub.js'

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, message: 'Method not allowed' })
  }

  const cron = isCronRequest(req)
  const admin = cron ? null : await verifyAdmin(req)
  if (!cron && !admin) {
    return sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      message: 'Admin login is required to read the supplier feed.',
    })
  }

  const feed = await fetchSupplierFeed()
  if (!feed.ok) {
    return sendJson(res, feed.code === 'not_configured' ? 503 : 502, feed)
  }

  return sendJson(res, 200, {
    ok: true,
    updated: feed.data.updated || null,
    count: feed.data.count || feed.data.products.length,
    products: feed.data.products,
  })
}
