// New-order alerts (WhatsApp and/or Telegram).
//
// The storefront calls this endpoint once after an order is saved in Supabase.
// The endpoint verifies the order with its id + phone (the same public RPC the
// customer uses for tracking), then sends a message to the shop owner through
// every configured channel.
//
// Providers (server-side only — never prefix these with VITE_):
//   Telegram Bot API (free):
//     TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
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
  verifyAdmin,
} from '../_lib/resellerhub.js'
import {
  buildMessage,
  buildTemplateParams,
  DEMO_ORDER,
  normalizeWhatsApp,
} from '../../shared/whatsapp-message.js'
import { handleCallEndpoint } from '../_lib/confirm-call.js'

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

const hasWhatsAppProvider = () =>
  Boolean(
    env('CALLMEBOT_API_KEY') ||
      ((env('WHATSAPP_CLOUD_TOKEN') || env('WHATSAPP_TOKEN')) &&
        env('WHATSAPP_PHONE_NUMBER_ID'))
  )

const markOrderNotified = async (order, channels = []) => {
  const { url, serviceKey } = getSupabaseConfig()
  if (!url || !serviceKey) return false
  const now = new Date().toISOString()
  const data = {
    ...(order.data || {}),
    orderNotifiedAt: now,
  }
  if (channels.includes('telegram')) data.telegramNotifiedAt = now
  if (channels.includes('whatsapp')) data.whatsappNotifiedAt = now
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
        body: JSON.stringify({ data }),
      }
    )
    return response.ok
  } catch {
    return false
  }
}

const classifyTelegramError = (status, result) => {
  const description = String(result?.description || result?.message || '').toLowerCase()
  if (
    status === 401 ||
    status === 404 ||
    description.includes('unauthorized') ||
    description.includes('token')
  ) {
    return 'telegram_unauthorized'
  }
  if (
    status === 403 ||
    description.includes('chat not found') ||
    description.includes('chat_id') ||
    description.includes('chat id') ||
    description.includes('bot was blocked') ||
    description.includes('initiate conversation') ||
    description.includes('user is deactivated')
  ) {
    return 'telegram_chat_unavailable'
  }
  if (status === 409 || description.includes('terminated by other')) {
    return 'telegram_conflict'
  }
  return 'telegram_api_error'
}

const sendViaTelegram = async ({ message }) => {
  // TELEGRAM_BOT_TOKEN is canonical. KINILEORDER_BOT is accepted as a fallback
  // because Vercel cannot rename an environment variable after creation.
  const token = env('TELEGRAM_BOT_TOKEN') || env('KINILEORDER_BOT')
  const chatId = env('TELEGRAM_CHAT_ID') || env('TELEGRAM_ORDER_CHAT_ID')
  if (!token || !chatId) return null
  try {
    const response = await fetchWithTimeout(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: String(message || '').slice(0, 4096),
          disable_web_page_preview: true,
        }),
      }
    )
    if (!response.ok) {
      const errorBody = await response.json().catch(() => null)
      const code = classifyTelegramError(response.status, errorBody)
      console.warn(`[telegram] Bot API returned HTTP ${response.status} (${code})`)
      return { ok: false, code }
    }
    const result = await response.json().catch(() => null)
    if (result && result.ok === false) {
      const code = classifyTelegramError(response.status, result)
      console.warn(`[telegram] Bot API rejected the message (${code})`)
      return { ok: false, code }
    }
    return { ok: true, provider: 'telegram' }
  } catch {
    return { ok: false, code: 'telegram_network_error' }
  }
}

const sendViaCloudApi = async ({ to, message, order, data, useTemplate = true }) => {
  const token = env('WHATSAPP_CLOUD_TOKEN') || env('WHATSAPP_TOKEN')
  const phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID')
  if (!token || !phoneNumberId) return null

  const template = useTemplate ? env('WHATSAPP_TEMPLATE_NAME') : ''
  const language = env('WHATSAPP_TEMPLATE_LANG') || 'bn'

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
              parameters: buildTemplateParams(order).map((text) => ({ type: 'text', text })),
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

// Tries every configured channel independently. The returned array only
// contains channels that were actually configured (attempted).
const deliverAlert = async ({ message, order, data, whatsappTo, useTemplate = true }) => {
  const attempts = []
  const telegram = await sendViaTelegram({ message })
  if (telegram) attempts.push({ channel: 'telegram', ...telegram })
  if (whatsappTo) {
    const cloud = await sendViaCloudApi({ to: whatsappTo, message, order, data, useTemplate })
    if (cloud) {
      attempts.push({ channel: 'whatsapp', ...cloud })
    } else {
      const callMeBot = await sendViaCallMeBot({ to: whatsappTo, message })
      if (callMeBot) attempts.push({ channel: 'whatsapp', ...callMeBot })
    }
  }
  return attempts
}

const RETURN_TYPE_TEXT = { return: 'রিটার্ন', exchange: 'এক্সচেঞ্জ' }
const RETURN_REASON_TEXT = {
  damaged: 'পণ্য ভাঙা / ক্ষতিগ্রস্ত',
  wrong: 'ভুল পণ্য এসেছে',
  change_of_mind: 'মন পরিবর্তন',
  other: 'অন্য কারণ',
}

const buildReturnMessage = (order, ret) => {
  const d = order.data || {}
  const address = d.shippingAddress || {}
  const customer = address.fullName || 'কাস্টমার'
  const phone = address.phone || order.phone || ''
  const items = (ret.items || [])
    .map((item) => `• ${item.name || 'পণ্য'} × ${item.quantity}`)
    .join('\n')
  const lines = [
    `🔁 নতুন ${RETURN_TYPE_TEXT[ret.type] || 'রিটার্ন'} অনুরোধ`,
    `অর্ডার: #${order.id}`,
    `কাস্টমার: ${customer}`,
  ]
  if (phone) lines.push(`ফোন: ${phone}`)
  lines.push('', items, '', `কারণ: ${RETURN_REASON_TEXT[ret.reason] || ret.reason || '—'}`)
  if (ret.type === 'exchange' && ret.exchangeNote) {
    lines.push(`চেয়েছেন: ${ret.exchangeNote}`)
  }
  if (ret.note) lines.push(`নোট: ${ret.note}`)
  if (Array.isArray(ret.photos) && ret.photos.length > 0) {
    lines.push(`ছবি: ${ret.photos.length}টি`)
  }
  lines.push('', 'Admin → রিটার্ন পেজ থেকে দেখুন ও অনুমোদন দিন।')
  return lines.join('\n')
}

const resultBody = (attempts, extra = {}) => {
  const successes = attempts.filter((item) => item.ok)
  const failures = attempts.filter((item) => !item.ok)
  if (successes.length > 0) {
    const providers = successes.map((item) => item.provider || item.channel)
    return {
      status: 200,
      successes,
      body: {
        ok: true,
        provider: providers[0],
        providers,
        ...(failures.length > 0 ? { partial: true } : {}),
        ...extra,
      },
    }
  }
  return {
    status: 502,
    successes,
    body: {
      ok: false,
      code: failures[0]?.code || 'notify_failed',
      ...extra,
    },
  }
}

export default async function handler(req, res) {
  // Order confirmation calls (Twilio IVR) share this function to stay inside
  // Vercel Hobby's 12-serverless-function limit. Selected with ?call=<action>.
  let callAction = ''
  try {
    callAction = new URL(req.url || '/', 'http://localhost').searchParams.get('call') || ''
  } catch {
    callAction = ''
  }
  if (callAction) return handleCallEndpoint(req, res, callAction)

  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }

  const body = await readJsonBody(req)

  // Admin-only demo alert: sends the exact sample message through the same
  // provider path without needing or touching a real order.
  if (body?.test === true) {
    const admin = await verifyAdmin(req)
    if (!admin) {
      return sendJson(res, 403, { ok: false, code: 'forbidden', test: true })
    }
    let to = ''
    if (String(body.to || '').trim()) {
      to = normalizeWhatsApp(body.to)
      if (!to || to.length < 8 || to.length > 15) {
        return sendJson(res, 400, { ok: false, code: 'bad_recipient', test: true })
      }
    } else {
      to = await resolveRecipient()
    }
    const message = buildMessage(DEMO_ORDER)
    const attempts = await deliverAlert({
      message,
      order: DEMO_ORDER,
      data: DEMO_ORDER.data,
      whatsappTo: to,
    })
    if (attempts.length === 0) {
      return sendJson(res, 503, {
        ok: false,
        code: hasWhatsAppProvider() && !to ? 'recipient_missing' : 'not_configured',
        test: true,
      })
    }
    const result = resultBody(attempts, { test: true })
    return sendJson(res, result.status, result.body)
  }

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

  // Return / exchange requests share this endpoint (and reuse the verified
  // order) to stay within the serverless function limit. They send a plain text
  // alert instead of the new-order template and never mark the order notified.
  if (body?.event === 'return') {
    const returnId = String(body.returnId || '')
    const ret = (Array.isArray(data.returns) ? data.returns : []).find(
      (entry) => String(entry?.id || '') === returnId
    )
    if (!ret) {
      return sendJson(res, 404, { ok: false, code: 'return_not_found' })
    }
    const to = await resolveRecipient()
    const message = buildReturnMessage(order, ret)
    const attempts = await deliverAlert({
      message,
      order,
      data,
      whatsappTo: to,
      useTemplate: false,
    })
    if (attempts.length === 0) {
      if (hasWhatsAppProvider() && !to) {
        return sendJson(res, 503, { ok: false, code: 'recipient_missing' })
      }
      return sendJson(res, 503, { ok: false, code: 'not_configured' })
    }
    const result = resultBody(attempts, { event: 'return', returnId: ret.id })
    return sendJson(res, result.status, result.body)
  }

  if (data.orderNotifiedAt || data.whatsappNotifiedAt || data.telegramNotifiedAt) {
    return sendJson(res, 200, { ok: true, alreadyNotified: true })
  }

  const to = await resolveRecipient()
  const message = buildMessage(order)
  const attempts = await deliverAlert({
    message,
    order,
    data,
    whatsappTo: to,
  })
  if (attempts.length === 0) {
    if (hasWhatsAppProvider() && !to) {
      return sendJson(res, 503, { ok: false, code: 'recipient_missing' })
    }
    return sendJson(res, 503, { ok: false, code: 'not_configured' })
  }

  const result = resultBody(attempts)
  if (result.successes.length > 0) {
    await markOrderNotified(
      order,
      result.successes.map((item) => item.channel)
    )
  }
  return sendJson(res, result.status, result.body)
}
