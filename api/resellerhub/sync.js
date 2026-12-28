import {
  buildCategoryCatalog,
  mergeCategoryCatalog,
  mergeFeedProducts,
} from '../../shared/resellerhub-core.js'
import { submitIndexNow } from '../_lib/indexnow.js'
import { FALLBACK_ORIGIN, productPath } from '../../shared/seo-core.js'
import {
  fetchSupplierFeed,
  getSupabaseConfig,
  isCronRequest,
  readProductsStore,
  readStoreRow,
  sendJson,
  verifyAdmin,
  writeStoreRow,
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
      message: 'Admin login or cron secret is required.',
    })
  }

  const { serviceKey } = getSupabaseConfig()
  if (!serviceKey) {
    return sendJson(res, 503, {
      ok: false,
      code: 'service_role_missing',
      message:
        'SUPABASE_SERVICE_ROLE_KEY is not set. Add it in Vercel to enable the daily automatic sync. The admin panel sync already works without it.',
    })
  }

  const feed = await fetchSupplierFeed()
  if (!feed.ok) {
    return sendJson(res, feed.code === 'not_configured' ? 503 : 502, feed)
  }

  const current = await readProductsStore(true)
  if (!current.ok) {
    return sendJson(res, 502, {
      ok: false,
      code: 'supabase_error',
      message: 'Could not read the cloud product catalogue.',
    })
  }

  const merged = mergeFeedProducts(current.products, feed.data.products, {
    path: 'api/v1/products',
  })
  const writeProducts = await writeStoreRow('products', merged.products)
  if (!writeProducts.ok) {
    return sendJson(res, 502, writeProducts)
  }

  const catalogCategories = buildCategoryCatalog(feed.data.products)
  const currentCategories = await readStoreRow('categories', true)
  const mergedCategories = mergeCategoryCatalog(currentCategories.value, catalogCategories)
  if (mergedCategories) {
    const writeCategories = await writeStoreRow('categories', mergedCategories)
    if (!writeCategories.ok) {
      return sendJson(res, 502, writeCategories)
    }
  }

  // Tell Bing (IndexNow) about every product URL added or updated in this
  // sync, plus their category pages. Best-effort: a failed ping never fails
  // the catalogue sync itself.
  const changedUrls = new Set()
  for (const product of [...merged.added, ...merged.updated]) {
    if (!product || product.hidden) continue
    if (product.slug || product.id != null) {
      changedUrls.add(`${FALLBACK_ORIGIN}${productPath(product)}`)
    }
    const category = String(product.category || '').trim()
    if (category) {
      changedUrls.add(`${FALLBACK_ORIGIN}/collections/${encodeURIComponent(category)}`)
    }
  }
  const indexNow = await submitIndexNow([...changedUrls])

  return sendJson(res, 200, {
    ok: true,
    source: 'resellerhubbd.com',
    supplierCount: feed.data.products.length,
    added: merged.added.length,
    updated: merged.updated.length,
    unchanged: merged.unchanged.length,
    total: merged.total,
    categoriesAdded: mergedCategories ? 'yes' : 'no',
    indexNow: {
      ok: indexNow.ok,
      submitted: indexNow.submitted || 0,
      ...(indexNow.skipped ? { skipped: true } : {}),
      ...(indexNow.status ? { status: indexNow.status } : {}),
    },
    at: new Date().toISOString(),
  })
}
