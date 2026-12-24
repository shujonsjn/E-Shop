// Order confirmation IVR (Twilio Voice) — server-side orchestration.
//
// Flow:
//   1. A new order triggers POST /api/notify/order?call=order (or the
//      ?call=cron sweep).
//   2. Twilio dials the customer and requests ?call=twiml, which asks:
//        1 = confirm, 2 = cancel, 3 = transfer to the helpline number.
//   3. ?call=gather updates the order; ?call=status handles the no-answer
//      retries; ?call=dial-result records the helpline outcome.
//
// All call endpoints live behind the existing /api/notify/order function
// (chosen with the `call` query param) so the project stays within Vercel
// Hobby's 12-serverless-function limit. They are dispatched in
// handleCallEndpoint(), which api/notify/order.js calls before its own logic.
//
// Call state lives in `orders.data.confirmCall` so no extra table is needed.
// Every write is a compare-and-swap on `orders.updated_at` to stop a double
// dial or a webhook/claim race from overwriting a newer decision.

import crypto from 'node:crypto'
import {
  getOrderByPhone,
  getSupabaseConfig,
  isCronRequest,
  readJsonBody,
  readStoreRow,
  sendJson,
  verifyAdmin,
} from './resellerhub.js'
import {
  audioSignature,
  createTwilioCall,
  escapeXml,
  getPublicBaseUrl,
  getTtsConfig,
  getTwilioConfig,
  maskPhone,
  readTwilioParams,
  sendXml,
  synthesizeSpeech,
  validateTwilioSignature,
  verifyAudioSignature,
  xmlError,
} from './twilio.js'
import {
  buildOrderGreeting,
  buildOrderGreetingEn,
  buildTestGreeting,
  buildTestGreetingEn,
  CALL_PHRASES_BN,
  CALL_PHRASES_EN,
  isWithinCallWindow,
  nextCallWindowStart,
  normalizeBdMobile,
  normalizeConfirmCallSettings,
  normalizePhoneE164,
} from '../../shared/confirm-call.js'

const TERMINAL = ['confirmed', 'declined', 'transferred']
const CALL_IN_PROGRESS_MS = 3 * 60 * 1000
const STUCK_CALL_MS = 5 * 60 * 1000
const CRON_LOOKBACK_MS = 48 * 60 * 60 * 1000
const CRON_BATCH_LIMIT = 4
const PERMANENT_TWILIO_CODES = new Set([
  20003, 21210, 21211, 21212, 21214, 21408, 21608, 21612,
])

// Every call endpoint shares the existing /api/notify/order serverless function
// so we stay inside Vercel Hobby's 12-function limit. `?call=<action>` selects
// the handler in handleCallEndpoint().
const CALL_API_PATH = '/api/notify/order'
const callUrl = (baseUrl, action, params = {}) => {
  const query = new URLSearchParams({ call: action })
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value))
    }
  }
  return `${baseUrl}${CALL_API_PATH}?${query.toString()}`
}

const fetchWithTimeout = async (url, options = {}, timeoutMs = 15000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/* ---------------------------------------------------------- Supabase REST */

const sb = async (path, { method = 'GET', body, headers = {} } = {}) => {
  const { url, serviceKey } = getSupabaseConfig()
  if (!url || !serviceKey) return { ok: false, code: 'service_role_missing' }
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      return {
        ok: false,
        code: 'supabase_error',
        status: response.status,
        message: text.slice(0, 300),
      }
    }
    const text = await response.text().catch(() => '')
    let data = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = null
      }
    }
    return { ok: true, data }
  } catch (error) {
    return {
      ok: false,
      code: 'network_error',
      message: error?.name === 'AbortError' ? 'Supabase timed out.' : 'Supabase unreachable.',
    }
  }
}

const rowToOrder = (row) => ({
  id: row.id,
  status: String(row.status || 'Pending'),
  phone: String(row.phone || ''),
  data: row.data && typeof row.data === 'object' ? row.data : {},
  updatedAt: String(row.updated_at || ''),
})

const fetchOrderById = async (orderId) => {
  const result = await sb(
    `orders?id=eq.${encodeURIComponent(orderId)}&select=id,status,phone,data,updated_at&limit=1`
  )
  if (!result.ok) return result
  const row = Array.isArray(result.data) ? result.data[0] : null
  return { ok: true, order: row ? rowToOrder(row) : null }
}

const patchOrderIfUnchanged = async (orderId, expectedUpdatedAt, patch) => {
  const result = await sb(
    `orders?id=eq.${encodeURIComponent(orderId)}&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}`,
    {
      method: 'PATCH',
      body: { ...patch, updated_at: new Date().toISOString() },
      headers: { Prefer: 'return=representation' },
    }
  )
  if (!result.ok) return result
  const rows = Array.isArray(result.data) ? result.data : []
  if (rows.length === 0) return { ok: false, code: 'conflict' }
  return { ok: true, order: rowToOrder(rows[0]) }
}

// Read-modify-write guarded by updated_at. `updater(order)` returns
// `{ status?, data }` to save, or null to leave the row untouched.
const updateOrder = async (orderId, updater, tries = 4) => {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const read = await fetchOrderById(orderId)
    if (!read.ok) return read
    if (!read.order) return { ok: false, code: 'not_found' }
    const next = updater(read.order)
    if (!next) return { ok: true, order: read.order, unchanged: true }
    const patch = { data: next.data }
    if (next.status && next.status !== read.order.status) patch.status = next.status
    const written = await patchOrderIfUnchanged(orderId, read.order.updatedAt, patch)
    if (written.ok) return { ok: true, order: written.order }
    if (written.code !== 'conflict') return written
  }
  return { ok: false, code: 'conflict' }
}

const withCallState = (order, patch = {}, logEntry = null) => {
  const data = order.data && typeof order.data === 'object' ? order.data : {}
  const prev =
    data.confirmCall && typeof data.confirmCall === 'object' ? data.confirmCall : {}
  const nowIso = new Date().toISOString()
  const next = { ...prev, ...patch, updatedAt: nowIso }
  if (logEntry) {
    const log = Array.isArray(prev.log) ? prev.log.slice(-11) : []
    next.log = [
      ...log,
      {
        at: nowIso,
        event: String(logEntry.event || '').slice(0, 40),
        detail: String(logEntry.detail || '').slice(0, 140),
      },
    ]
  }
  return { ...data, confirmCall: next }
}

const withStatusHistory = (data, status, note) => {
  const history = Array.isArray(data.statusHistory) ? data.statusHistory.slice(-49) : []
  history.push({ status, date: new Date().toISOString(), note })
  return { ...data, statusHistory: history }
}

/* ----------------------------------------------------------------- config */

export const loadConfirmCallSettings = async () => {
  const row = await readStoreRow('settings', true)
  if (!row.ok) return { ok: false, code: row.code || 'settings_unavailable' }
  const value = row.value && typeof row.value === 'object' ? row.value : {}
  return {
    ok: true,
    settings: normalizeConfirmCallSettings(value.confirmCall),
    siteName: String(value.siteName || 'Kinile'),
  }
}

const scheduleRetryIso = (settings, now, attempts) => {
  if (attempts >= settings.maxAttempts) return ''
  let candidate = new Date(now.getTime() + settings.retryGapMinutes * 60000)
  if (!isWithinCallWindow(settings, candidate)) {
    candidate = nextCallWindowStart(settings, candidate)
  }
  return candidate.toISOString()
}

/* ----------------------------------------------------------- placing calls */

// Returns { ok:true, callSid, attempts } when Twilio accepted the call.
// Non-actions (disabled, outside window, exhausted, …) come back as
// { ok:false, code } without throwing.
export const attemptOrderCall = async ({
  orderId,
  manual = false,
  shared = null,
  baseUrl,
  now = new Date(),
}) => {
  const config = getTwilioConfig()
  if (!config.configured) {
    return {
      ok: false,
      code: 'not_configured',
      message:
        'Twilio সেট করা হয়নি। TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN ও TWILIO_FROM_NUMBER যোগ করুন।',
    }
  }
  if (!baseUrl) return { ok: false, code: 'public_url_missing' }
  const loaded = shared || (await loadConfirmCallSettings())
  if (!loaded.ok) return { ok: false, code: loaded.code || 'settings_unavailable' }
  const s = loaded.settings
  if (!manual && !s.enabled) return { ok: false, code: 'disabled' }

  const read = await fetchOrderById(orderId)
  if (!read.ok) return { ok: false, code: read.code || 'lookup_failed' }
  if (!read.order) return { ok: false, code: 'not_found' }
  if (read.order.status !== 'Pending') return { ok: false, code: 'not_pending' }

  const data = read.order.data
  const to = normalizeBdMobile(
    data.phone || data.shippingAddress?.phone || read.order.phone
  )
  if (!to) return { ok: false, code: 'bad_phone' }

  const prev = data.confirmCall && typeof data.confirmCall === 'object' ? data.confirmCall : {}
  if (TERMINAL.includes(prev.status)) return { ok: false, code: 'already_resolved' }
  if (!manual) {
    if (prev.exhausted) return { ok: false, code: 'exhausted' }
    if (Number(prev.attempts || 0) >= s.maxAttempts) {
      return { ok: false, code: 'exhausted' }
    }
    if (prev.nextAttemptAt && new Date(prev.nextAttemptAt).getTime() > now.getTime()) {
      return { ok: false, code: 'not_due' }
    }
    if (!isWithinCallWindow(s, now)) return { ok: false, code: 'outside_window' }
  }

  // Claim the attempt. The CAS inside updateOrder makes sure only one request
  // can move the order from "not calling" to "calling".
  const claim = await updateOrder(orderId, (current) => {
    if (current.status !== 'Pending') return null
    const cur =
      current.data?.confirmCall && typeof current.data.confirmCall === 'object'
        ? current.data.confirmCall
        : {}
    if (TERMINAL.includes(cur.status)) return null
    const curAttempts = Number(cur.attempts || 0)
    const lastMs = cur.lastAttemptAt ? new Date(cur.lastAttemptAt).getTime() : 0
    if (cur.status === 'calling') {
      const windowMs = manual ? 60 * 1000 : CALL_IN_PROGRESS_MS
      if (lastMs && now.getTime() - lastMs < windowMs) return null
    }
    if (!manual) {
      if (cur.exhausted || curAttempts >= s.maxAttempts) return null
    }
    return {
      data: withCallState(
        current,
        {
          status: 'calling',
          attempts: curAttempts + 1,
          callSid: '',
          outcome: 'dialing',
          lastAttemptAt: now.toISOString(),
          nextAttemptAt: '',
          exhausted: false,
        },
        {
          event: manual ? 'manual_dial' : 'dial',
          detail: `attempt ${curAttempts + 1}`,
        }
      ),
    }
  })
  if (!claim.ok) return { ok: false, code: claim.code || 'claim_failed' }
  if (claim.unchanged) return { ok: false, code: 'in_progress' }

  const attempt = Number(claim.order.data?.confirmCall?.attempts || 1)
  const twimlUrl = callUrl(baseUrl, 'twiml', { scope: 'order', id: orderId, a: attempt })
  const statusUrl = callUrl(baseUrl, 'status', { id: orderId, a: attempt })
  const dialed = await createTwilioCall({ to, url: twimlUrl, statusCallback: statusUrl })

  if (!dialed.ok) {
    const permanent =
      dialed.httpStatus === 400 &&
      PERMANENT_TWILIO_CODES.has(Number(dialed.twilioCode))
    const nextAttemptAt = permanent ? '' : scheduleRetryIso(s, now, attempt)
    await updateOrder(orderId, (current) => ({
      data: withCallState(
        current,
        {
          status: 'failed',
          outcome: dialed.code || 'twilio_error',
          nextAttemptAt,
          exhausted: permanent || !nextAttemptAt,
        },
        { event: 'dial_failed', detail: dialed.message || dialed.code || 'twilio_error' }
      ),
    }))
    return {
      ok: false,
      code: 'twilio_error',
      message: dialed.message || 'Twilio could not place the call.',
      permanent,
    }
  }

  // Store the CallSid without touching the status a fast webhook may already
  // have advanced.
  await updateOrder(orderId, (current) => {
    const cur = current.data?.confirmCall || {}
    if (cur.callSid === dialed.callSid) return null
    return {
      data: withCallState(current, { callSid: dialed.callSid }, {
        event: 'dialed',
        detail: dialed.callSid,
      }),
    }
  })

  return { ok: true, callSid: dialed.callSid, attempts: attempt }
}

// Public kickoff after checkout: the customer proves the order with id + phone.
export const kickoffOrderCall = async ({ orderId, phone, baseUrl }) => {
  const orderResult = await getOrderByPhone(orderId, phone)
  if (!orderResult.ok) {
    return { ok: false, code: orderResult.code || 'order_lookup_failed' }
  }
  if (!orderResult.order) return { ok: false, code: 'not_found' }
  const loaded = await loadConfirmCallSettings()
  if (!loaded.ok) return { ok: false, code: loaded.code || 'settings_unavailable' }
  if (!loaded.settings.enabled) return { ok: true, skipped: 'disabled' }
  if (!getTwilioConfig().configured) return { ok: true, skipped: 'not_configured' }
  return attemptOrderCall({ orderId, manual: false, shared: loaded, baseUrl })
}

// Admin "Call now": ignores the call window and attempt cap, but never dials
// an order that is not Pending or already has a call in progress.
export const manualOrderCall = async ({ orderId, baseUrl }) => {
  const loaded = await loadConfirmCallSettings()
  if (!loaded.ok) return { ok: false, code: loaded.code || 'settings_unavailable' }
  return attemptOrderCall({ orderId, manual: true, shared: loaded, baseUrl })
}

// Finds pending orders that still need a call: never tried, retry is due, or a
// previous attempt got stuck without a Twilio callback.
export const runConfirmCallCron = async ({ baseUrl }) => {
  const loaded = await loadConfirmCallSettings()
  if (!loaded.ok) return { ok: false, code: loaded.code || 'settings_unavailable' }
  const s = loaded.settings
  if (!s.enabled) return { ok: true, summary: { skipped: 'disabled' } }
  if (!getTwilioConfig().configured) {
    return { ok: true, summary: { skipped: 'not_configured' } }
  }
  if (!baseUrl) return { ok: true, summary: { skipped: 'public_url_missing' } }

  const now = new Date()
  const since = new Date(now.getTime() - CRON_LOOKBACK_MS).toISOString()
  const result = await sb(
    `orders?status=eq.Pending&created_at=gte.${encodeURIComponent(since)}&select=id,status,phone,data,updated_at&order=created_at.desc&limit=60`
  )
  if (!result.ok) {
    return { ok: false, code: result.code || 'lookup_failed', status: 503 }
  }
  const rows = Array.isArray(result.data) ? result.data : []
  const candidates = []

  for (const row of rows) {
    const order = rowToOrder(row)
    const cc =
      order.data.confirmCall && typeof order.data.confirmCall === 'object'
        ? order.data.confirmCall
        : null
    if (!cc) {
      candidates.push(order)
      continue
    }
    if (TERMINAL.includes(cc.status) || cc.exhausted) continue
    const attempts = Number(cc.attempts || 0)
    if (attempts >= s.maxAttempts) continue

    if (cc.status === 'calling') {
      const lastMs = cc.lastAttemptAt ? new Date(cc.lastAttemptAt).getTime() : 0
      if (lastMs && now.getTime() - lastMs < STUCK_CALL_MS) continue
      // The call ended without any status callback: recover so a retry can run.
      await updateOrder(order.id, (current) => {
        const cur = current.data?.confirmCall || {}
        if (cur.status !== 'calling') return null
        const nextAttemptAt = scheduleRetryIso(s, now, Number(cur.attempts || 0))
        return {
          data: withCallState(
            current,
            {
              status: 'no_answer',
              outcome: 'stuck_no_callback',
              nextAttemptAt,
              exhausted: !nextAttemptAt,
            },
            { event: 'recovered', detail: 'no callback received' }
          ),
        }
      })
      continue
    }

    const due = cc.nextAttemptAt
      ? new Date(cc.nextAttemptAt).getTime() <= now.getTime()
      : attempts === 0
    if (!due) continue
    if (!isWithinCallWindow(s, now)) continue
    candidates.push(order)
  }

  const batch = candidates.slice(0, CRON_BATCH_LIMIT)
  const results = []
  let called = 0
  for (const order of batch) {
    const out = await attemptOrderCall({
      orderId: order.id,
      manual: false,
      shared: loaded,
      baseUrl,
      now: new Date(),
    })
    if (out.ok) called += 1
    results.push({ id: order.id, ok: Boolean(out.ok), code: out.code || '' })
  }

  return {
    ok: true,
    summary: {
      at: now.toISOString(),
      checked: rows.length,
      candidates: candidates.length,
      called,
      results,
    },
  }
}

/* ------------------------------------------------------------- TwiML / IVR */

const twimlDoc = (body) =>
  `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`

const sayEn = (text) =>
  `<Say language="en-IN" voice="Polly.Aditi">${escapeXml(text)}</Say>`

// Uses our Bangla TTS audio when a provider is configured, otherwise falls
// back to Twilio's own English voice so the call still works.
const voiceElement = (baseUrl, scope, id, kind, textBn, textEn) => {
  if (getTtsConfig().provider) {
    const v = crypto.createHash('sha1').update(textBn).digest('hex').slice(0, 10)
    const sig = audioSignature(scope, id, `${kind}:${v}`)
    if (sig) {
      const url = callUrl(baseUrl, 'audio', {
        scope,
        id,
        k: kind,
        v,
        sig,
      })
      return `<Play>${escapeXml(url)}</Play>`
    }
  }
  return sayEn(textEn)
}

const menuTwiml = ({
  baseUrl,
  scope,
  id,
  attempt,
  repeat,
  textBn,
  textEn,
}) => {
  const action =
    scope === 'test'
      ? callUrl(baseUrl, 'gather', { scope: 'test', a: attempt })
      : callUrl(baseUrl, 'gather', { scope: 'order', id, a: attempt })
  const redirect =
    scope === 'test'
      ? callUrl(baseUrl, 'twiml', { scope: 'test', a: attempt, repeat: '1' })
      : callUrl(baseUrl, 'twiml', { scope: 'order', id, a: attempt, repeat: '1' })
  const tail = repeat
    ? `${voiceElement(baseUrl, scope, id, 'noinput', CALL_PHRASES_BN.noInput, CALL_PHRASES_EN.noInput)}<Hangup/>`
    : `<Redirect method="POST">${escapeXml(redirect)}</Redirect>`
  return twimlDoc(
    `<Gather input="dtmf" numDigits="1" timeout="8" method="POST" action="${escapeXml(action)}">` +
      `${voiceElement(baseUrl, scope, id, 'menu', textBn, textEn)}</Gather>${tail}`
  )
}

export const buildOrderTwiML = async ({
  scope = 'order',
  orderId,
  attempt = 1,
  repeat = false,
  baseUrl,
}) => {
  const a = Math.max(1, Math.floor(Number(attempt) || 1))

  if (scope === 'test') {
    const loaded = await loadConfirmCallSettings()
    const s = loaded.ok ? loaded.settings : normalizeConfirmCallSettings({})
    return {
      status: 200,
      xml: menuTwiml({
        baseUrl,
        scope: 'test',
        id: 'demo',
        attempt: a,
        repeat: Boolean(repeat),
        textBn: buildTestGreeting(s),
        textEn: buildTestGreetingEn(s),
      }),
    }
  }

  const id = Number(String(orderId || '').replace(/\D/g, ''))
  if (!Number.isFinite(id) || id <= 0) {
    return { status: 400, xml: xmlError('Invalid order.') }
  }
  const loaded = await loadConfirmCallSettings()
  if (!loaded.ok) {
    return { status: 503, xml: xmlError('Service temporarily unavailable.') }
  }
  const read = await fetchOrderById(id)
  if (!read.ok) {
    return { status: 503, xml: xmlError('Service temporarily unavailable.') }
  }
  if (!read.order) return { status: 404, xml: xmlError('Order not found.') }
  const order = read.order
  if (order.status !== 'Pending') {
    return {
      status: 200,
      xml: twimlDoc(
        `${voiceElement(baseUrl, 'order', id, 'already', CALL_PHRASES_BN.alreadyProcessed, CALL_PHRASES_EN.alreadyProcessed)}<Hangup/>`
      ),
    }
  }
  return {
    status: 200,
    xml: menuTwiml({
      baseUrl,
      scope: 'order',
      id,
      attempt: a,
      repeat: Boolean(repeat),
      textBn: buildOrderGreeting(loaded.settings, order),
      textEn: buildOrderGreetingEn(loaded.settings, order, loaded.siteName),
    }),
  }
}

export const handleGather = async ({ query, params, baseUrl }) => {
  const scope = String(query.scope || 'order')
  const digits = String(params.Digits || '').trim()
  const a = Math.max(1, Math.floor(Number(query.a) || 1))

  if (scope === 'test') {
    const pressed = ['1', '2', '3'].includes(digits)
      ? `Test successful. You pressed ${digits}.`
      : 'No input received. Test finished.'
    return { status: 200, xml: twimlDoc(`${sayEn(pressed)}<Hangup/>`) }
  }

  const orderId = Number(String(query.id || '').replace(/\D/g, ''))
  if (!Number.isFinite(orderId) || orderId <= 0) {
    return { status: 400, xml: xmlError('Invalid order.') }
  }
  const loaded = await loadConfirmCallSettings()
  if (!loaded.ok) {
    return { status: 503, xml: xmlError('Service temporarily unavailable.') }
  }
  const s = loaded.settings
  const redirectTo = (repeat = '1') =>
    `<Redirect method="POST">${escapeXml(
      callUrl(baseUrl, 'twiml', {
        scope: 'order',
        id: orderId,
        a,
        repeat,
      })
    )}</Redirect>`

  if (digits === '1') {
    const updated = await updateOrder(orderId, (current) => {
      const cur = current.data?.confirmCall || {}
      if (TERMINAL.includes(cur.status)) return null
      const at = new Date().toISOString()
      let data = withCallState(
        current,
        {
          status: 'confirmed',
          outcome: 'confirmed',
          resolvedAt: at,
          nextAttemptAt: '',
          exhausted: true,
        },
        { event: 'confirmed', detail: 'customer pressed 1' }
      )
      if (current.status === 'Pending') {
        data = withStatusHistory(
          data,
          'Confirmed',
          'Confirmed by customer via phone call (IVR)'
        )
        return { status: 'Confirmed', data }
      }
      return { data }
    })
    if (!updated.ok) {
      return {
        status: 200,
        xml: twimlDoc(
          `${sayEn('Sorry, we could not save your response. Please try again later.')}<Hangup/>`
        ),
      }
    }
    const confirmed = updated.order?.data?.confirmCall?.status === 'confirmed'
    return {
      status: 200,
      xml: twimlDoc(
        `${
          confirmed
            ? voiceElement(
                baseUrl,
                'order',
                orderId,
                'confirmed',
                CALL_PHRASES_BN.confirmed,
                CALL_PHRASES_EN.confirmed
              )
            : voiceElement(
                baseUrl,
                'order',
                orderId,
                'already',
                CALL_PHRASES_BN.alreadyProcessed,
                CALL_PHRASES_EN.alreadyProcessed
              )
        }<Hangup/>`
      ),
    }
  }

  if (digits === '2') {
    const updated = await updateOrder(orderId, (current) => {
      const cur = current.data?.confirmCall || {}
      if (TERMINAL.includes(cur.status)) return null
      const cancellable = ['Pending', 'Confirmed'].includes(current.status)
      const at = new Date().toISOString()
      let data = withCallState(
        current,
        {
          status: 'declined',
          outcome: 'declined',
          resolvedAt: at,
          nextAttemptAt: '',
          exhausted: true,
        },
        {
          event: cancellable ? 'declined' : 'cancel_requested',
          detail: cancellable
            ? 'customer pressed 2'
            : `order already ${current.status}`,
        }
      )
      if (!cancellable) return { data }
      data = withStatusHistory(
        data,
        'Cancelled',
        'Cancelled by customer via phone call (IVR)'
      )
      return { status: 'Cancelled', data }
    })
    if (!updated.ok) {
      return {
        status: 200,
        xml: twimlDoc(
          `${sayEn('Sorry, we could not save your response. Please try again later.')}<Hangup/>`
        ),
      }
    }
    const declined = updated.order?.data?.confirmCall?.status === 'declined'
    return {
      status: 200,
      xml: twimlDoc(
        `${
          declined
            ? voiceElement(
                baseUrl,
                'order',
                orderId,
                'cancelled',
                CALL_PHRASES_BN.cancelled,
                CALL_PHRASES_EN.cancelled
              )
            : voiceElement(
                baseUrl,
                'order',
                orderId,
                'already',
                CALL_PHRASES_BN.alreadyProcessed,
                CALL_PHRASES_EN.alreadyProcessed
              )
        }<Hangup/>`
      ),
    }
  }

  if (digits === '3') {
    const helpline = normalizePhoneE164(s.helplineNumber)
    if (!helpline) {
      return { status: 200, xml: twimlDoc(redirectTo()) }
    }
    await updateOrder(orderId, (current) => {
      const cur = current.data?.confirmCall || {}
      if (TERMINAL.includes(cur.status)) return null
      return {
        data: withCallState(
          current,
          {
            status: 'transferred',
            outcome: 'transferred',
            transferredAt: new Date().toISOString(),
            helplineStatus: 'dialing',
          },
          { event: 'transfer', detail: 'customer pressed 3' }
        ),
      }
    })
    const dialAction = callUrl(baseUrl, 'dial-result', {
      scope: 'order',
      id: orderId,
      a,
    })
    return {
      status: 200,
      xml: twimlDoc(
        `${voiceElement(baseUrl, 'order', orderId, 'transfer', CALL_PHRASES_BN.transferring, CALL_PHRASES_EN.transferring)}` +
          `<Dial timeout="30" method="POST" action="${escapeXml(dialAction)}">${escapeXml(helpline)}</Dial>`
      ),
    }
  }

  // No (or unexpected) digit: repeat the menu once, then hang up.
  if (String(query.repeat || '') === '1') {
    return {
      status: 200,
      xml: twimlDoc(
        `${voiceElement(baseUrl, 'order', orderId, 'noinput', CALL_PHRASES_BN.noInput, CALL_PHRASES_EN.noInput)}<Hangup/>`
      ),
    }
  }
  return { status: 200, xml: twimlDoc(redirectTo()) }
}

export const handleDialResult = async ({ query, params, baseUrl }) => {
  const orderId = Number(String(query.id || '').replace(/\D/g, ''))
  if (!Number.isFinite(orderId) || orderId <= 0) {
    return { status: 400, xml: xmlError('Invalid order.') }
  }
  const dialStatus = String(params.DialCallStatus || '').toLowerCase() || 'completed'
  const connected = dialStatus === 'completed' || dialStatus === 'answered'
  const duration = Number(params.DialCallDuration) || 0

  await updateOrder(orderId, (current) => {
    const cur = current.data?.confirmCall || {}
    if (cur.status !== 'transferred') return null
    return {
      data: withCallState(
        current,
        {
          helplineStatus: connected ? 'connected' : dialStatus,
          outcome: connected ? 'transferred' : 'helpline_unanswered',
          helplineDuration: duration,
          helplineEndedAt: new Date().toISOString(),
        },
        {
          event: connected ? 'helpline_connected' : 'helpline_failed',
          detail: `${dialStatus}${duration ? ` ${duration}s` : ''}`,
        }
      ),
    }
  })

  if (connected) return { status: 200, xml: twimlDoc('') }
  return {
    status: 200,
    xml: twimlDoc(
      `${voiceElement(
        baseUrl,
        'order',
        orderId,
        'helpline_failed',
        CALL_PHRASES_BN.helplineUnavailable,
        CALL_PHRASES_EN.helplineUnavailable
      )}<Hangup/>`
    ),
  }
}

export const handleCallStatus = async ({ query, params }) => {
  const orderId = Number(String(query.id || '').replace(/\D/g, ''))
  if (!Number.isFinite(orderId) || orderId <= 0) {
    return { ok: true, ignored: true }
  }
  const callStatus = String(params.CallStatus || '').toLowerCase()
  const callSid = String(params.CallSid || '')
  const duration = Number(params.CallDuration) || 0
  const loaded = await loadConfirmCallSettings()
  const s = loaded.ok ? loaded.settings : normalizeConfirmCallSettings({})
  const now = new Date()

  const result = await updateOrder(orderId, (current) => {
    const cur = current.data?.confirmCall || {}
    if (cur.status !== 'calling') return null
    if (callSid && cur.callSid && cur.callSid !== callSid) return null

    if (['queued', 'initiated', 'ringing', 'in-progress', 'answered'].includes(callStatus)) {
      const outcome = callStatus === 'answered' ? 'in-progress' : callStatus
      const nextSid = callSid || cur.callSid || ''
      if (cur.outcome === outcome && (cur.callSid || '') === nextSid) return null
      return {
        data: withCallState(
          current,
          { outcome, ...(nextSid && !cur.callSid ? { callSid: nextSid } : {}) },
          { event: `call_${callStatus}`, detail: '' }
        ),
      }
    }

    // The call ended without the customer choosing 1/2/3: no answer, busy,
    // failed, or completed with no input. Schedule the next attempt if allowed.
    const attempts = Number(cur.attempts || 0)
    const failed = callStatus === 'failed'
    const nextAttemptAt = scheduleRetryIso(s, now, attempts)
    return {
      data: withCallState(
        current,
        {
          status: failed ? 'failed' : 'no_answer',
          outcome: callStatus || 'completed',
          callDuration: duration,
          nextAttemptAt,
          exhausted: !nextAttemptAt,
        },
        {
          event: `call_${callStatus || 'completed'}`,
          detail: duration ? `${duration}s` : '',
        }
      ),
    }
  })

  return result.ok ? { ok: true } : { ok: false, code: result.code }
}

/* ------------------------------------------------------------ audio + test */

// Bangla text for an audio request, derived from current settings/order so the
// audio endpoint never speaks arbitrary caller-supplied text.
export const resolveAudioText = async ({ scope, id, kind }) => {
  const loaded = await loadConfirmCallSettings()
  if (!loaded.ok) return { ok: false, code: 'settings_unavailable' }
  const s = loaded.settings
  const phraseMap = {
    confirmed: 'confirmed',
    cancelled: 'cancelled',
    declined: 'cancelled',
    transfer: 'transferring',
    helpline_failed: 'helplineUnavailable',
    noinput: 'noInput',
    already: 'alreadyProcessed',
  }

  if (scope === 'test') {
    if (kind === 'menu') return { ok: true, text: buildTestGreeting(s) }
    const key = phraseMap[kind]
    if (key) return { ok: true, text: CALL_PHRASES_BN[key] }
    return { ok: false, code: 'not_found' }
  }
  if (scope !== 'order') return { ok: false, code: 'not_found' }

  const orderId = Number(String(id || '').replace(/\D/g, ''))
  if (!Number.isFinite(orderId) || orderId <= 0) {
    return { ok: false, code: 'not_found' }
  }
  if (kind === 'menu') {
    const read = await fetchOrderById(orderId)
    if (!read.ok) return { ok: false, code: 'lookup_failed' }
    if (!read.order) return { ok: false, code: 'not_found' }
    return { ok: true, text: buildOrderGreeting(s, read.order) }
  }
  const key = phraseMap[kind]
  if (!key) return { ok: false, code: 'not_found' }
  return { ok: true, text: CALL_PHRASES_BN[key] }
}

export const synthesizeAudioResponse = async ({ scope, id, kind, v, sig }) => {
  if (!verifyAudioSignature(scope, id, `${kind}:${v}`, sig)) {
    return { ok: false, status: 403, code: 'forbidden' }
  }
  if (!getTtsConfig().provider) {
    return { ok: false, status: 503, code: 'tts_not_configured' }
  }
  const resolved = await resolveAudioText({ scope, id, kind })
  if (!resolved.ok) {
    return { ok: false, status: resolved.code === 'not_found' ? 404 : 503, code: resolved.code }
  }
  const speech = await synthesizeSpeech(resolved.text)
  if (!speech.ok) {
    return { ok: false, status: 502, code: speech.code || 'tts_error', message: speech.message }
  }
  return { ok: true, audio: speech.audio, provider: speech.provider }
}

export const getCallCapabilities = async () => {
  const twilio = getTwilioConfig()
  const tts = getTtsConfig()
  const loaded = await loadConfirmCallSettings()
  const s = loaded.ok ? loaded.settings : normalizeConfirmCallSettings({})
  const missing = []
  if (!twilio.accountSid) missing.push('TWILIO_ACCOUNT_SID')
  if (!twilio.authToken) missing.push('TWILIO_AUTH_TOKEN')
  if (!twilio.fromNumber) missing.push('TWILIO_FROM_NUMBER')
  return {
    ok: true,
    twilio: {
      configured: twilio.configured,
      fromNumber: maskPhone(twilio.fromNumber),
      missing,
    },
    tts: { provider: tts.provider || '' },
    publicBaseUrlConfigured: Boolean(String(process.env.PUBLIC_BASE_URL || '').trim()),
    validateSignature: twilio.validateSignature,
    helplineConfigured: Boolean(normalizePhoneE164(s.helplineNumber)),
    serviceRoleConfigured: Boolean(getSupabaseConfig().serviceKey),
  }
}

export const testConfirmCall = async ({ to, baseUrl }) => {
  const target = normalizePhoneE164(to)
  if (!target || target.length < 9) {
    return { ok: false, code: 'bad_phone', message: 'সঠিক ফোন নম্বর দিন।' }
  }
  if (!getTwilioConfig().configured) {
    return {
      ok: false,
      code: 'not_configured',
      message:
        'Twilio সেট করা হয়নি। TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN ও TWILIO_FROM_NUMBER যোগ করুন।',
    }
  }
  if (!baseUrl) {
    return {
      ok: false,
      code: 'public_url_missing',
      message: 'PUBLIC_BASE_URL সেট করা হয়নি বা অনুরোধের হোস্ট পাওয়া যায়নি।',
    }
  }
  const dialed = await createTwilioCall({
    to: target,
    url: callUrl(baseUrl, 'twiml', { scope: 'test', a: 1 }),
    statusCallback: callUrl(baseUrl, 'status', { scope: 'test' }),
  })
  if (!dialed.ok) {
    return { ok: false, code: dialed.code || 'twilio_error', message: dialed.message }
  }
  return { ok: true, callSid: dialed.callSid }
}

/* ------------------------------------------------------------- API routing */

const BENIGN_CALL_CODES = new Set([
  'disabled',
  'outside_window',
  'not_due',
  'exhausted',
  'in_progress',
  'already_resolved',
])

const callHttpStatus = (out) => {
  if (out.ok) return 200
  if (BENIGN_CALL_CODES.has(out.code)) return 200
  if (out.code === 'not_found') return 404
  if (['bad_request', 'bad_phone', 'not_pending'].includes(out.code)) return 400
  if (out.code === 'forbidden') return 403
  if (
    [
      'not_configured',
      'twilio_not_configured',
      'settings_unavailable',
      'service_role_missing',
      'lookup_failed',
      'public_url_missing',
    ].includes(out.code)
  ) {
    return 503
  }
  return 502
}

const queryFromUrl = (req) => {
  try {
    return Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams)
  } catch {
    return {}
  }
}

// Single entry point for every /api/notify/order?call=<action> request.
// api/notify/order.js calls this before its own POST-only alert logic.
export const handleCallEndpoint = async (req, res, action) => {
  const baseUrl = getPublicBaseUrl(req)
  const query = queryFromUrl(req)

  try {
    if (action === 'order') {
      if (req.method !== 'POST') {
        return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
      }
      const body = await readJsonBody(req)
      const orderId = Number(String(body.orderId || '').replace(/\D/g, ''))
      if (!Number.isFinite(orderId) || orderId <= 0) {
        return sendJson(res, 400, { ok: false, code: 'bad_request' })
      }
      if (body.manual === true) {
        const admin = await verifyAdmin(req)
        if (!admin) return sendJson(res, 403, { ok: false, code: 'forbidden' })
        const out = await manualOrderCall({ orderId, baseUrl })
        return sendJson(res, callHttpStatus(out), out)
      }
      const phone = String(body.phone || '').trim()
      if (!phone) return sendJson(res, 400, { ok: false, code: 'bad_request' })
      const out = await kickoffOrderCall({ orderId, phone, baseUrl })
      return sendJson(res, callHttpStatus(out), out)
    }

    if (action === 'cron') {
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
      const out = await runConfirmCallCron({ baseUrl })
      if (!out.ok) {
        return sendJson(res, out.status || 503, {
          ok: false,
          code: out.code || 'cron_failed',
        })
      }
      return sendJson(res, 200, { ok: true, ...out.summary })
    }

    if (action === 'test') {
      if (req.method !== 'GET' && req.method !== 'POST') {
        return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
      }
      const admin = await verifyAdmin(req)
      if (!admin) return sendJson(res, 401, { ok: false, code: 'unauthorized' })
      if (req.method === 'GET') {
        return sendJson(res, 200, await getCallCapabilities())
      }
      const body = await readJsonBody(req)
      const to = String(body.to || '').trim()
      if (!to) return sendJson(res, 400, { ok: false, code: 'bad_request' })
      const out = await testConfirmCall({ to, baseUrl })
      const status = out.ok
        ? 200
        : out.code === 'bad_phone'
          ? 400
          : ['not_configured', 'public_url_missing'].includes(out.code)
            ? 503
            : 502
      return sendJson(res, status, out)
    }

    if (action === 'audio') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
      }
      const out = await synthesizeAudioResponse({
        scope: String(query.scope || ''),
        id: String(query.id || ''),
        kind: String(query.k || ''),
        v: String(query.v || ''),
        sig: String(query.sig || ''),
      })
      if (!out.ok) {
        return sendJson(res, out.status || 500, {
          ok: false,
          code: out.code || 'audio_error',
        })
      }
      res.statusCode = 200
      res.setHeader('Content-Type', 'audio/mpeg')
      res.setHeader('Content-Length', String(out.audio.length))
      res.setHeader('Cache-Control', 'private, max-age=3600')
      res.end(req.method === 'HEAD' ? undefined : out.audio)
      return
    }

    const twilioActions = ['twiml', 'gather', 'dial-result', 'status']
    if (!twilioActions.includes(action)) {
      return sendJson(res, 404, { ok: false, code: 'not_found' })
    }

    if (req.method !== 'POST') {
      if (action === 'status') return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
      return sendXml(res, 405, xmlError('Method not allowed.'))
    }
    const params = await readTwilioParams(req)
    if (!validateTwilioSignature(req, params)) {
      if (action === 'status') {
        return sendJson(res, 403, { ok: false, code: 'forbidden' })
      }
      return sendXml(res, 403, xmlError('Forbidden.'))
    }

    if (action === 'twiml') {
      const out = await buildOrderTwiML({
        scope: String(query.scope || 'order'),
        orderId: query.id,
        attempt: query.a,
        repeat: query.repeat === '1',
        baseUrl,
      })
      return sendXml(res, out.status || 200, out.xml)
    }
    if (action === 'gather') {
      const out = await handleGather({ query, params, baseUrl })
      return sendXml(res, out.status || 200, out.xml)
    }
    if (action === 'dial-result') {
      const out = await handleDialResult({ query, params, baseUrl })
      return sendXml(res, out.status || 200, out.xml)
    }
    const out = await handleCallStatus({ query, params })
    return sendJson(res, 200, out)
  } catch (error) {
    console.error(`[call-${action}]`, error?.message || error)
    if (action === 'audio' || action === 'test' || action === 'cron') {
      return sendJson(res, 500, { ok: false, code: 'server_error' })
    }
    if (action === 'order' || action === 'status') {
      return sendJson(res, 500, { ok: false, code: 'server_error' })
    }
    return sendXml(res, 500, xmlError('Service error.'))
  }
}
