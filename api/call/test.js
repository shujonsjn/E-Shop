// Admin-only: capability check + test call for the Twilio IVR setup.
//   GET  /api/call/test             → which env values are present (never the secrets)
//   POST /api/call/test { to }      → place a test call that reads the menu

import { readJsonBody, sendJson, verifyAdmin } from '../_lib/resellerhub.js'
import { getPublicBaseUrl } from '../_lib/twilio.js'
import { getCallCapabilities, testConfirmCall } from '../_lib/confirm-call.js'

export const config = { maxDuration: 30 }

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }
  const admin = await verifyAdmin(req)
  if (!admin) return sendJson(res, 401, { ok: false, code: 'unauthorized' })

  try {
    if (req.method === 'GET') {
      const info = await getCallCapabilities()
      return sendJson(res, 200, info)
    }
    const body = await readJsonBody(req)
    const to = String(body.to || '').trim()
    if (!to) return sendJson(res, 400, { ok: false, code: 'bad_request' })
    const out = await testConfirmCall({ to, baseUrl: getPublicBaseUrl(req) })
    const status = out.ok
      ? 200
      : out.code === 'bad_phone'
        ? 400
        : ['not_configured', 'public_url_missing'].includes(out.code)
          ? 503
          : 502
    return sendJson(res, status, out)
  } catch (error) {
    console.error('[call-test]', error?.message || error)
    return sendJson(res, 500, { ok: false, code: 'server_error' })
  }
}
