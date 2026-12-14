import { supabase } from '../lib/supabase'
import {
  buildCategoryCatalog,
  mergeCategoryCatalog,
  mergeFeedProducts,
  RESELLERHUB_SOURCE,
} from '../../shared/resellerhub-core.js'

const basePath = () => {
  const base = import.meta.env.BASE_URL || '/'
  return base.endsWith('/') ? base : `${base}/`
}

const adminToken = async () => {
  if (!supabase) return ''
  try {
    const { data } = await supabase.auth.getSession()
    return data?.session?.access_token || ''
  } catch {
    return ''
  }
}

const fetchJson = async (url, options = {}, timeoutMs = 30000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...options, signal: controller.signal })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { message: text.slice(0, 300) }
    }
    return { response, data, text }
  } finally {
    clearTimeout(timer)
  }
}

export const fetchResellerHubFeed = async () => {
  const token = await adminToken()
  if (!token) {
    throw new Error('অ্যাডমিন লগইন পাওয়া যায়নি। আবার লগইন করে চেষ্টা করুন।')
  }
  const { response, data } = await fetchJson(`${basePath()}api/resellerhub/feed`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!response.ok || !data?.ok) {
    const error = new Error(
      data?.message ||
        (response.status === 404
          ? 'সিঙ্ক API এখনো ডিপ্লয় হয়নি। একটু পরে আবার চেষ্টা করুন।'
          : `সিঙ্ক API এরর (HTTP ${response.status})`)
    )
    error.code = data?.code || 'api_error'
    throw error
  }
  return data
}

export const fetchResellerHubCatalog = async () => {
  const { response, data } = await fetchJson(
    `${basePath()}data/resellerhub-catalog.json`,
    { cache: 'no-store' },
    60000
  )
  if (!response.ok || !Array.isArray(data?.products)) {
    throw new Error('বান্ডল করা ResellerHub ক্যাটালগ পাওয়া যায়নি।')
  }
  return data
}

/**
 * Merge a feed/catalog into the local product list and return the new list,
 * categories and a short summary. The caller decides when to persist.
 */
export const mergeResellerHubData = ({
  feed,
  products,
  categories,
  path = 'api/v1/products',
  now = new Date().toISOString(),
}) => {
  const merged = mergeFeedProducts(products, feed?.products || [], { path, now })
  const catalogCategories =
    Array.isArray(feed?.categories) && feed.categories.length > 0
      ? feed.categories
      : buildCategoryCatalog(feed?.products || [])
  const mergedCategories = mergeCategoryCatalog(categories, catalogCategories)

  return {
    ...merged,
    categories: mergedCategories || categories,
    categoriesChanged: Boolean(mergedCategories),
    source: RESELLERHUB_SOURCE,
  }
}

export const forwardOrderToResellerHub = async (order, { admin = false } = {}) => {
  if (!order?.id) return { ok: false, code: 'bad_order' }
  const token = admin ? await adminToken() : ''
  const phone = order.shippingAddress?.phone || order.phone || ''
  const { response, data } = await fetchJson(
    `${basePath()}api/resellerhub/order`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ orderId: order.id, phone, admin }),
    },
    30000
  )
  if (!response.ok) {
    return {
      ok: false,
      code: data?.code || 'api_error',
      message: data?.message || `ResellerHub API এরর (HTTP ${response.status})`,
      supplierOrder: data?.supplierOrder || null,
    }
  }
  return data || { ok: false, code: 'empty_response' }
}

export const resellerHubLastSyncKey = 'gb_rh_last_sync'
export const resellerHubLastAttemptKey = 'gb_rh_last_attempt'
export const resellerHubAutoSyncKey = 'gb_rh_auto_sync'
