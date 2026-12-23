// Shared, short-lived cache for the public storefront rows.
//
// `store_public` is a view and a full products row is a few megabytes, so every
// crawler hit on the sitemap or on a product URL used to re-read the same data
// from Supabase. Caching it for a minute inside the serverless instance (and
// reusing an in-flight request) keeps those responses fast and protects the
// database from a burst of crawler traffic.

import { getSupabaseConfig } from './resellerhub.js'

const CACHE_TTL_MS = 60 * 1000

// key -> { value, at }
const cache = new Map()
// key -> Promise (shared by everyone asking for the same row right now)
const inflight = new Map()

const parseValue = (value) => {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

const fetchWithTimeout = async (url, options, timeoutMs = 8000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

const fetchRow = async (url, apiKey, key) => {
  const endpoint = `${url}/rest/v1/store_public?select=key,value&key=eq.${encodeURIComponent(key)}`
  const response = await fetchWithTimeout(endpoint, {
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    },
  })
  if (!response.ok) throw new Error(`store_public ${response.status}`)
  const rows = await response.json()
  if (!Array.isArray(rows) || !rows[0]) return null
  return parseValue(rows[0].value)
}

/** One public store row, cached for a minute. Returns stale data on failure. */
export const getPublicRow = async (key) => {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value
  if (inflight.has(key)) return inflight.get(key)

  const { url, anonKey, serviceKey } = getSupabaseConfig()
  const apiKey = anonKey || serviceKey
  if (!url || !apiKey) return hit ? hit.value : null

  const request = fetchRow(url, apiKey, key)
    .then((value) => {
      if (value !== null) cache.set(key, { value, at: Date.now() })
      return value
    })
    .catch(() => (hit ? hit.value : null))
    .finally(() => {
      inflight.delete(key)
    })

  inflight.set(key, request)
  return request
}

/** Several public store rows at once, each cached independently. */
export const getPublicRows = async (keys) => {
  const list = Array.isArray(keys) ? keys : []
  const pairs = await Promise.all(
    list.map(async (key) => [key, await getPublicRow(key)])
  )
  return Object.fromEntries(pairs)
}
