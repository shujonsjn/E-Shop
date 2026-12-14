import {
  canPersistSupplierStatus,
  forwardSupplierOrder,
  getOrderByPhone,
  readProductsStore,
  readJsonBody,
  sendJson,
  updateOrderSupplier,
  verifyAdmin,
} from '../_lib/resellerhub.js'

const addressOf = (order) => {
  const shipping = order?.shippingAddress || {}
  return [shipping.address, shipping.upazila, shipping.district, shipping.division]
    .filter(Boolean)
    .join(', ')
    .trim()
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, message: 'Method not allowed' })
  }

  const body = await readJsonBody(req)
  const orderId = Number(String(body.orderId || '').replace(/\D/g, ''))
  const phone = String(body.phone || '').trim()
  if (!Number.isFinite(orderId) || orderId <= 0 || !phone) {
    return sendJson(res, 400, {
      ok: false,
      code: 'bad_request',
      message: 'orderId and phone are required.',
    })
  }

  const orderResult = await getOrderByPhone(orderId, phone)
  if (!orderResult.ok) {
    return sendJson(res, 502, {
      ok: false,
      code: orderResult.code || 'order_lookup_failed',
      message: 'Could not verify the order in the cloud.',
    })
  }
  if (!orderResult.order) {
    return sendJson(res, 404, { ok: false, code: 'not_found', message: 'Order not found.' })
  }

  const order = orderResult.order
  const data = order.data || {}
  if (data.supplierOrder?.status === 'placed') {
    return sendJson(res, 200, {
      ok: true,
      alreadyForwarded: true,
      supplierOrder: data.supplierOrder,
    })
  }

  const admin = body.admin ? await verifyAdmin(req) : null
  if (body.admin && !admin) {
    return sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      message: 'Admin login is required for this action.',
    })
  }

  // COD orders are forwarded immediately. Prepaid orders wait until the admin
  // has verified the payment and presses the manual forward button.
  if (String(data.paymentMethod || '').toLowerCase() !== 'cod' && !admin) {
    return sendJson(res, 200, {
      ok: false,
      code: 'prepaid_waiting',
      message: 'Prepaid orders are forwarded after payment verification.',
    })
  }

  // An automatic forward must be recorded in the cloud, otherwise the admin
  // cannot see it and might send the same order to the supplier twice. When the
  // one-time SQL (supabase/order-supplier.sql) has not been run yet, remember
  // the order locally and let the admin forward it from Admin -> অর্ডার.
  if (!admin) {
    const persistence = await canPersistSupplierStatus()
    if (!persistence.ok) {
      return sendJson(res, 200, {
        ok: false,
        code: 'sync_not_ready',
        message:
          persistence.code === 'rpc_missing'
            ? 'supabase/order-supplier.sql এখনো চালানো হয়নি, তাই অটো ফরওয়ার্ড বন্ধ রাখা হয়েছে।'
            : 'সাপ্লায়ার স্ট্যাটাস এখন ক্লাউডে সেভ করা যাচ্ছে না।',
      })
    }
  }

  const items = Array.isArray(data.items) ? data.items : []
  if (items.length === 0) {
    return sendJson(res, 400, {
      ok: false,
      code: 'empty_order',
      message: 'This order has no items.',
    })
  }

  const productsResult = await readProductsStore(false)
  const products = Array.isArray(productsResult.products) ? productsResult.products : []
  const byId = new Map(products.map((product) => [String(product.id), product]))
  const bySlug = new Map(
    products.filter((product) => product.slug).map((product) => [String(product.slug), product])
  )

  const supplierItems = []
  const variantNotes = []
  const missing = []
  for (const item of items) {
    const product = byId.get(String(item.id)) || bySlug.get(String(item.slug || '')) || null
    const supplierId = String(item.supplierId || product?.supplierId || '').trim()
    if (!supplierId) {
      missing.push(item.name || item.id)
      continue
    }
    const qty = Math.max(1, Math.round(Number(item.quantity) || 1))
    supplierItems.push({
      productId: supplierId,
      qty,
    })
    // The supplier order API only accepts productId + qty per line, so the
    // customer's chosen size/colour travels in the order note instead.
    const variant = [
      item.size ? `size ${item.size}` : '',
      item.color ? `colour ${item.color}` : '',
    ]
      .filter(Boolean)
      .join(', ')
    if (variant) {
      variantNotes.push(`${item.name || `#${supplierId}`} — ${variant} ×${qty}`)
    }
  }

  if (missing.length > 0) {
    return sendJson(res, 200, {
      ok: false,
      code: 'mixed_order',
      message:
        'This order contains products that do not come from ResellerHub. Please place the supplier part manually.',
      missing,
    })
  }

  const shipping = data.shippingAddress || {}
  const noteParts = []
  if (data.orderNotes) noteParts.push(String(data.orderNotes))
  if (variantNotes.length > 0) noteParts.push(`Variant — ${variantNotes.join('; ')}`)
  const note = noteParts.join(' | ').slice(0, 600)
  const payload = {
    customer: shipping.fullName || data.fullName || data.userName || 'Customer',
    phone: shipping.phone || data.phone || phone,
    address: addressOf(data) || shipping.address || '',
    shippingMethod: /dhaka/i.test(String(shipping.district || '')) ? 'inside' : 'outside',
    externalOrderId: `kinile-${order.id}`,
    items: supplierItems,
    ...(note ? { note } : {}),
  }

  const result = await forwardSupplierOrder(payload)
  const at = new Date().toISOString()

  if (!result.ok || result.data?.ok === false || result.data?.success === false) {
    const failure = {
      status: 'failed',
      at,
      externalOrderId: payload.externalOrderId,
      message: result.message || result.data?.message || 'Supplier rejected the order.',
      response: result.data || null,
    }
    const persistedFailure = await updateOrderSupplier(
      order.id,
      { ...data, id: order.id, supplierOrder: failure },
      phone
    )
    return sendJson(res, 502, {
      ok: false,
      code: result.code || 'supplier_rejected',
      message: failure.message,
      supplierOrder: failure,
      cloudUpdated: Boolean(persistedFailure.ok),
    })
  }

  const supplierOrder = {
    status: 'placed',
    at,
    externalOrderId: payload.externalOrderId,
    reference:
      result.data?.order?.id ||
      result.data?.order_id ||
      result.data?.id ||
      result.data?.data?.id ||
      null,
    itemCount: supplierItems.length,
    response: result.data || null,
  }

  const persisted = await updateOrderSupplier(
    order.id,
    { ...data, id: order.id, supplierOrder },
    phone
  )

  return sendJson(res, 200, {
    ok: true,
    supplierOrder,
    cloudUpdated: Boolean(persisted.ok),
    cloudWrite: persisted.via || persisted.code || null,
  })
}
