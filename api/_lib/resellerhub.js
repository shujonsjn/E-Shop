const DEFAULT_API_BASE = 'https://resellerhubbd.com/api/v1'

const env = (name) => String(process.env[name] || '').trim()

export const getSupabaseConfig = () => {
  const url = env('SUPABASE_URL') || env('VITE_SUPABASE_URL')
  const anonKey = env('SUPABASE_ANON_KEY') || env('VITE_SUPABASE_ANON_KEY')
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
  return { url, anonKey, serviceKey }
}

export const getResellerHubConfig = () => {
  const key = env('RESELLERHUB_API_KEY')
  const base = (env('RESELLERHUB_API_BASE') || DEFAULT_API_BASE).replace(/\/+$/, '')
  return { key, base }
}

export const redact = (value) => {
  const { key } = getResellerHubConfig()
  let text = String(value ?? '')
  if (key) text = text.split(key).join('[redacted]')
  return text.slice(0, 600)
}

export const sendJson = (res, status, body) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

export const readJsonBody = async (req) => {
  if (req.body && typeof req.body === 'object') return req.body
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text) return {}
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

const fetchWithTimeout = async (url, options = {}, timeoutMs = 25000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

export const verifyAdmin = async (req) => {
  const { url, anonKey } = getSupabaseConfig()
  const authorization = String(req.headers?.authorization || '')
  if (!url || !anonKey || !authorization.toLowerCase().startsWith('bearer ')) return null
  try {
    const response = await fetchWithTimeout(`${url}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: authorization,
      },
    })
    if (!response.ok) return null
    const user = await response.json()
    const role = user?.app_metadata?.role || user?.role
    return role === 'admin' ? user : null
  } catch {
    return null
  }
}

export const isCronRequest = (req) => {
  const secret = env('CRON_SECRET')
  if (!secret) return false
  const authorization = String(req.headers?.authorization || '')
  const headerSecret = String(req.headers?.['x-cron-secret'] || '')
  return authorization === `Bearer ${secret}` || headerSecret === secret
}

export const fetchSupplierFeed = async () => {
  const { key, base } = getResellerHubConfig()
  if (!key) {
    return {
      ok: false,
      code: 'not_configured',
      message:
        'RESELLERHUB_API_KEY is not set on the server. Add it in Vercel → Settings → Environment Variables.',
    }
  }
  try {
    const response = await fetchWithTimeout(`${base}/products?key=${encodeURIComponent(key)}`, {
      headers: { Accept: 'application/json' },
    })
    const text = await response.text()
    if (!response.ok) {
      return {
        ok: false,
        code: 'supplier_error',
        message: `ResellerHub feed returned HTTP ${response.status}: ${redact(text)}`,
      }
    }
    const data = JSON.parse(text)
    if (!data || !Array.isArray(data.products)) {
      return {
        ok: false,
        code: 'supplier_error',
        message: 'ResellerHub feed did not contain a products array.',
      }
    }
    return { ok: true, data }
  } catch (error) {
    return {
      ok: false,
      code: 'network_error',
      message: `Could not reach ResellerHub: ${redact(error?.message || error)}`,
    }
  }
}

export const forwardSupplierOrder = async (payload) => {
  const { key, base } = getResellerHubConfig()
  if (!key) {
    return {
      ok: false,
      code: 'not_configured',
      message:
        'RESELLERHUB_API_KEY is not set on the server. Add it in Vercel → Settings → Environment Variables.',
    }
  }
  try {
    const response = await fetchWithTimeout(`${base}/orders?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { raw: redact(text) }
    }
    if (!response.ok) {
      return {
        ok: false,
        code: 'supplier_error',
        message: `ResellerHub order API returned HTTP ${response.status}: ${redact(text)}`,
        data,
      }
    }
    return { ok: true, data }
  } catch (error) {
    return {
      ok: false,
      code: 'network_error',
      message: `Could not reach ResellerHub: ${redact(error?.message || error)}`,
    }
  }
}

export const getOrderByPhone = async (orderId, phone) => {
  const { url, anonKey } = getSupabaseConfig()
  if (!url || !anonKey) return { ok: false, code: 'not_configured', order: null }
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/rpc/track_order`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_id: Number(orderId), p_phone: String(phone || '') }),
    })
    if (!response.ok) {
      return { ok: false, code: 'supabase_error', order: null }
    }
    const data = await response.json()
    return { ok: true, order: data || null }
  } catch {
    return { ok: false, code: 'network_error', order: null }
  }
}

export const readProductsStore = async (service = false) => {
  const { url, anonKey, serviceKey } = getSupabaseConfig()
  const key = service ? serviceKey : anonKey
  if (!url || !key) return { ok: false, products: null }
  try {
    const response = await fetchWithTimeout(
      `${url}/rest/v1/store?key=eq.products&select=value`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
        },
      }
    )
    if (!response.ok) return { ok: false, products: null }
    const rows = await response.json()
    return { ok: true, products: Array.isArray(rows?.[0]?.value) ? rows[0].value : [] }
  } catch {
    return { ok: false, products: null }
  }
}

export const readStoreRow = async (name, service = false) => {
  const { url, anonKey, serviceKey } = getSupabaseConfig()
  const key = service ? serviceKey : anonKey
  if (!url || !key) return { ok: false, value: null }
  try {
    const response = await fetchWithTimeout(
      `${url}/rest/v1/store?key=eq.${encodeURIComponent(name)}&select=value,updated_at`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
        },
      }
    )
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      return {
        ok: false,
        code: 'supabase_error',
        status: response.status,
        message: redact(text) || `HTTP ${response.status}`,
        value: null,
        updatedAt: null,
      }
    }
    const rows = await response.json()
    return {
      ok: true,
      value: rows?.[0]?.value ?? null,
      updatedAt: rows?.[0]?.updated_at ?? null,
    }
  } catch (error) {
    return {
      ok: false,
      code: 'network_error',
      message: redact(error?.message || error),
      value: null,
      updatedAt: null,
    }
  }
}

// Update a row only if nobody else has written it since it was read. The
// image migration uses this so two overlapping invocations, or an admin save
// landing mid-run, cannot overwrite each other's changes.
export const writeStoreRowIfUnchanged = async (name, value, expectedUpdatedAt) => {
  const { url, serviceKey } = getSupabaseConfig()
  if (!url || !serviceKey) {
    return { ok: false, code: 'service_role_missing', message: 'Service role is not set.' }
  }
  if (!expectedUpdatedAt) {
    return { ok: false, code: 'missing_version', message: 'Row version is unknown.' }
  }
  try {
    const response = await fetchWithTimeout(
      `${url}/rest/v1/store?key=eq.${encodeURIComponent(name)}&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}`,
      {
        method: 'PATCH',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        },
        body: JSON.stringify({ value }),
      }
    )
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      return {
        ok: false,
        code: 'supabase_error',
        status: response.status,
        message: redact(text) || `HTTP ${response.status}`,
      }
    }
    const rows = await response.json().catch(() => null)
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, code: 'conflict', message: 'Row changed while saving.' }
    }
    return { ok: true, updatedAt: rows[0]?.updated_at ?? null }
  } catch (error) {
    return {
      ok: false,
      code: 'network_error',
      message: redact(error?.message || error),
    }
  }
}

export const writeStoreRow = async (name, value) => {
  const { url, serviceKey } = getSupabaseConfig()
  if (!url || !serviceKey) {
    return {
      ok: false,
      code: 'service_role_missing',
      message:
        'SUPABASE_SERVICE_ROLE_KEY is not set. The daily cron needs it to write the cloud catalogue.',
    }
  }
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/store?on_conflict=key`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({ key: name, value, updated_at: new Date().toISOString() }),
    })
    if (!response.ok) {
      const text = await response.text()
      return { ok: false, code: 'supabase_error', message: redact(text) }
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, code: 'network_error', message: redact(error?.message || error) }
  }
}

// The supplier status lives inside `orders.data.supplierOrder`. The service
// role can update the whole row; the id + phone RPC (supabase/order-supplier.sql)
// can update only that one field and needs no secret in the customer's browser.
const updateSupplierViaRpc = async (orderId, phone, supplierOrder) => {
  const { url, anonKey } = getSupabaseConfig()
  if (!url || !anonKey || !phone || !supplierOrder) {
    return { ok: false, code: 'not_configured' }
  }
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/rpc/set_order_supplier`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_id: Number(orderId),
        p_phone: String(phone),
        p_supplier: supplierOrder,
      }),
    })
    if (response.status === 404) return { ok: false, code: 'rpc_missing' }
    if (!response.ok) return { ok: false, code: 'rpc_error' }
    const data = await response.json().catch(() => false)
    return data === true ? { ok: true, via: 'rpc' } : { ok: false, code: 'rpc_rejected' }
  } catch {
    return { ok: false, code: 'network_error' }
  }
}

/**
 * Can the supplier status be saved without shipping a secret to the browser?
 * The service role can always write; otherwise the id + phone RPC must exist.
 * The probe uses a non-existent order id, so it never changes real data.
 */
export const canPersistSupplierStatus = async () => {
  const { url, anonKey, serviceKey } = getSupabaseConfig()
  if (url && serviceKey) return { ok: true, via: 'service_role' }
  if (!url || !anonKey) return { ok: false, code: 'not_configured' }
  try {
    const response = await fetchWithTimeout(`${url}/rest/v1/rpc/set_order_supplier`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_id: 0, p_phone: '0000000000', p_supplier: { probe: true } }),
    })
    if (response.status === 404) return { ok: false, code: 'rpc_missing' }
    return { ok: response.ok, code: response.ok ? null : 'rpc_error' }
  } catch {
    return { ok: false, code: 'network_error' }
  }
}

export const updateOrderSupplier = async (orderId, orderData, phone) => {
  const { url, serviceKey } = getSupabaseConfig()
  if (url && serviceKey) {
    try {
      const response = await fetchWithTimeout(
        `${url}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`,
        {
          method: 'PATCH',
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({ data: orderData, updated_at: new Date().toISOString() }),
        }
      )
      if (response.ok) return { ok: true, via: 'service_role' }
    } catch {
      /* fall through to the id + phone RPC */
    }
  }
  return updateSupplierViaRpc(orderId, phone, orderData?.supplierOrder)
}
