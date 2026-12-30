// Return / exchange helpers shared by the storefront, admin panel and reports.
//
// Each order keeps its requests in `order.returns` (an array inside orders.data)
// instead of a separate table, so the existing order sync, realtime refresh and
// the guest `track_order` RPC carry them automatically. The order status stays
// `Delivered`; a return has its own status flow:
//
//   Requested -> Approved -> Received -> Completed
//   Requested -> Rejected
//   Requested/Approved -> Cancelled
//
// Stock goes back to the catalog only when the admin marks the received item as
// passed inspection (`inspection: 'passed'`), which the database trigger
// `sync_stock_on_return` applies exactly once per transition.

export const RETURN_WINDOW_DAYS = 7
export const MAX_RETURN_PHOTOS = 3
export const ACTIVE_RETURN_STATUSES = ['Requested', 'Approved', 'Received']

export const RETURN_STATUSES = [
  'Requested',
  'Approved',
  'Received',
  'Completed',
  'Rejected',
  'Cancelled',
]

export const RETURN_STATUS_LABELS = {
  Requested: { bn: 'অনুরোধ করা হয়েছে', en: 'Requested' },
  Approved: { bn: 'অনুমোদিত', en: 'Approved' },
  Received: { bn: 'পণ্য গৃহীত', en: 'Received' },
  Completed: { bn: 'সম্পন্ন', en: 'Completed' },
  Rejected: { bn: 'প্রত্যাখ্যাত', en: 'Rejected' },
  Cancelled: { bn: 'বাতিল', en: 'Cancelled' },
}

export const RETURN_STATUS_STYLES = {
  Requested: 'bg-amber-50 text-amber-700 ring-amber-200',
  Approved: 'bg-blue-50 text-blue-700 ring-blue-200',
  Received: 'bg-purple-50 text-purple-700 ring-purple-200',
  Completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Rejected: 'bg-red-50 text-red-700 ring-red-200',
  Cancelled: 'bg-gray-100 text-gray-600 ring-gray-200',
}

export const RETURN_TYPE_LABELS = {
  return: { bn: 'রিটার্ন', en: 'Return' },
  exchange: { bn: 'এক্সচেঞ্জ', en: 'Exchange' },
}

export const RETURN_REASONS = [
  { key: 'damaged', bn: 'পণ্য ভাঙা / ক্ষতিগ্রস্ত', en: 'Damaged product' },
  { key: 'wrong', bn: 'ভুল পণ্য এসেছে', en: 'Wrong product' },
  { key: 'change_of_mind', bn: 'মন পরিবর্তন', en: 'Changed my mind' },
  { key: 'other', bn: 'অন্য কারণ', en: 'Other' },
]

// These reasons are the shop's fault, so delivery charge is refundable too.
export const FAULT_REASONS = ['damaged', 'wrong']

const REASON_MAP = Object.fromEntries(RETURN_REASONS.map((reason) => [reason.key, reason]))

const pick = (pair, isEn) => (isEn ? pair.en : pair.bn)

export const statusLabel = (status, isEn = false) =>
  RETURN_STATUS_LABELS[status] ? pick(RETURN_STATUS_LABELS[status], isEn) : status || ''

export const typeLabel = (type, isEn = false) =>
  RETURN_TYPE_LABELS[type] ? pick(RETURN_TYPE_LABELS[type], isEn) : type || ''

export const reasonLabel = (key, isEn = false) =>
  REASON_MAP[key] ? pick(REASON_MAP[key], isEn) : key || ''

export const getDeliveredAt = (order) => {
  const history = Array.isArray(order?.statusHistory) ? order.statusHistory : []
  let latest = 0
  history.forEach((entry) => {
    if (entry?.status !== 'Delivered') return
    const time = new Date(entry.date || 0).getTime()
    if (Number.isFinite(time) && time > latest) latest = time
  })
  if (latest > 0) return latest
  const fallback = new Date(order?.updatedAt || 0).getTime()
  return Number.isFinite(fallback) && fallback > 0 ? fallback : null
}

/** Whole days left in the return window (0 = last day, negative = expired, null = unknown). */
export const returnDaysLeft = (order) => {
  const deliveredAt = getDeliveredAt(order)
  if (!deliveredAt) return null
  const dayMs = 24 * 60 * 60 * 1000
  const remaining = deliveredAt + RETURN_WINDOW_DAYS * dayMs - Date.now()
  // floor once expired so an overrun of a few minutes reports -1, not -0.
  return remaining <= 0 ? Math.floor(remaining / dayMs) : Math.ceil(remaining / dayMs)
}

export const isWithinReturnWindow = (order) => {
  const left = returnDaysLeft(order)
  return left === null || left >= 0
}

export const returnsOf = (order) => (Array.isArray(order?.returns) ? order.returns : [])

export const hasActiveReturn = (order) =>
  returnsOf(order).some((ret) => ACTIVE_RETURN_STATUSES.includes(ret?.status))

/** Quantity already tied up in non-rejected/cancelled requests for one order item. */
export const usedReturnQty = (order, index) => {
  let used = 0
  returnsOf(order).forEach((ret) => {
    if (['Rejected', 'Cancelled'].includes(ret?.status)) return
    ;(ret.items || []).forEach((item) => {
      if (Number(item.index) === Number(index)) used += Number(item.quantity) || 0
    })
  })
  return used
}

export const remainingReturnQty = (order, index) => {
  const ordered = Number(order?.items?.[index]?.quantity) || 0
  return Math.max(0, ordered - usedReturnQty(order, index))
}

export const returnableItems = (order) =>
  (order?.items || [])
    .map((item, index) => ({ item, index, remaining: remainingReturnQty(order, index) }))
    .filter((entry) => entry.remaining > 0)

/** Customer-facing eligibility for starting a new request. */
export const canRequestReturn = (order) => {
  if (!order || order.status !== 'Delivered') return false
  if (hasActiveReturn(order)) return false
  if (!isWithinReturnWindow(order)) return false
  return returnableItems(order).length > 0
}

export const returnsHref = (orderId) => `/track/${orderId}`

export const subtotalOfItems = (items = []) =>
  items.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0), 0)

/** True when a fault-reason return on this order already claimed the delivery charge. */
export const deliveryChargeAlreadyRefunded = (order) =>
  returnsOf(order).some(
    (ret) =>
      !['Rejected', 'Cancelled'].includes(ret?.status) &&
      ret?.type !== 'exchange' &&
      ret?.deliveryRefunded === true
  )

/**
 * Suggested refund for an admin when completing a return request. Only a
 * fault-reason return gets the delivery charge, and only once per order.
 */
export const suggestedRefund = (order, ret) => {
  if (!ret) return 0
  if (ret.type === 'exchange') {
    return Math.max(0, Number(ret?.exchange?.weRefund) || 0)
  }
  const itemsTotal = subtotalOfItems(ret.items || [])
  const chargedBefore =
    ret.deliveryRefunded === true &&
    returnsOf(order).some(
      (other) =>
        other?.id !== ret.id &&
        other?.type !== 'exchange' &&
        !['Rejected', 'Cancelled'].includes(other?.status) &&
        other?.deliveryRefunded === true
    )
  const delivery =
    ret.deliveryRefunded === true && !chargedBefore ? Number(order?.deliveryCharge) || 0 : 0
  return itemsTotal + delivery
}

/** Total money actually refunded on completed requests of this order. */
export const completedRefundTotal = (order) =>
  returnsOf(order)
    .filter((ret) => ret?.status === 'Completed')
    .reduce((sum, ret) => {
      if (ret.type === 'exchange') {
        return sum + Math.max(0, Number(ret?.exchange?.weRefund) || 0)
      }
      return sum + Math.max(0, Number(ret?.refund?.amount) || 0)
    }, 0)

export const orderNetTotal = (order) =>
  Math.max(0, (Number(order?.total) || 0) - completedRefundTotal(order))

export const flattenReturns = (orders = []) => {
  const rows = []
  orders.forEach((order) => {
    returnsOf(order).forEach((ret) => {
      rows.push({ order, ret })
    })
  })
  return rows.sort(
    (a, b) =>
      (new Date(b.ret?.requestedAt || b.ret?.updatedAt || 0).getTime() || 0) -
      (new Date(a.ret?.requestedAt || a.ret?.updatedAt || 0).getTime() || 0)
  )
}

export const snapshotReturnItems = (order, requestedItems = []) => {
  const items = Array.isArray(order?.items) ? order.items : []
  const out = []
  requestedItems.forEach((entry) => {
    const index = Number(entry?.index)
    const quantity = Math.max(0, Math.floor(Number(entry?.quantity) || 0))
    if (!Number.isInteger(index) || index < 0 || index >= items.length || quantity <= 0) return
    const source = items[index] || {}
    out.push({
      index,
      id: source.id ?? source.productId ?? '',
      name: source.name || '',
      name_bn: source.name_bn || '',
      price: Number(source.price) || 0,
      quantity,
      unit: source.unit || '',
      size: source.size || '',
      color: source.color || '',
      cartKey: source.cartKey || '',
    })
  })
  return out
}

/**
 * Builds a return record from a request payload. Returns null when the payload
 * has no valid item quantities. Used for the offline/no-cloud fallback and for
 * admin manual returns; the database RPC builds the same shape for customer
 * requests so validation cannot be bypassed from the browser.
 */
export const buildReturnRecord = (order, payload = {}, options = {}) => {
  const items = snapshotReturnItems(order, payload.items || [])
  if (items.length === 0) return null
  const now = new Date().toISOString()
  const type = payload.type === 'exchange' ? 'exchange' : 'return'
  const reason = REASON_MAP[payload.reason] ? payload.reason : 'other'
  const status = options.status || 'Requested'
  const balanced = items.map((item) => {
    // Never request more than the ordered quantity; clamp against earlier requests.
    const maxQty = Math.max(
      0,
      (Number(order?.items?.[item.index]?.quantity) || 0) - usedReturnQty(order, item.index)
    )
    return { ...item, quantity: Math.min(item.quantity, maxQty) }
  })
  const finalItems = balanced.filter((item) => item.quantity > 0)
  if (finalItems.length === 0) return null

  const fault = FAULT_REASONS.includes(reason)
  const deliveryRefunded =
    type === 'return' && fault && !deliveryChargeAlreadyRefunded(order)

  const historyNote =
    options.note ||
    (status === 'Approved'
      ? 'Manual return (phone / WhatsApp)'
      : type === 'exchange'
        ? 'Exchange requested'
        : 'Return requested')

  return {
    id: `R${Date.now()}${Math.floor(Math.random() * 1000)
      .toString()
      .padStart(3, '0')}`,
    type,
    status,
    items: finalItems,
    reason,
    note: String(payload.note || '').trim().slice(0, 1000),
    exchangeNote: String(payload.exchangeNote || '').trim().slice(0, 500),
    photos: (Array.isArray(payload.photos) ? payload.photos : [])
      .filter((photo) => typeof photo === 'string' && photo)
      .slice(0, MAX_RETURN_PHOTOS),
    deliveryRefunded,
    requestedAt: now,
    updatedAt: now,
    history: [{ status, date: now, note: historyNote }],
  }
}

/** Immutable update of one return record inside an order, with a history entry. */
export const applyReturnPatch = (order, returnId, patch = {}, note = '') => {
  const now = new Date().toISOString()
  const returns = returnsOf(order).map((ret) => {
    if (String(ret?.id) !== String(returnId)) return ret
    const next = { ...ret, ...patch, updatedAt: now }
    if (patch.status) {
      next.history = [
        ...(Array.isArray(ret.history) ? ret.history : []),
        { status: patch.status, date: now, note: note || patch.status },
      ]
    }
    return next
  })
  return { ...order, returns }
}
