// Places the order confirmation call (Twilio IVR).
//
// Two callers:
//   - The storefront right after an order is saved:
//       POST { orderId, phone }            (order id + phone proves ownership)
//   - The admin panel "এখন কল করুন" button:
//       POST { orderId, manual: true } + Authorization: Bearer <admin token>
//
// Never throws at the caller: a skipped or failed call must not block checkout.

import { readJsonBody, sendJson, verifyAdmin } from '../_lib/resellerhub.js'
import { getPublicBaseUrl } from '../_lib/twilio.js'
import { kickoffOrderCall, manualOrderCall } from '../_lib/confirm-call.js'

export const config = { maxDuration: 30 }

// Expected no-ops (disabled, outside the call window, retry not due yet, …)
// are reported as 200 so the browser console stays clean.
const BENIGN = new Set([
  'disabled',
  'outside_window',
  'not_due',
  'exhausted',
  'in_progress',
  'already_resolved',
])

const httpStatus = (out) => {
  if (out.ok) return 200
  if (BENIGN.has(out.code)) return 200
  if (out.code === 'not_found') return 404
  if (['bad_request', 'bad_phone', 'not_pending'].includes(out.code)) return 400
  if (['forbidden'].includes(out.code)) return 403
  if (
    ['not_configured', 'twilio_not_configured', 'settings_unavailable', 'service_role_missing', 'lookup_failed'].includes(
      out.code
    )
  ) {
    return 503
  }
  return 502
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }

  try {
    const body = await readJsonBody(req)
    const orderId = Number(String(body.orderId || '').replace(/\D/g, ''))
    if (!Number.isFinite(orderId) || orderId <= 0) {
      return sendJson(res, 400, { ok: false, code: 'bad_request' })
    }
    const baseUrl = getPublicBaseUrl(req)

    if (body.manual === true) {
      const admin = await verifyAdmin(req)
      if (!admin) return sendJson(res, 403, { ok: false, code: 'forbidden' })
      const out = await manualOrderCall({ orderId, baseUrl })
      return sendJson(res, httpStatus(out), out)
    }

    const phone = String(body.phone || '').trim()
    if (!phone) return sendJson(res, 400, { ok: false, code: 'bad_request' })
    const out = await kickoffOrderCall({ orderId, phone, baseUrl })
    return sendJson(res, httpStatus(out), out)
  } catch (error) {
    console.error('[call-order]', error?.message || error)
    return sendJson(res, 500, { ok: false, code: 'server_error' })
  }
}
