// Daily Facebook Page queue top-up (Vercel Cron).
//
// Meta publishes scheduled posts itself, so this job only:
//   1. reconciles queue statuses with elapsed time,
//   2. tops up empty slots when auto-fill is enabled,
//   3. schedules new posts on the Page via the Graph API.
//
// Hobby plan crons run once a day; 00:00 UTC is 06:00 in Dhaka, well before
// the first posting slot at 11:00 Dhaka.

import { isCronRequest, sendJson } from '../_lib/resellerhub.js'
import { runSocialCron } from '../_lib/social.js'

export const config = { maxDuration: 60 }

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, message: 'Method not allowed' })
  }
  if (!isCronRequest(req)) {
    return sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      message: 'Cron secret is required.',
    })
  }

  try {
    const out = await runSocialCron()
    if (!out.ok) {
      return sendJson(res, out.status || 500, {
        ok: false,
        code: out.code || 'cron_failed',
        message: out.message || 'Social cron failed.',
      })
    }
    return sendJson(res, 200, { ok: true, ...out.summary })
  } catch (error) {
    console.error('[social-cron]', error?.message || error)
    return sendJson(res, 500, {
      ok: false,
      code: 'server_error',
      message: 'Unexpected server error.',
    })
  }
}
