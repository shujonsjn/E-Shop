import { getSupabase, isSupabaseConfigured } from '../lib/supabase'

// Every admin-managed collection lives in one table (`store`) as jsonb so the
// whole app can sync without a schema change for each new field.
export const LOCAL_KEYS = {
  settings: 'gb_settings',
  products: 'gb_products',
  categories: 'gb_admin_categories',
  brands: 'gb_admin_brands',
  orders: 'shoeshop_orders',
  users: 'shoeshop_users',
  reviews: 'gb_reviews',
  pages: 'gb_admin_pages',
}

const lastSynced = new Map()
let remoteReady = false

// Counts local edits per key. If the admin edits/deletes something while the
// very first cloud pull is still in flight, that edit must not be overwritten
// by the (older) remote value the pull is about to return.
const editCounters = new Map()
const bumpEdit = (name) => editCounters.set(name, (editCounters.get(name) || 0) + 1)

// Site content, catalog and pages may only be written by a signed-in admin
// (enforced by Supabase RLS).
export const ADMIN_KEYS = new Set(['settings', 'products', 'categories', 'brands', 'pages'])

// Orders, customers and reviews have dedicated tables now (see
// supabase/security-v2.sql). They must never be copied into the shared
// `store` table again — that was the hole that let any visitor rewrite every
// order and read plaintext passwords.
export const LOCAL_ONLY = new Set(['orders', 'users', 'reviews'])
const STORE_KEYS = ['settings', 'products', 'categories', 'brands', 'pages']
const PRIVATE_TABLE = 'store'
const PUBLIC_TABLE = 'store_public'
const RETRY_DELAYS = [250, 700, 1500]
let adminSignedIn = false
let lastPullWasAdmin = false
let lastPullFailed = []
let activePull = null

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const storeTable = () => (adminSignedIn ? PRIVATE_TABLE : PUBLIC_TABLE)

// Fetch one row with retries. The shared store can occasionally hit a
// transient Supabase statement timeout, so a failed request is retried a few
// times instead of leaving a first-time visitor with an empty page.
const fetchStoreRow = async (name) => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) return { row: null, error: null }
  let lastError = null
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt += 1) {
    if (attempt > 0) await wait(RETRY_DELAYS[attempt - 1])
    try {
      const { data, error } = await supabase
        .from(storeTable())
        .select('key, value')
        .eq('key', name)
        .maybeSingle()
      if (!error) return { row: data && data.key ? data : null, error: null }
      lastError = error
    } catch (error) {
      lastError = error
    }
  }
  return { row: null, error: lastError }
}

// Guests can load the whole public catalog with one CDN-cached request instead
// of five direct Supabase queries. Any failure (local dev without the API,
// slow cold start, transient error) returns null and the caller falls back to
// reading the rows straight from Supabase.
const fetchPublicCatalog = async () => {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), 10000) : null
  try {
    const response = await fetch('/api/catalog', {
      headers: { Accept: 'application/json' },
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!response.ok) return null
    const body = await response.json()
    if (!body || body.ok !== true || !body.rows || typeof body.rows !== 'object') return null
    return body.rows
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Called by AuthContext whenever the Supabase admin session changes. */
export const setAdminSignedIn = (value) => {
  adminSignedIn = Boolean(value)
}

export const readLocal = (name) => {
  try {
    const raw = localStorage.getItem(LOCAL_KEYS[name])
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export const writeLocal = (name, value) => {
  // JSON.stringify(undefined) is undefined, which localStorage turns into the
  // string "undefined". That corrupted the catalog cache and made every product
  // disappear, so undefined is never a valid value to persist.
  if (value === undefined) return false
  try {
    localStorage.setItem(LOCAL_KEYS[name], JSON.stringify(value))
    return true
  } catch (error) {
    // Usually the 5 MB quota: settings/products still save to the cloud below,
    // and Admin -> Site Content can move base64 images out to free space.
    console.warn(`[store] could not cache "${name}" locally: ${error.message}`)
    return false
  }
}

// Postgres `jsonb` reorders object keys, so a plain JSON.stringify of the
// remote row will never equal the local object even when the data is the same.
// That mismatch used to cause an endless write -> realtime -> write echo loop.
// Comparable values are therefore serialised with sorted keys.
const stableStringify = (value) => {
  const seen = new WeakSet()
  const walk = (v) => {
    if (v === null || typeof v !== 'object') return v
    if (seen.has(v)) return null
    seen.add(v)
    if (Array.isArray(v)) return v.map(walk)
    return Object.keys(v)
      .sort()
      .reduce((acc, key) => {
        acc[key] = walk(v[key])
        return acc
      }, {})
  }
  try {
    return JSON.stringify(walk(value))
  } catch {
    return ''
  }
}

const remember = (name, value) => {
  lastSynced.set(name, stableStringify(value))
}

// Writes are debounced per key and then executed strictly one after another.
// Without this, typing in a field fires many saves and a slower earlier
// request can land after a newer one, reverting the value everywhere.
const pendingValues = new Map()
const pushTimers = new Map()
const pushChains = new Map()

// Admin saves made before the first cloud pull finishes are cached locally and
// queued here, then pushed once the pull is done. Without this, a price typed
// right after opening the panel looked saved but was replaced by the older
// cloud row on the next load.
const pendingLocalWrites = new Map()

// Admin edits are held here until the owner presses a Save button. Nothing is
// written to localStorage or the cloud while a value is staged, so a mistyped
// price or a half-uploaded banner never goes live on its own.
const stagedValues = new Map()
const stageListeners = new Set()

const notifyStage = () => {
  stageListeners.forEach((listener) => {
    try {
      listener()
    } catch {
      /* ignore */
    }
  })
}

/** Subscribe to staged/dirty changes. Returns an unsubscribe function. */
export const subscribeStage = (listener) => {
  stageListeners.add(listener)
  return () => stageListeners.delete(listener)
}

export const hasStaged = (name) => stagedValues.has(name)
export const getStaged = (name) => stagedValues.get(name)
export const stagedKeys = () => Array.from(stagedValues.keys())

/**
 * Keeps an admin change in memory only. Returns true when the value really
 * differs from what is already stored on this device.
 */
export const stageStore = (name, value) => {
  bumpEdit(name)
  const saved = readLocal(name)
  if (stableStringify(saved) === stableStringify(value)) {
    if (stagedValues.delete(name)) notifyStage()
    return false
  }
  stagedValues.set(name, value)
  notifyStage()
  return true
}

/** Removes staged values without touching localStorage. */
export const clearStaged = (name) => {
  if (name == null) {
    const had = stagedValues.size > 0
    stagedValues.clear()
    if (had) notifyStage()
    return
  }
  if (stagedValues.delete(name)) notifyStage()
}

/** Persists one staged row (local cache + cloud). */
export const commitStaged = (name) => {
  if (!stagedValues.has(name)) return true
  const value = stagedValues.get(name)
  stagedValues.delete(name)
  notifyStage()
  return saveStore(name, value)
}

/** Persists every staged row at once. Returns true when nothing failed. */
export const commitAllStaged = () => {
  let ok = true
  stagedKeys().forEach((name) => {
    if (!commitStaged(name)) ok = false
  })
  return ok
}

/**
 * Throws away staged edits and tells the providers to reload the last saved
 * values from localStorage.
 */
export const discardStaged = (names) => {
  const list = names == null ? stagedKeys() : Array.isArray(names) ? names : [names]
  let changed = false
  list.forEach((name) => {
    if (stagedValues.delete(name)) changed = true
  })
  if (!changed) return
  notifyStage()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gb:remote', { detail: list }))
  }
}

// Tell search engines (IndexNow: Bing, Yandex, Seznam, Naver) about URLs that
// changed when the admin saves public catalogue content. Pings are debounced
// so quick successive edits only send one request. Failures are silent — the
// sitemap and normal crawling still pick the changes up.
const INDEXNOW_KEYS = new Set(['products', 'categories', 'brands', 'pages'])
const INDEXNOW_DEBOUNCE_MS = 15000
let indexNowTimer = null
const pendingIndexNowKeys = new Set()

const flushIndexNow = async () => {
  indexNowTimer = null
  const keys = Array.from(pendingIndexNowKeys)
  pendingIndexNowKeys.clear()
  if (keys.length === 0) return
  try {
    const supabase = await getSupabase().catch(() => null)
    const session = supabase
      ? await supabase.auth.getSession().catch(() => null)
      : null
    const token = session?.data?.session?.access_token || ''
    if (!token) return
    const response = await fetch('/api/sitemap', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ keys }),
    })
    if (!response.ok) {
      console.warn(`[indexnow] submit failed: HTTP ${response.status}`)
    }
  } catch (error) {
    console.warn(`[indexnow] submit failed: ${error?.message || error}`)
  }
}

const scheduleIndexNow = (name) => {
  if (!INDEXNOW_KEYS.has(name)) return
  if (typeof window === 'undefined' || typeof fetch !== 'function') return
  pendingIndexNowKeys.add(name)
  if (indexNowTimer) clearTimeout(indexNowTimer)
  indexNowTimer = setTimeout(flushIndexNow, INDEXNOW_DEBOUNCE_MS)
}

const pushRow = (name, value) => {
  if (!isSupabaseConfigured) return
  pendingValues.set(name, value)
  if (pushTimers.has(name)) clearTimeout(pushTimers.get(name))
  pushTimers.set(
    name,
    setTimeout(() => {
      pushTimers.delete(name)
      const latest = pendingValues.get(name)
      pendingValues.delete(name)
      if (latest === undefined) return

      const run = async () => {
        const supabase = await getSupabase().catch(() => null)
        if (!supabase) {
          lastSynced.delete(name)
          return
        }
        const { error } = await supabase
          .from('store')
          .upsert(
            { key: name, value: latest, updated_at: new Date().toISOString() },
            { onConflict: 'key' }
          )
        if (error) {
          lastSynced.delete(name)
          console.warn(`[supabase] could not save "${name}": ${error.message}`)
        } else {
          scheduleIndexNow(name)
        }
      }

      const previous = pushChains.get(name) || Promise.resolve()
      const next = previous.then(run, run)
      pushChains.set(name, next)
      next.finally(() => {
        if (pushChains.get(name) === next) pushChains.delete(name)
      })
    }, 200)
  )
}

/** Writes locally right away and mirrors to Supabase when configured. */
export const saveStore = (name, value) => {
  if (value === undefined) return false
  // A full localStorage must not block the cloud save: the admin's change is
  // still valid, it just cannot be cached on this device.
  const storedLocally = writeLocal(name, value)
  bumpEdit(name)
  // Device-local collections (orders/users/reviews) never leave the browser.
  if (LOCAL_ONLY.has(name)) return storedLocally
  if (!isSupabaseConfigured) return storedLocally
  // Until the first pull finishes, only cache locally; otherwise bundled
  // defaults would overwrite the shared data before it has been fetched. The
  // value is remembered so it is uploaded as soon as the pull completes.
  if (!remoteReady) {
    if (ADMIN_KEYS.has(name)) pendingLocalWrites.set(name, value)
    return storedLocally
  }
  // Never try to write admin-only rows without an authenticated admin; RLS
  // would reject the request and the storefront would log errors on every load.
  if (ADMIN_KEYS.has(name) && !adminSignedIn) return storedLocally
  let json = ''
  try {
    json = stableStringify(value)
  } catch {
    return storedLocally
  }
  if (lastSynced.get(name) === json) return storedLocally
  lastSynced.set(name, json)
  pushRow(name, value)
  return storedLocally
}

/** Reads one row straight from the cloud without touching the local cache. */
export const readRemote = async (name) => {
  const { row, error } = await fetchStoreRow(name)
  if (error) return null
  return row && row.value !== undefined ? row.value : null
}

/** Whether the latest pull loaded the full (admin) store without any failure. */
export const adminStoreStatus = () => ({
  loaded: lastPullWasAdmin && lastPullFailed.length === 0,
  failed: [...lastPullFailed],
})

const pullStoreInternal = async () => {
  const supabase = await getSupabase().catch(() => null)
  if (!supabase) {
    remoteReady = true
    lastPullWasAdmin = false
    lastPullFailed = []
    return { changed: [], failed: [] }
  }
  let isAdmin = false
  try {
    const { data: sessionData } = await supabase.auth.getSession()
    isAdmin = sessionData?.session?.user?.app_metadata?.role === 'admin'
  } catch {
    isAdmin = false
  }
  adminSignedIn = isAdmin

  // Snapshot the edit counters before waiting for the network, so an edit made
  // during the request can be detected and kept instead of being overwritten.
  const countersBeforePull = new Map(editCounters)
  const publicRows = isAdmin ? null : await fetchPublicCatalog()
  const results = publicRows
    ? STORE_KEYS.map((key) => ({
        key,
        row: publicRows[key] == null ? null : { key, value: publicRows[key] },
        error: null,
      }))
    : await Promise.all(
        STORE_KEYS.map(async (key) => ({ key, ...(await fetchStoreRow(key)) }))
      )
  const failed = results.filter((result) => result.error).map((result) => result.key)
  results.forEach((result) => {
    if (!result.error) return
    const message = result.error?.message || String(result.error)
    console.warn(`[supabase] could not load store "${result.key}": ${message}`)
  })
  lastPullWasAdmin = isAdmin
  lastPullFailed = failed

  const data = results.filter((result) => result.row).map((result) => result.row)
  if (data.length === 0) {
    remoteReady = true
    return { changed: [], failed }
  }

  const editedDuringPull = (key) => (editCounters.get(key) || 0) !== (countersBeforePull.get(key) || 0)
  const dirtyKeys = []
  const changed = []
  const remoteValues = new Map()

  data.forEach((row) => {
    if (!(row.key in LOCAL_KEYS)) return
    // Orders/users/reviews are owned by their own tables now.
    if (LOCAL_ONLY.has(row.key)) return
    remoteValues.set(row.key, row.value)
    // The admin has unsaved edits for this row; keep the draft on screen.
    if (stagedValues.has(row.key)) return
    // A save was made before this pull even started (or while it was running):
    // the local value is newer than the row we just read, so keep it and upload.
    if (pendingLocalWrites.has(row.key)) {
      dirtyKeys.push(row.key)
      return
    }
    // The user changed this row after the pull started: their version wins.
    if (editedDuringPull(row.key)) {
      dirtyKeys.push(row.key)
      return
    }
    const current = readLocal(row.key)
    if (stableStringify(current) === stableStringify(row.value)) {
      remember(row.key, row.value)
      return
    }
    if (writeLocal(row.key, row.value)) {
      remember(row.key, row.value)
      changed.push(row.key)
    }
  })

  // Deliberately no "upload the bundled defaults" step here. It used to copy
  // whatever the old demo catalog left in localStorage into the cloud on a
  // fresh project, which made deleted demo products/categories/brands come
  // back on every device. Data is only uploaded when an admin explicitly
  // saves it (saveStore), or via the explicit "Import from Catalog" action.
  remoteReady = true

  // Rows the user edited while the pull was in flight — and rows saved before
  // it even started — are now safe to upload.
  const uploadNames = new Set(dirtyKeys)
  pendingLocalWrites.forEach((_value, name) => uploadNames.add(name))
  pendingLocalWrites.clear()
  uploadNames.forEach((name) => {
    if (stagedValues.has(name)) return
    const local = readLocal(name)
    if (local === null || local === undefined) return
    // Nothing actually differs from the cloud copy — skip the extra write.
    if (remoteValues.has(name) && stableStringify(local) === stableStringify(remoteValues.get(name))) {
      return
    }
    saveStore(name, local)
  })

  return { changed, failed }
}

const runPull = () => {
  if (!activePull) {
    activePull = pullStoreInternal().finally(() => {
      activePull = null
    })
  }
  return activePull
}

/** Pulls remote rows into localStorage. Returns the list of keys that changed. */
export const pullStore = async () => {
  const result = await runPull()
  return result.changed
}

/** Same as pullStore(), plus which keys failed so the admin gate can retry. */
export const pullStoreWithStatus = () => runPull()

/** Live updates for other browsers/tabs. Returns an unsubscribe function. */
export const subscribeStore = (onChange) => {
  if (!isSupabaseConfigured) return () => {}
  // Only admins can read the base `store` table; guests read the sanitized
  // `store_public` view, which Realtime cannot subscribe to. Opening a table
  // subscription as a guest would just be rejected by RLS, so wait until an
  // admin session exists and tear it down again on sign-out.
  let channel = null
  let client = null
  let authSub = null
  let disposed = false

  const stop = () => {
    if (!channel || !client) return
    try {
      client.removeChannel(channel)
    } catch {
      /* ignore */
    }
    channel = null
  }

  const start = () => {
    if (disposed || channel || !adminSignedIn || !client) return
    try {
      channel = client
        .channel('store-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'store' }, (payload) => {
          const row = payload.new
          if (!row || !(row.key in LOCAL_KEYS)) return
          if (LOCAL_ONLY.has(row.key)) return
          // Realtime UPDATE payloads may contain only the changed columns (for
          // example updated_at). Writing that would store `undefined` and wipe
          // the cached row, so wait for the next full pull instead.
          if (row.value === undefined) return
          // Never overwrite an admin's unsaved draft with someone else's save.
          if (stagedValues.has(row.key)) return
          remember(row.key, row.value)
          if (writeLocal(row.key, row.value)) onChange?.(row.key)
        })
        .subscribe()
    } catch {
      channel = null
    }
  }

  const connect = async () => {
    client = await getSupabase().catch(() => null)
    if (!client || disposed) return

    if (!adminSignedIn) {
      try {
        const { data } = await client.auth.getSession()
        adminSignedIn = data?.session?.user?.app_metadata?.role === 'admin'
      } catch {
        adminSignedIn = false
      }
    }
    if (disposed) return
    if (adminSignedIn) start()

    try {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        adminSignedIn = session?.user?.app_metadata?.role === 'admin'
        if (adminSignedIn) start()
        else stop()
      })
      authSub = data?.subscription || null
    } catch {
      /* ignore */
    }

    if (disposed) {
      stop()
      try {
        authSub?.unsubscribe()
      } catch {
        /* ignore */
      }
      authSub = null
    }
  }
  connect()

  return () => {
    disposed = true
    stop()
    try {
      authSub?.unsubscribe()
    } catch {
      /* ignore */
    }
  }
}
