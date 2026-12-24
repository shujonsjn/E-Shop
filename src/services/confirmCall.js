import { getSupabase } from '../lib/supabase'

// Admin-side helpers for the Twilio IVR confirmation calls
// (api/call/test.js and api/call/order.js). The admin's Supabase access token
// is sent as a Bearer header; no Twilio secret ever reaches the browser.

const getAdminToken = async () => {
  try {
    const supabase = await getSupabase()
    if (!supabase) return ''
    const { data } = await supabase.auth.getSession()
    return data?.session?.access_token || ''
  } catch {
    return ''
  }
}

const parse = async (response) => {
  try {
    return await response.json()
  } catch {
    return {}
  }
}

export const fetchConfirmCallCapabilities = async () => {
  const token = await getAdminToken()
  if (!token) return { ok: false, code: 'no_session' }
  try {
    const response = await fetch('/api/notify/order?call=test', {
      headers: { Authorization: `Bearer ${token}` },
    })
    const body = await parse(response)
    return response.ok && body?.ok !== false ? body : { ok: false, ...body }
  } catch {
    return { ok: false, code: 'network_error' }
  }
}

export const sendConfirmTestCall = async (to) => {
  const token = await getAdminToken()
  if (!token) return { ok: false, code: 'no_session', message: 'আবার লগইন করুন।' }
  try {
    const response = await fetch('/api/notify/order?call=test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ to: String(to || '').trim() }),
    })
    const body = await parse(response)
    return { ...body, ok: response.ok && body?.ok === true }
  } catch {
    return { ok: false, code: 'network_error', message: 'সার্ভারে পৌঁছানো যায়নি।' }
  }
}

// Admin "এখন কল করুন": dials regardless of the call window / attempt cap.
export const callOrderNow = async (orderId) => {
  const token = await getAdminToken()
  if (!token) return { ok: false, code: 'no_session', message: 'আবার লগইন করুন।' }
  try {
    const response = await fetch('/api/notify/order?call=order', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ orderId, manual: true }),
    })
    const body = await parse(response)
    return { ...body, ok: response.ok && body?.ok === true }
  } catch {
    return { ok: false, code: 'network_error', message: 'সার্ভারে পৌঁছানো যায়নি।' }
  }
}
