// Admin API for the Facebook Page auto-posting queue.
//
// All actions require an authenticated Supabase admin (Bearer access token).
// The Graph API token stays server-side in META_PAGE_ACCESS_TOKEN.

import {
  readJsonBody,
  sendJson,
  verifyAdmin,
} from '../_lib/resellerhub.js'
import {
  deleteSocialPost,
  deleteSocialPosts,
  generateSocialPosts,
  loadSocialStateForClient,
  publishSocialPostNow,
  saveSocialSettings,
  serializeSocialState,
  syncSocialSchedule,
  testSocialConnection,
  updateSocialPost,
} from '../_lib/social.js'

export const config = { maxDuration: 60 }

const ACTIONS = {
  'save-settings': saveSocialSettings,
  generate: generateSocialPosts,
  'sync-schedule': syncSocialSchedule,
  'update-post': updateSocialPost,
  'delete-post': deleteSocialPost,
  'delete-posts': deleteSocialPosts,
  'post-now': publishSocialPostNow,
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, message: 'Method not allowed' })
  }

  const admin = await verifyAdmin(req)
  if (!admin) {
    return sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      message: 'Admin login is required.',
    })
  }

  try {
    if (req.method === 'GET') {
      const loaded = await loadSocialStateForClient()
      if (!loaded.ok) {
        return sendJson(res, loaded.status || 503, {
          ok: false,
          code: loaded.code || 'load_failed',
          message: loaded.message || 'Could not load the social queue.',
        })
      }
      return sendJson(res, 200, {
        ok: true,
        ...serializeSocialState(loaded.state),
      })
    }

    const body = await readJsonBody(req)
    const action = String(body.action || '').trim()

    if (action === 'test-connection') {
      const tested = await testSocialConnection()
      if (!tested.ok) {
        return sendJson(res, tested.status || 502, {
          ok: false,
          code: tested.code || 'meta_error',
          message: tested.message || 'Could not reach the Facebook Page.',
        })
      }
      return sendJson(res, 200, { ok: true, page: tested.page })
    }

    const run = ACTIONS[action]
    if (!run) {
      return sendJson(res, 400, {
        ok: false,
        code: 'unknown_action',
        message: 'Unknown action.',
      })
    }

    const out = await run(body)
    if (!out.ok) {
      return sendJson(res, out.status || 400, {
        ok: false,
        code: out.code || 'error',
        message: out.message || 'Action failed.',
      })
    }

    return sendJson(res, 200, {
      ok: true,
      result: out.result || { ok: true },
      ...serializeSocialState(out.state),
    })
  } catch (error) {
    console.error('[social-posts]', error?.message || error)
    return sendJson(res, 500, {
      ok: false,
      code: 'server_error',
      message: 'Unexpected server error. Please try again.',
    })
  }
}
