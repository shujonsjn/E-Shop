// Password recovery for customer accounts (phone + password sign-in).
//
// Actions (POST JSON):
//   { action: 'request', phone }            -> creates a 6-digit OTP and emails it
//   { action: 'verify',  phone, code }      -> checks the OTP, returns a reset ticket
//   { action: 'reset',   ticket, password } -> stores the new password (bcrypt)
//
// The OTP is created and verified by service-role-only Postgres functions
// (supabase/customer-accounts.sql). The browser never receives the code: this
// endpoint mails it straight to the email address saved on the account.
//
// Required environment variables (Vercel -> Settings -> Environment Variables):
//   SUPABASE_SERVICE_ROLE_KEY   (server only, never VITE_)
//   BREVO_API_KEY  or  RESEND_API_KEY   (free plan is enough)
//   MAIL_FROM                   verified sender email in Brevo/Resend
//   MAIL_FROM_NAME              optional, defaults to "Kinile"
// The anon key alone cannot call the OTP functions, so no secret is ever
// shipped to the browser.

import { getSupabaseConfig, readJsonBody, sendJson } from '../_lib/resellerhub.js'

const env = (name) => String(process.env[name] || '').trim()

const normalizePhone = (value) => {
  let digits = String(value || '').replace(/\D/g, '')
  if (digits.startsWith('880')) digits = digits.slice(3)
  else if (digits.startsWith('88')) digits = digits.slice(2)
  if (digits.length === 10 && digits.startsWith('1')) digits = `0${digits}`
  return digits
}

const validPhone = (value) => /^01[3-9]\d{8}$/.test(value)

const maskEmail = (email) => {
  const [local, domain] = String(email || '').split('@')
  if (!local || !domain) return '***'
  const keep = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2)
  return `${keep}${'*'.repeat(Math.max(3, local.length - keep.length))}@${domain}`
}

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const fetchWithTimeout = async (url, options = {}, timeoutMs = 20000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

const callRpc = async (name, args) => {
  const { url, serviceKey } = getSupabaseConfig()
  if (!url || !serviceKey) return { ok: false, code: 'service_role_missing' }
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(args),
    })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }
    if (response.status === 404 || data?.code === 'PGRST202') {
      return { ok: false, code: 'rpc_missing' }
    }
    if (!response.ok || !data) {
      return { ok: false, code: 'supabase_error' }
    }
    return data
  } catch {
    return { ok: false, code: 'network_error' }
  }
}

const otpEmail = ({ name, code }) => {
  const greeting = name ? `প্রিয় ${name},` : 'প্রিয় গ্রাহক,'
  const subject = `Kinile পাসওয়ার্ড রিসেট কোড: ${code}`
  const text = [
    `${greeting}`,
    '',
    `আপনার Kinile অ্যাকাউন্টের পাসওয়ার্ড রিসেট করার কোড: ${code}`,
    '',
    'কোডটি ১০ মিনিট পর্যন্ত বৈধ এবং শুধু একবার ব্যবহার করা যাবে।',
    'আপনি যদি এই অনুরোধ না করে থাকেন, এই ইমেইলটি উপেক্ষা করুন — আপনার পাসওয়ার্ড অপরিবর্তিত থাকবে।',
    '',
    'Your Kinile password reset code is ' + code + '. It expires in 10 minutes.',
    'If you did not ask for this, you can safely ignore this email.',
  ].join('\n')

  const html = `
  <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2937">
    <h2 style="color:#ef4a23;margin:0 0 12px">Kinile</h2>
    <p style="margin:0 0 8px">${escapeHtml(greeting)}</p>
    <p style="margin:0 0 14px">আপনার অ্যাকাউন্টের পাসওয়ার্ড রিসেট করার জন্য নিচের কোডটি ব্যবহার করুন:</p>
    <div style="font-size:34px;font-weight:800;letter-spacing:10px;text-align:center;padding:14px 10px;border-radius:12px;background:#fff3ec;color:#ef4a23;border:1px dashed #f7b79f">${escapeHtml(code)}</div>
    <p style="margin:14px 0 4px;font-size:13px;color:#6b7280">কোডটি ১০ মিনিট পর্যন্ত বৈধ এবং শুধু একবার ব্যবহার করা যাবে।</p>
    <p style="margin:0 0 14px;font-size:13px;color:#6b7280">আপনি যদি এই অনুরোধ না করে থাকেন, এই ইমেইলটি উপেক্ষা করুন — আপনার পাসওয়ার্ড অপরিবর্তিত থাকবে।</p>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:16px 0" />
    <p style="margin:0;font-size:12px;color:#9ca3af">Your Kinile password reset code is <b>${escapeHtml(code)}</b>. It expires in 10 minutes. If you did not ask for this, ignore this email.</p>
  </div>`

  return { subject, text, html }
}

const sendOtpEmail = async ({ to, name, code }) => {
  const brevoKey = env('BREVO_API_KEY')
  const resendKey = env('RESEND_API_KEY')
  const fromEmail = env('MAIL_FROM')
  const fromName = env('MAIL_FROM_NAME') || 'Kinile'
  if (!brevoKey && !resendKey) return { ok: false, code: 'email_not_configured' }
  if (!fromEmail) return { ok: false, code: 'email_not_configured' }

  const { subject, text, html } = otpEmail({ name, code })

  try {
    if (brevoKey) {
      const response = await fetchWithTimeout('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: to, name: name || undefined }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
      })
      if (!response.ok) return { ok: false, code: 'email_failed' }
      return { ok: true }
    }

    const response = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        from: `${fromName} <${fromEmail}>`,
        to: [to],
        subject,
        html,
        text,
      }),
    })
    if (!response.ok) return { ok: false, code: 'email_failed' }
    return { ok: true }
  } catch {
    return { ok: false, code: 'email_failed' }
  }
}

const handleRequest = async (res, body) => {
  const phone = normalizePhone(body.phone)
  if (!validPhone(phone)) {
    return sendJson(res, 400, { ok: false, code: 'invalid_phone' })
  }

  const created = await callRpc('customer_otp_create', { p_phone: phone })
  if (!created?.ok) {
    const code = created?.code || 'supabase_error'
    if (code === 'no_account') return sendJson(res, 404, { ok: false, code })
    if (code === 'no_email') return sendJson(res, 400, { ok: false, code })
    if (code === 'cooldown' || code === 'rate_limited' || code === 'too_many_attempts') {
      return sendJson(res, 429, { ok: false, code, retryAfter: Number(created?.retry_after) || 60 })
    }
    if (code === 'invalid_phone') return sendJson(res, 400, { ok: false, code })
    if (code === 'service_role_missing' || code === 'rpc_missing') {
      return sendJson(res, 503, { ok: false, code })
    }
    return sendJson(res, 502, { ok: false, code: 'supabase_error' })
  }

  const mail = await sendOtpEmail({ to: created.email, name: created.name, code: created.code })
  if (!mail.ok) {
    // Do not leave an undelivered code blocking the 45 second cooldown.
    await callRpc('customer_otp_delete', { p_otp_id: created.otp_id })
    return sendJson(res, mail.code === 'email_not_configured' ? 503 : 502, {
      ok: false,
      code: mail.code,
    })
  }

  return sendJson(res, 200, {
    ok: true,
    email: maskEmail(created.email),
    expiresIn: 600,
    cooldown: 45,
  })
}

const handleVerify = async (res, body) => {
  const phone = normalizePhone(body.phone)
  const code = String(body.code || '').replace(/\s+/g, '')
  if (!validPhone(phone)) return sendJson(res, 400, { ok: false, code: 'invalid_phone' })
  if (!/^\d{6}$/.test(code)) return sendJson(res, 400, { ok: false, code: 'invalid_code' })

  const result = await callRpc('customer_otp_verify', { p_phone: phone, p_code: code })
  if (!result?.ok) {
    const codeOut = result?.code || 'supabase_error'
    if (codeOut === 'invalid_code') return sendJson(res, 400, { ok: false, code: codeOut })
    if (codeOut === 'expired') return sendJson(res, 410, { ok: false, code: codeOut })
    if (codeOut === 'too_many_attempts') return sendJson(res, 429, { ok: false, code: codeOut })
    if (codeOut === 'no_code' || codeOut === 'invalid_phone') {
      return sendJson(res, 400, { ok: false, code: codeOut })
    }
    if (codeOut === 'service_role_missing' || codeOut === 'rpc_missing') {
      return sendJson(res, 503, { ok: false, code: codeOut })
    }
    return sendJson(res, 502, { ok: false, code: 'supabase_error' })
  }

  return sendJson(res, 200, {
    ok: true,
    ticket: result.ticket,
    expiresIn: Number(result.expires_in) || 900,
  })
}

const handleReset = async (res, body) => {
  const ticket = String(body.ticket || '').trim()
  const password = String(body.password || '')
  if (!ticket) return sendJson(res, 400, { ok: false, code: 'invalid_ticket' })
  if (password.length < 6) return sendJson(res, 400, { ok: false, code: 'weak_password' })
  if (password.length > 72) return sendJson(res, 400, { ok: false, code: 'password_too_long' })

  const result = await callRpc('customer_reset_password', {
    p_ticket: ticket,
    p_new_password: password,
  })
  if (!result?.ok) {
    const codeOut = result?.code || 'supabase_error'
    if (codeOut === 'weak_password' || codeOut === 'invalid_ticket') {
      return sendJson(res, 400, { ok: false, code: codeOut })
    }
    if (codeOut === 'service_role_missing' || codeOut === 'rpc_missing') {
      return sendJson(res, 503, { ok: false, code: codeOut })
    }
    return sendJson(res, 502, { ok: false, code: 'supabase_error' })
  }

  return sendJson(res, 200, { ok: true })
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'method_not_allowed' })
  }

  const body = await readJsonBody(req)
  const action = String(body.action || '').trim()

  if (action === 'request') return handleRequest(res, body)
  if (action === 'verify') return handleVerify(res, body)
  if (action === 'reset') return handleReset(res, body)

  return sendJson(res, 400, { ok: false, code: 'bad_request' })
}
