import { getSupabase } from '../lib/supabase'

// Admin client for /api/social/posts. The Supabase access token proves the
// caller is an admin; the Facebook Page token never reaches the browser.

const adminToken = async () => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return ''
  const { data } = await supabase.auth.getSession()
  return data?.session?.access_token || ''
}

const requestSocial = async (method, body) => {
  const token = await adminToken()
  if (!token) {
    const error = new Error('অ্যাডমিন লগইন প্রয়োজন। আবার লগইন করে চেষ্টা করুন।')
    error.code = 'no_session'
    throw error
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 70000)
  try {
    const response = await fetch('/api/social/posts', {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: 'no-store',
      signal: controller.signal,
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.ok) {
      const error = new Error(
        data?.message || `Social API request failed (HTTP ${response.status}).`
      )
      error.code = data?.code || 'api_error'
      error.status = response.status
      throw error
    }
    return data
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('Facebook অনুরোধ সময়মতো শেষ হয়নি। আবার চেষ্টা করুন।')
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export const fetchSocialState = () => requestSocial('GET')

export const socialAction = (action, payload = {}) =>
  requestSocial('POST', { action, ...payload })
