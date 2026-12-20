// Shared WhatsApp order-alert message helpers. Used by the server endpoint
// (api/notify/order.js) and by the Admin demo preview so both always match.

export const normalizeWhatsApp = (value) => {
  let digits = String(value || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('880')) return digits
  if (digits.startsWith('0')) return `880${digits.slice(1)}`
  if (digits.length === 10 && digits.startsWith('1')) return `880${digits}`
  return digits
}

export const formatTaka = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  return number.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

export const paymentLabel = (method) => {
  const key = String(method || '').toLowerCase()
  if (key === 'bkash') return 'bKash'
  if (key === 'nagad') return 'Nagad'
  if (key === 'rocket') return 'Rocket'
  if (key === 'card') return 'Card'
  return 'Cash on Delivery'
}

export const addressOf = (data) => {
  const shipping = data?.shippingAddress || {}
  return [shipping.address, shipping.upazila, shipping.district, shipping.division]
    .filter(Boolean)
    .join(', ')
    .trim()
}

export const itemLines = (data) => {
  const items = Array.isArray(data?.items) ? data.items : []
  const lines = items.slice(0, 12).map((item) => {
    const quantity = Math.max(1, Math.round(Number(item.quantity) || 1))
    const variant = [item.size ? `size ${item.size}` : '', item.color ? `colour ${item.color}` : '']
      .filter(Boolean)
      .join(', ')
    const price = Number(item.price) || 0
    return `• ${item.name || 'Product'}${variant ? ` (${variant})` : ''} × ${quantity} — ৳${formatTaka(price * quantity)}`
  })
  if (items.length > 12) lines.push(`• +${items.length - 12} more items`)
  return lines
}

export const buildMessage = (order) => {
  const data = order?.data || {}
  const shipping = data.shippingAddress || {}
  const name = data.fullName || shipping.fullName || data.userName || 'Customer'
  const phone = shipping.phone || data.phone || order.phone || ''
  const items = itemLines(data)
  return [
    `🛒 নতুন অর্ডার #${order.id}`,
    `গ্রাহক: ${name}`,
    `ফোন: ${phone || '—'}`,
    `মোট: ৳${formatTaka(data.total)}`,
    `পেমেন্ট: ${paymentLabel(data.paymentMethod)}`,
    `ঠিকানা: ${addressOf(data) || '—'}`,
    '',
    'পণ্য:',
    ...(items.length > 0 ? items : ['• —']),
  ].join('\n')
}

// Body parameters for an approved Meta WhatsApp template:
// {{1}} order id, {{2}} customer, {{3}} phone, {{4}} total, {{5}} items, {{6}} address.
export const buildTemplateParams = (order) => {
  const data = order?.data || {}
  const shipping = data.shippingAddress || {}
  const name = data.fullName || shipping.fullName || data.userName || 'Customer'
  const phone = shipping.phone || data.phone || order.phone || ''
  return [
    String(order.id),
    name,
    phone || '—',
    formatTaka(data.total),
    itemLines(data).join('\n') || '—',
    addressOf(data) || '—',
  ]
}

export const DEMO_ORDER = {
  id: 'TEST-0001 (ডেমো)',
  status: 'Pending',
  data: {
    fullName: 'ডেমো কাস্টমার',
    total: 1250,
    paymentMethod: 'cod',
    shippingAddress: {
      address: 'বাসা ১২, রোড ৫',
      upazila: 'ধানমন্ডি',
      district: 'ঢাকা',
      division: 'ঢাকা',
      phone: '01700000000',
    },
    items: [
      { name: 'ডেমো প্রোডাক্ট ১', price: 1000, quantity: 1, size: 'M', color: 'কালো' },
      { name: 'ডেমো প্রোডাক্ট ২', price: 250, quantity: 1 },
    ],
  },
}
