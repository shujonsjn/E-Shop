// Serves the Bangla TTS audio played inside the IVR <Gather>.
// Twilio's media fetch carries no webhook signature, so the URL includes our
// own HMAC (generated only when TwiML was built).

import { sendJson } from '../_lib/resellerhub.js'
import { synthesizeAudioResponse } from '../_lib/confirm-call.js'

export const config = { maxDuration: 30 }

const queryOf = (req) => {
  try {
    return Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams)
  } catch {
    return {}
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }
  const query = queryOf(req)
  try {
    const out = await synthesizeAudioResponse({
      scope: String(query.scope || ''),
      id: String(query.id || ''),
      kind: String(query.k || ''),
      v: String(query.v || ''),
      sig: String(query.sig || ''),
    })
    if (!out.ok) {
      return sendJson(res, out.status || 500, { ok: false, code: out.code || 'audio_error' })
    }
    res.statusCode = 200
    res.setHeader('Content-Type', 'audio/mpeg')
    res.setHeader('Content-Length', String(out.audio.length))
    // Greeting audio for one order never changes while the call is live.
    res.setHeader('Cache-Control', 'private, max-age=3600')
    res.end(req.method === 'HEAD' ? undefined : out.audio)
  } catch (error) {
    console.error('[call-audio]', error?.message || error)
    return sendJson(res, 500, { ok: false, code: 'server_error' })
  }
}
