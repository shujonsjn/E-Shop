// Twilio call progress callback (initiated / ringing / answered / completed /
// busy / no-answer / failed). Schedules retries for unanswered calls.

import { sendJson } from '../_lib/resellerhub.js'
import { readTwilioParams, validateTwilioSignature } from '../_lib/twilio.js'
import { handleCallStatus } from '../_lib/confirm-call.js'

export const config = { maxDuration: 20 }

const queryOf = (req) => {
  try {
    return Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams)
  } catch {
    return {}
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }
  const params = await readTwilioParams(req)
  if (!validateTwilioSignature(req, params)) {
    return sendJson(res, 403, { ok: false, code: 'forbidden' })
  }
  try {
    const out = await handleCallStatus({ query: queryOf(req), params })
    return sendJson(res, 200, out)
  } catch (error) {
    console.error('[call-status]', error?.message || error)
    return sendJson(res, 200, { ok: false, code: 'server_error' })
  }
}
