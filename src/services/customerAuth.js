// Customer account calls backed by Supabase (supabase/customer-accounts.sql)
// and the password-recovery API endpoint (api/account/recovery.js).
//
// Public account RPCs are safe to call with the anon key: passwords are hashed
// with bcrypt inside Postgres and the OTP RPCs are not callable from the
// browser at all (service_role only).

import { getSupabase, isSupabaseConfigured } from '../lib/supabase'

// The account RPCs need the cloud backend; check configuration synchronously
// so the sign-in screen can still offer local fallback while the SDK loads.
export const serverAccountsAvailable = () => isSupabaseConfigured

const callRpc = async (name, args) => {
  if (!serverAccountsAvailable()) return { ok: false, code: 'not_configured' }
  try {
    const supabase = await getSupabase()
    if (!supabase) return { ok: false, code: 'not_configured' }
    const { data, error } = await supabase.rpc(name, args)
    if (error) {
      const text = `${error.code || ''} ${error.message || ''}`.toLowerCase()
      if (text.includes('pgrst202') || text.includes('could not find the function') || text.includes('does not exist')) {
        return { ok: false, code: 'rpc_missing' }
      }
      return { ok: false, code: 'network_error' }
    }
    if (!data || typeof data !== 'object') return { ok: false, code: 'network_error' }
    return data
  } catch {
    return { ok: false, code: 'network_error' }
  }
}

export const registerCustomer = ({ name, phone, email, password, legacyId }) =>
  callRpc('customer_register', {
    p_name: name,
    p_phone: phone,
    p_email: email || '',
    p_password: password,
    p_legacy_id: legacyId ? String(legacyId) : null,
  })

export const loginCustomer = (phone, password) =>
  callRpc('customer_login', { p_phone: phone, p_password: password })

export const updateCustomerProfile = ({ phone, password, name, newPhone, email, address }) =>
  callRpc('customer_update_profile', {
    p_phone: phone,
    p_password: password,
    p_name: name || '',
    p_new_phone: newPhone || phone,
    p_email: email || '',
    p_address: address || '',
  })

const recoveryBase = () => {
  const base = import.meta.env.BASE_URL || '/'
  return base.endsWith('/') ? base : `${base}/`
}

const callRecovery = async (payload) => {
  try {
    const response = await fetch(`${recoveryBase()}api/account/recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }
    if (!data || typeof data !== 'object') return { ok: false, code: 'network_error' }
    return data
  } catch {
    return { ok: false, code: 'network_error' }
  }
}

export const requestPasswordResetOtp = (phone) =>
  callRecovery({ action: 'request', phone })

export const verifyPasswordResetOtp = (phone, code) =>
  callRecovery({ action: 'verify', phone, code })

export const resetPasswordWithTicket = (ticket, password) =>
  callRecovery({ action: 'reset', ticket, password })
