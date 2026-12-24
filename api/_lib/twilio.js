// Server-only Twilio Voice + text-to-speech helpers for the order confirmation
// IVR. Secrets stay in environment variables and are never returned to browsers.
//
// Required env:
//   TWILIO_ACCOUNT_SID     Twilio Account SID
//   TWILIO_AUTH_TOKEN      Twilio Auth Token (also signs webhooks and audio URLs)
//   TWILIO_FROM_NUMBER     A Twilio number (or verified caller id) in +E.164 form
//   PUBLIC_BASE_URL        https://kinile.com (optional on Vercel; derived from
//                          the request host when omitted)
// Optional env:
//   TWILIO_VALIDATE_SIGNATURE=false   skip X-Twilio-Signature checks (debug only)
//   GOOGLE_TTS_API_KEY     Google Cloud Text-to-Speech key (bn-IN Bangla voice)
//   GOOGLE_TTS_VOICE       defaults to bn-IN-Standard-A
//   GOOGLE_TTS_LANGUAGE    defaults to bn-IN
//   ELEVENLABS_API_KEY     ElevenLabs key (Bangla via eleven_multilingual_v2)
//   ELEVENLABS_VOICE_ID    defaults to the standard multilingual voice
//   ELEVENLABS_MODEL_ID    defaults to eleven_multilingual_v2

import crypto from 'node:crypto'
import { normalizePhoneE164 } from '../../shared/confirm-call.js'

const env = (name) => String(process.env[name] || '').trim()

const fetchWithTimeout = async (url, options = {}, timeoutMs = 15000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export const getTwilioConfig = () => {
  const accountSid = env('TWILIO_ACCOUNT_SID')
  const authToken = env('TWILIO_AUTH_TOKEN')
  const fromNumber = normalizePhoneE164(env('TWILIO_FROM_NUMBER'))
  const validateSignature = env('TWILIO_VALIDATE_SIGNATURE').toLowerCase() !== 'false'
  return {
    accountSid,
    authToken,
    fromNumber,
    validateSignature,
    configured: Boolean(accountSid && authToken && fromNumber),
  }
}

export const getTtsConfig = () => {
  const googleKey = env('GOOGLE_TTS_API_KEY')
  if (googleKey) {
    return {
      provider: 'google',
      key: googleKey,
      voice: env('GOOGLE_TTS_VOICE') || 'bn-IN-Standard-A',
      language: env('GOOGLE_TTS_LANGUAGE') || 'bn-IN',
    }
  }
  const elevenKey = env('ELEVENLABS_API_KEY')
  if (elevenKey) {
    return {
      provider: 'elevenlabs',
      key: elevenKey,
      voice: env('ELEVENLABS_VOICE_ID') || '21m00Tcm4TlvDq8ikWAM',
      model: env('ELEVENLABS_MODEL_ID') || 'eleven_multilingual_v2',
    }
  }
  return { provider: '', key: '' }
}

export const getPublicBaseUrl = (req) => {
  const configured = env('PUBLIC_BASE_URL').replace(/\/+$/, '')
  if (configured) return configured
  const proto =
    String(req?.headers?.['x-forwarded-proto'] || 'https')
      .split(',')[0]
      .trim() || 'https'
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '')
    .split(',')[0]
    .trim()
  return host ? `${proto}://${host}` : ''
}

export const maskPhone = (value) => {
  const text = String(value || '')
  if (text.length <= 6) return text ? '••••' : ''
  return `${text.slice(0, 3)}••••${text.slice(-3)}`
}

/* ------------------------------------------------------------- Twilio REST */

export const createTwilioCall = async ({ to, url, statusCallback, timeout = 25 }) => {
  const config = getTwilioConfig()
  if (!config.configured) {
    return {
      ok: false,
      code: 'twilio_not_configured',
      message:
        'Twilio সেট করা হয়নি। TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN ও TWILIO_FROM_NUMBER যোগ করুন।',
    }
  }
  const body = new URLSearchParams({
    To: to,
    From: config.fromNumber,
    Url: url,
    Method: 'POST',
    Timeout: String(timeout),
  })
  if (statusCallback) {
    body.set('StatusCallback', statusCallback)
    body.set('StatusCallbackMethod', 'POST')
    body.set('StatusCallbackEvent', 'initiated ringing answered completed')
  }
  try {
    const response = await fetchWithTimeout(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Calls.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
      }
    )
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      // Never echo the auth token or full request back to the UI.
      const message = String(data?.message || `Twilio HTTP ${response.status}`)
        .split(config.authToken)
        .join('[redacted]')
        .slice(0, 300)
      return {
        ok: false,
        code: `twilio_${data?.code || response.status}`,
        httpStatus: response.status,
        twilioCode: Number(data?.code) || null,
        message,
      }
    }
    return {
      ok: true,
      callSid: String(data?.sid || ''),
      status: String(data?.status || 'queued'),
    }
  } catch (error) {
    return {
      ok: false,
      code: 'twilio_network_error',
      message:
        error?.name === 'AbortError'
          ? 'Twilio request timed out.'
          : 'Could not reach Twilio.',
    }
  }
}

/* -------------------------------------------- Twilio webhook verification */

// Twilio posts application/x-www-form-urlencoded bodies. Vercel usually parses
// that into req.body, but fall back to reading the raw stream just in case.
export const readTwilioParams = async (req) => {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return Object.fromEntries(new URLSearchParams(req.body))
  }
  const chunks = []
  try {
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
  } catch {
    return {}
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text) return {}
  if (String(req.headers?.['content-type'] || '').includes('application/json')) {
    try {
      return JSON.parse(text)
    } catch {
      return {}
    }
  }
  return Object.fromEntries(new URLSearchParams(text))
}

// X-Twilio-Signature = base64(HMAC-SHA1(authToken, url + sorted(params))).
// Only POST webhooks are used, so query parameters live in the URL only.
export const validateTwilioSignature = (req, params = {}) => {
  const config = getTwilioConfig()
  if (!config.validateSignature) return true
  if (!config.authToken) return false
  const signature = String(req.headers?.['x-twilio-signature'] || '')
  if (!signature) return false
  const url = `${getPublicBaseUrl(req)}${req.url || ''}`
  const payload = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + (params[key] ?? ''), url)
  const expected = crypto
    .createHmac('sha1', config.authToken)
    .update(Buffer.from(payload, 'utf8'))
    .digest('base64')
  const given = Buffer.from(signature)
  const wanted = Buffer.from(expected)
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted)
}

// Audio URLs are fetched by Twilio's media servers without a webhook signature,
// so the TwiML embeds our own HMAC token instead.
const audioSecret = () => {
  const config = getTwilioConfig()
  return config.authToken || env('CRON_SECRET') || ''
}

export const audioSignature = (scope, id, extra = '') => {
  const secret = audioSecret()
  if (!secret) return ''
  return crypto
    .createHmac('sha256', secret)
    .update(`${scope}:${id}:${extra}`)
    .digest('hex')
    .slice(0, 32)
}

export const verifyAudioSignature = (scope, id, extra, signature) => {
  const expected = audioSignature(scope, id, extra)
  if (!expected || !signature) return false
  const given = Buffer.from(String(signature))
  const wanted = Buffer.from(expected)
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted)
}

/* -------------------------------------------------------------------- TTS */

const speechCache = new Map()

// Returns { ok, audio: Buffer, provider } or { ok:false, code, message }.
export const synthesizeSpeech = async (text) => {
  const clean = String(text || '').trim()
  if (!clean) return { ok: false, code: 'empty_text' }
  const config = getTtsConfig()
  if (!config.provider) return { ok: false, code: 'tts_not_configured' }

  const cacheKey = crypto
    .createHash('sha1')
    .update(`${config.provider}|${config.voice}|${config.language || ''}|${clean}`)
    .digest('hex')
  if (speechCache.has(cacheKey)) {
    return { ok: true, audio: speechCache.get(cacheKey), provider: config.provider }
  }

  try {
    let audio = null
    if (config.provider === 'google') {
      const response = await fetchWithTimeout(
        `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(config.key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            input: { text: clean },
            voice: { languageCode: config.language, name: config.voice },
            audioConfig: { audioEncoding: 'MP3', speakingRate: 1.0, pitch: 0 },
          }),
        }
      )
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.audioContent) {
        return {
          ok: false,
          code: 'tts_error',
          message: String(data?.error?.message || `TTS HTTP ${response.status}`)
            .split(config.key)
            .join('[redacted]')
            .slice(0, 200),
        }
      }
      audio = Buffer.from(data.audioContent, 'base64')
    } else {
      const response = await fetchWithTimeout(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(config.voice)}?output_format=mp3_44100_128`,
        {
          method: 'POST',
          headers: {
            'xi-api-key': config.key,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify({ text: clean, model_id: config.model }),
        },
        20000
      )
      if (!response.ok) {
        const detail = await response.text().catch(() => '')
        return {
          ok: false,
          code: 'tts_error',
          message: (detail || `ElevenLabs HTTP ${response.status}`)
            .split(config.key)
            .join('[redacted]')
            .slice(0, 200),
        }
      }
      audio = Buffer.from(await response.arrayBuffer())
    }
    if (!audio || audio.length === 0) return { ok: false, code: 'tts_error' }
    if (speechCache.size >= 60) speechCache.clear()
    speechCache.set(cacheKey, audio)
    return { ok: true, audio, provider: config.provider }
  } catch (error) {
    return {
      ok: false,
      code: 'tts_network_error',
      message:
        error?.name === 'AbortError' ? 'TTS request timed out.' : 'Could not reach TTS.',
    }
  }
}

/* ---------------------------------------------------------------- helpers */

export const escapeXml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

export const sendXml = (res, status, xml) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'text/xml; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(xml)
}

export const xmlError = (message) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="en-IN" voice="Polly.Aditi">${escapeXml(
    message
  )}</Say><Hangup/></Response>`
