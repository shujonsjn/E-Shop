// Confirmation-call sweep: dials pending orders that were never called, whose
// retry is due, or whose previous attempt got stuck without a callback.
//
// Vercel Hobby crons only run once a day, so point a free external scheduler
// (cron-job.org) or Supabase pg_cron at this endpoint every 1–2 minutes with
// the same secret:
//   GET/POST /api/call/cron   Authorization: Bearer $CRON_SECRET
// An authenticated admin may also trigger it manually.

import { isCronRequest, sendJson, verifyAdmin } from '../_lib/resellerhub.js'
import { getPublicBaseUrl } from '../_lib/twilio.js'
import { runConfirmCallCron } from '../_lib/confirm-call.js'

export const config = { maxDuration: 60 }

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }

  const allowed = isCronRequest(req) || Boolean(await verifyAdmin(req))
  if (!allowed) {
    return sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      message: 'Cron secret or admin login is required.',
    })
  }

  try {
    const out = await runConfirmCallCron({ baseUrl: getPublicBaseUrl(req) })
    if (!out.ok) {
      return sendJson(res, out.status || 503, {
        ok: false,
        code: out.code || 'cron_failed',
      })
    }
    return sendJson(res, 200, { ok: true, ...out.summary })
  } catch (error) {
    console.error('[call-cron]', error?.message || error)
    return sendJson(res, 500, { ok: false, code: 'server_error' })
  }
}
