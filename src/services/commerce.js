import { getSupabase } from '../lib/supabase'
import { TRAFFIC_MARKER } from './traffic'

// Orders and reviews live in their own Postgres tables (see
// supabase/security-v2.sql) instead of the shared jsonb "store" rows, so a
// guest can place an order without being able to rewrite everyone else's.
//
// Everything here degrades to a no-op when Supabase is not configured or the
// migration has not been run yet; the storefront keeps working offline from
// localStorage.

const warn = (what, error) => {
  if (error) console.warn(`[supabase] ${what}: ${error.message}`)
}

// Product images are stored as base64 in this project. Copying them into every
// order would create megabyte rows, so only small image references are kept.
const slimImage = (value) =>
  typeof value === 'string' && value.length > 0 && value.length < 2048 ? value : null

const slimItem = (item) => ({
  id: item.id,
  name: item.name,
  name_bn: item.name_bn,
  slug: item.slug,
  price: item.price,
  quantity: item.quantity,
  unit: item.unit || '',
  size: item.size || '',
  color: item.color || '',
  cartKey: item.cartKey || '',
  image: slimImage(item.image || (Array.isArray(item.images) ? item.images[0] : '')),
  supplierId: item.supplierId || item.sourceProductId || null,
  sourceSite: item.sourceSite || null,
})

const toSlimOrder = (order) => ({
  ...order,
  items: (order.items || []).map(slimItem),
})

const rowToOrder = (row) => ({
  ...(row.data || {}),
  id: row.id,
  status: row.status,
  createdAt: (row.data && row.data.createdAt) || row.created_at,
  updatedAt: row.updated_at || row.data?.updatedAt || undefined,
})

/* ------------------------------------------------------------------ orders */

export const insertOrder = async (order) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return { ok: false }
  const { error } = await supabase.from('orders').insert({
    id: order.id,
    user_id: order.userId != null ? String(order.userId) : null,
    phone: order.phone || order.shippingAddress?.phone || null,
    status: 'Pending',
    data: toSlimOrder(order),
    created_at: order.createdAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  })
  warn('could not save order', error)
  return { ok: !error, error }
}

// Fire-and-forget owner alert. The server verifies the order by id + phone
// before sending WhatsApp, so failures can never block or roll back checkout.
export const notifyOrderOnWhatsApp = (order) => {
  if (typeof window === 'undefined' || !order?.id) return
  const phone = order.phone || order.shippingAddress?.phone || ''
  if (!phone) return
  try {
    fetch('/api/notify/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id, phone }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* notifications must never break checkout */
  }
}

// Fire-and-forget auto confirmation call (Twilio IVR). The server decides from
// Admin → Confirm Call settings whether this order should be dialled, so this
// hook is always safe to call after an order is saved.
export const notifyOrderConfirmCall = (order) => {
  if (typeof window === 'undefined' || !order?.id) return
  const phone = order.phone || order.shippingAddress?.phone || ''
  if (!phone) return
  try {
    fetch('/api/notify/order?call=order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id, phone }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* calls must never break checkout */
  }
}

/** Admin only (RLS). Returns null when the table is missing or not readable. */
export const fetchOrders = async () => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return null
  const { data, error } = await supabase
    .from('orders')
    .select('id, status, data, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) {
    warn('could not load orders', error)
    return null
  }
  return (data || []).map(rowToOrder)
}

export const pushOrderUpdate = async (order) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return
  const { error } = await supabase
    .from('orders')
    .update({
      status: order.status,
      data: toSlimOrder(order),
      updated_at: new Date().toISOString(),
    })
    .eq('id', order.id)
  warn('could not update order', error)
}

export const deleteOrderRemote = async (orderId) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return true
  const { error } = await supabase.from('orders').delete().eq('id', orderId)
  warn('could not delete order', error)
  return !error
}

/** Guest lookup with id + phone. Returns `{ order, error }`. */
export const trackOrderRemote = async (orderId, phone) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return { order: null, error: null }
  const id = Number(String(orderId).replace(/\D/g, ''))
  if (!Number.isFinite(id) || id <= 0) return { order: null, error: null }
  const { data, error } = await supabase.rpc('track_order', {
    p_id: id,
    p_phone: String(phone || ''),
  })
  if (error) {
    warn('could not track order', error)
    return { order: null, error }
  }
  if (!data) return { order: null, error: null }
  return { order: { ...rowToOrder(data), userId: data.user_id }, error: null }
}

/** Guest cancellation with id + phone. Resolves 'cancelled' | 'locked' | 'not_found'. */
export const cancelOrderRemote = async (orderId, phone) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return 'not_found'
  const id = Number(String(orderId).replace(/\D/g, ''))
  if (!Number.isFinite(id) || id <= 0) return 'not_found'
  const { data, error } = await supabase.rpc('cancel_order', {
    p_id: id,
    p_phone: String(phone || ''),
  })
  if (error) {
    warn('could not cancel order', error)
    return 'not_found'
  }
  return data || 'not_found'
}

/* -------------------------------------------------- returns & exchanges */

// Customer request, verified with order id + phone inside the SECURITY DEFINER
// RPC `request_return` (see supabase/returns.sql). The RPC enforces the 7-day
// window, Delivered status, per-item quantities and the return record shape.
export const requestReturnRemote = async (orderId, phone, payload) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return { ok: false, code: 'unavailable' }
  const id = Number(String(orderId).replace(/\D/g, ''))
  if (!Number.isFinite(id) || id <= 0) return { ok: false, code: 'not_found' }
  const { data, error } = await supabase.rpc('request_return', {
    p_id: id,
    p_phone: String(phone || ''),
    p_payload: payload || {},
  })
  if (error) {
    warn('could not request return', error)
    return { ok: false, code: 'failed', message: error.message }
  }
  if (!data || data.ok !== true) return { ok: false, code: data?.code || 'failed' }
  return { ok: true, returnId: data.returnId, return: data.return }
}

export const cancelReturnRemote = async (orderId, phone, returnId) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return { ok: false, code: 'unavailable' }
  const id = Number(String(orderId).replace(/\D/g, ''))
  if (!Number.isFinite(id) || id <= 0) return { ok: false, code: 'not_found' }
  const { data, error } = await supabase.rpc('cancel_return', {
    p_id: id,
    p_phone: String(phone || ''),
    p_return_id: String(returnId || ''),
  })
  if (error) {
    warn('could not cancel return', error)
    return { ok: false, code: 'failed', message: error.message }
  }
  if (!data || data.ok !== true) return { ok: false, code: data?.code || 'failed' }
  return { ok: true }
}

// Fire-and-forget admin alert for a new return / exchange request. The server
// re-verifies the order with id + phone before sending anything.
export const notifyReturnOnWhatsApp = (order, returnId, phone) => {
  if (typeof window === 'undefined') return
  const orderId = order?.id
  const toPhone = phone || order?.shippingAddress?.phone || order?.phone || ''
  if (!orderId || !toPhone) return
  try {
    fetch('/api/notify/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, phone: toPhone, event: 'return', returnId }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* notifications must never break the request */
  }
}

/* ----------------------------------------------------------------- reviews */

export const fetchReviewsRemote = async () => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return null
  const { data, error } = await supabase
    .from('reviews')
    .select('id, product_id, user_id, user_name, rating, comment, created_at')
    // Anonymous traffic events live in the same append-only table (see
    // services/traffic.js). They must never appear as customer reviews or
    // affect a product's rating. Older rows may have a NULL name, which a plain
    // `neq` would also drop, so NULLs are kept explicitly.
    .or(`user_name.is.null,user_name.neq.${TRAFFIC_MARKER}`)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error) {
    warn('could not load reviews', error)
    return null
  }
  return (data || []).map((row) => ({
    id: row.id,
    productId: row.product_id,
    userId: row.user_id,
    userName: row.user_name,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.created_at,
  }))
}

export const insertReviewRemote = async (review) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return { ok: false }
  const { error } = await supabase.from('reviews').insert({
    id: review.id,
    product_id: String(review.productId),
    user_id: review.userId != null ? String(review.userId) : null,
    user_name: review.userName || 'Customer',
    rating: Number(review.rating) || 5,
    comment: review.comment || '',
    created_at: review.createdAt || new Date().toISOString(),
  })
  // 23505 = this customer already reviewed this product; the client already
  // blocks it, so a duplicate is not worth reporting.
  if (error && error.code !== '23505') warn('could not save review', error)
  return { ok: !error, error }
}

export const deleteReviewRemote = async (reviewId) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return { ok: false, error: null }
  // `select` makes PostgREST report the affected rows. Without it a delete that
  // RLS silently blocks still looks successful and the review reappears later.
  const { data, error } = await supabase
    .from('reviews')
    .delete()
    .eq('id', reviewId)
    .select('id')
  if (error) {
    warn('could not delete review', error)
    return { ok: false, error }
  }
  if (Array.isArray(data) && data.length > 0) return { ok: true, error: null }

  // No row came back: either it was already gone, or the write was blocked.
  const { data: stillThere, error: checkError } = await supabase
    .from('reviews')
    .select('id')
    .eq('id', reviewId)
    .maybeSingle()
  if (checkError) {
    warn('could not verify review delete', checkError)
    return { ok: false, error: checkError }
  }
  return { ok: !stillThere, error: null }
}
