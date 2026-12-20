// New-order WhatsApp alerts.
//
// The storefront calls this endpoint once after an order is saved in Supabase.
// The endpoint verifies the order with its id + phone (the same public RPC the
// customer uses for tracking), then sends a WhatsApp message to the shop owner.
//
// Providers (server-side only — never prefix these with VITE_):
//   Meta WhatsApp Cloud API:
//     WHATSAPP_CLOUD_TOKEN, WHATSAPP_PHONE_NUMBER_ID
//     optional WHATSAPP_TEMPLATE_NAME + WHATSAPP_TEMPLATE_LANG
//   CallMeBot (quick personal WhatsApp notifications):
//     CALLMEBOT_API_KEY
// Recipient:
//   WHATSAPP_ORDER_TO (optional; defaults to Admin -> Site Content WhatsApp number)
//
// A missing provider is reported as 503 but never blocks checkout: the browser
// calls this endpoint in the background and ignores failures.

import {
  getOrderByPhone,
  getSupabaseConfig,
  readJsonBody,
  sendJson,
} from '../_lib/resellerhub.js'

const env = (name) => String(process.env[name] || '').trim()

const fetchWithTimeout = async (url, options = {}, timeoutMs = 20000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

const normalizeWhatsApp = (value) => {
  let digits = String(value || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('880')) return digits
  if (digits.startsWith('0')) return `880${digits.slice(1)}`
  if (digits.length === 10 && digits.startsWith('1')) return `880${digits}`
  return digits
}

const formatTaka = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  return number.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

const paymentLabel = (method) => {
  const key = String(method || '').toLowerCase()
  if (key === 'bkash') return 'bKash'
  if (key === 'nagad') return 'Nagad'
  if (key === 'rocket') return 'Rocket'
  if (key === 'card') return 'Card'
  return 'Cash on Delivery'
}

const addressOf = (data) => {
  const shipping = data?.shippingAddress || {}
  return [shipping.address, shipping.upazila, shipping.district, shipping.division]
    .filter(Boolean)
    .join(', ')
    .trim()
}

const itemLines = (data) => {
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

const buildMessage = (order) => {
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

const readPublicSettings = async () => {
  const { url, anonKey } = getSupabaseConfig()
  if (!url || !anonKey) return null
  try {
    const response = await fetchWithTimeout(
      `${url}/rest/v1/store_public?key=eq.settings&select=value`,
      {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          Accept: 'application/json',
        },
      }
    )
    if (!response.ok) return null
    const rows = await response.json()
    const value = rows?.[0]?.value
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

const resolveRecipient = async () => {
  const configured = normalizeWhatsApp(env('WHATSAPP_ORDER_TO'))
  if (configured) return configured
  const settings = await readPublicSettings()
  return normalizeWhatsApp(
    settings?.whatsappNumber || settings?.callOrderNumber || settings?.sitePhone
  )
}

const markOrderNotified = async (order) => {
  const { url, serviceKey } = getSupabaseConfig()
  if (!url || !serviceKey) return false
  try {
    const response = await fetchWithTimeout(
      `${url}/rest/v1/orders?id=eq.${encodeURIComponent(order.id)}`,
      {
        method: 'PATCH',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          data: { ...(order.data || {}), whatsappNotifiedAt: new Date().toISOString() },
        }),
      }
    )
    return response.ok
  } catch {
    return false
  }
}

const sendViaCloudApi = async ({ to, message, order, data }) => {
  const token = env('WHATSAPP_CLOUD_TOKEN') || env('WHATSAPP_TOKEN')
  const phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID')
  if (!token || !phoneNumberId) return null

  const template = env('WHATSAPP_TEMPLATE_NAME')
  const language = env('WHATSAPP_TEMPLATE_LANG') || 'bn'
  const shipping = data?.shippingAddress || {}
  const name = data.fullName || shipping.fullName || data.userName || 'Customer'
  const phone = shipping.phone || data.phone || order.phone || ''
  const items = itemLines(data).join('\n')

  const payload = template
    ? {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: template,
          language: { code: language },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: String(order.id) },
                { type: 'text', text: name },
                { type: 'text', text: phone || '—' },
                { type: 'text', text: formatTaka(data.total) },
                { type: 'text', text: items || '—' },
                { type: 'text', text: addressOf(data) || '—' },
              ],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { preview_url: false, body: message },
      }

  try {
    const response = await fetchWithTimeout(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      }
    )
    if (!response.ok) {
      console.warn(`[whatsapp] Cloud API returned HTTP ${response.status}`)
      return { ok: false, code: 'whatsapp_api_error' }
    }
    return { ok: true, provider: 'cloud_api' }
  } catch {
    return { ok: false, code: 'whatsapp_network_error' }
  }
}

const sendViaCallMeBot = async ({ to, message }) => {
  const apiKey = env('CALLMEBOT_API_KEY')
  if (!apiKey) return null
  try {
    const query = new URLSearchParams({
      phone: `+${to}`,
      text: message,
      apikey: apiKey,
    })
    const response = await fetchWithTimeout(`https://api.callmebot.com/whatsapp.php?${query}`)
    if (!response.ok) {
      console.warn(`[whatsapp] CallMeBot returned HTTP ${response.status}`)
      return { ok: false, code: 'whatsapp_api_error' }
    }
    return { ok: true, provider: 'callmebot' }
  } catch {
    return { ok: false, code: 'whatsapp_network_error' }
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }

  const body = await readJsonBody(req)
  const orderId = Number(String(body.orderId || '').replace(/\D/g, ''))
  const phone = String(body.phone || '').trim()
  if (!Number.isFinite(orderId) || orderId <= 0 || !phone) {
    return sendJson(res, 400, { ok: false, code: 'bad_request' })
  }

  // The same id + phone proof used by the customer's Track Order page. The
  // endpoint never returns the order data; it only sends the owner alert.
  const orderResult = await getOrderByPhone(orderId, phone)
  if (!orderResult.ok) {
    return sendJson(res, 502, { ok: false, code: orderResult.code || 'order_lookup_failed' })
  }
  if (!orderResult.order) {
    return sendJson(res, 404, { ok: false, code: 'not_found' })
  }

  const order = orderResult.order
  const data = order.data || {}
  if (data.whatsappNotifiedAt) {
    return sendJson(res, 200, { ok: true, alreadyNotified: true })
  }

  const to = await resolveRecipient()
  if (!to) {
    return sendJson(res, 503, { ok: false, code: 'recipient_missing' })
  }

  const message = buildMessage(order)
  const cloud = await sendViaCloudApi({ to, message, order, data })
  if (cloud) {
    if (!cloud.ok) return sendJson(res, 502, cloud)
    await markOrderNotified(order)
    return sendJson(res, 200, cloud)
  }

  const callMeBot = await sendViaCallMeBot({ to, message })
  if (callMeBot) {
    if (!callMeBot.ok) return sendJson(res, 502, callMeBot)
    await markOrderNotified(order)
    return sendJson(res, 200, callMeBot)
  }

  return sendJson(res, 503, { ok: false, code: 'not_configured' })
}
