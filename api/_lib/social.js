// Facebook Page auto-posting queue and Meta Graph API client.
//
// Design notes:
// - The queue lives in the existing Supabase `store` table under the key
//   `social_posts`, so it survives deployments and is shared by the admin
//   panel and the daily Vercel Cron.
// - Meta publishes posts natively at `scheduled_publish_time`; we do not need
//   a per-minute cron worker (Vercel Hobby only allows daily crons). The daily
//   cron only tops up the queue and schedules new posts on Facebook.
// - The Page Access Token is read from server-only environment variables and
//   is never sent to the browser. Errors are redacted before they are stored.
// - Writes use optimistic locking on the row's `updated_at` so an admin action
//   and the cron cannot overwrite each other's queue changes.

import {
  readStoreRow,
  writeStoreRow,
  writeStoreRowIfUnchanged,
} from './resellerhub.js'
import {
  buildSocialPlan,
  normalizeSocialSettings,
} from '../../shared/social-plan.js'

const ROW_KEY = 'social_posts'
const GRAPH_BASE = 'https://graph.facebook.com'
const DEFAULT_GRAPH_VERSION = 'v27.0'
const MIN_LEAD_MS = 15 * 60 * 1000
const MAX_LEAD_MS = 30 * 24 * 60 * 60 * 1000
const LOCK_TTL_MS = 3 * 60 * 1000
const MAX_CAPTION_LENGTH = 5000
const MAX_IMAGE_URL_LENGTH = 2000
const MAX_POST_IMAGES = 10
const MAX_SYNC_GRAPH_CALLS = 36
const MAX_POSTS = 250
const HISTORY_DAYS = 90

const env = (name) => String(process.env[name] || '').trim()

const fail = (message, code = 'error', status = 400) => ({
  ok: false,
  code,
  status,
  message,
})

export const getMetaConfig = () => {
  const pageId = env('META_PAGE_ID')
  const token = env('META_PAGE_ACCESS_TOKEN')
  const version =
    env('META_GRAPH_VERSION').replace(/^\/+/, '') || DEFAULT_GRAPH_VERSION
  return {
    pageId,
    token,
    version,
    configured: Boolean(pageId && token),
  }
}

const redactToken = (value, extraTokens = []) => {
  const { token } = getMetaConfig()
  const secrets = [token, ...extraTokens].filter(Boolean)
  let text = String(value || '')
  secrets.forEach((secret) => {
    text = text.split(secret).join('[redacted]')
  })
  return text.slice(0, 700)
}

const graphRequest = async (
  path,
  { method = 'GET', params = {}, timeoutMs = 15000, token: tokenOverride } = {}
) => {
  const config = getMetaConfig()
  if (!config.configured) {
    return fail(
      'Facebook Page connection is not configured. Add META_PAGE_ID and META_PAGE_ACCESS_TOKEN in Vercel.',
      'not_configured',
      503
    )
  }

  const authToken = String(tokenOverride || config.token).trim()
  const cleanPath = String(path || '').replace(/^\/+/, '')
  let url = `${GRAPH_BASE}/${config.version}/${cleanPath}`
  const init = {
    method,
    headers: {
      Authorization: `Bearer ${authToken}`,
      Accept: 'application/json',
    },
  }

  if (method === 'GET') {
    const query = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) query.set(key, String(value))
    })
    const qs = query.toString()
    if (qs) url += `?${qs}`
  } else {
    const body = new URLSearchParams()
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) body.set(key, String(value))
    })
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded'
    init.body = body.toString()
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const text = await response.text().catch(() => '')
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }

    if (!response.ok || data?.error) {
      const error = data?.error || {}
      const httpStatus = response.status
      const graphCode = Number(error.code) || null
      const permanent =
        graphCode === 190 ||
        graphCode === 200 ||
        graphCode === 10 ||
        graphCode === 102 ||
        httpStatus === 401 ||
        httpStatus === 403
      const message = redactToken(
        error.message ||
          data?.message ||
          `Facebook Graph API returned HTTP ${httpStatus}.`,
        [authToken]
      )
      return {
        ok: false,
        code: 'meta_error',
        status: 502,
        httpStatus,
        graphCode,
        graphSubcode: Number(error.error_subcode) || null,
        permanent,
        message,
      }
    }

    return { ok: true, data: data || {} }
  } catch (error) {
    return {
      ok: false,
      code: 'meta_network_error',
      status: 502,
      permanent: false,
      message: redactToken(
        error?.name === 'AbortError'
          ? 'Facebook Graph API request timed out.'
          : error?.message || 'Could not reach Facebook Graph API.',
        [authToken]
      ),
    }
  } finally {
    clearTimeout(timer)
  }
}

// Meta only lets a Page itself create/schedule Page posts, so calls to
// /{page-id}/feed and /{page-id}/photos must use a Page access token.
// META_PAGE_ACCESS_TOKEN is usually a System User token (or Graph Explorer
// user token) that can manage the Page but is not a Page token itself; using
// it directly returns "(#200) publish_actions ... deprecated" or
// "(#200) Unpublished posts must be posted to a page as the page itself."
// Resolve the Page token once per server instance and reuse it.
let resolvedPageToken = null
let pageTokenInFlight = null

const tokenCacheKey = (config) =>
  `${config.version}|${config.pageId}|${config.token}`

const resolveMetaPageToken = async () => {
  const config = getMetaConfig()
  if (!config.configured) {
    return fail(
      'Facebook Page connection is not configured. Add META_PAGE_ID and META_PAGE_ACCESS_TOKEN in Vercel.',
      'not_configured',
      503
    )
  }

  const key = tokenCacheKey(config)
  if (resolvedPageToken?.key === key) {
    return {
      ok: true,
      token: resolvedPageToken.token,
      config,
      exchanged: resolvedPageToken.exchanged,
    }
  }
  if (pageTokenInFlight?.key === key) return pageTokenInFlight.promise

  const promise = (async () => {
    // A Page token identifies itself as the Page on /me. A User or System User
    // token returns a different id (or no usable profile), so exchange it.
    const me = await graphRequest('me', {
      token: config.token,
      params: { fields: 'id,name' },
    })
    if (me.ok && String(me.data?.id || '') === config.pageId) {
      resolvedPageToken = { key, token: config.token, exchanged: false }
      return { ok: true, token: config.token, config, exchanged: false }
    }
    if (!me.ok && me.graphCode === 190) {
      return {
        ...fail(
          'META_PAGE_ACCESS_TOKEN মেয়াদোত্তীর্ণ বা ভুল। Vercel-এ নতুন System User/Page টোকেন বসিয়ে Redeploy করুন।',
          'meta_token_invalid',
          502
        ),
        permanent: true,
      }
    }

    let exchangeError = ''

    // Standard exchange for both User/System User tokens (needs a Page role
    // and pages_show_list): GET /{page-id}?fields=access_token.
    const page = await graphRequest(encodeURIComponent(config.pageId), {
      token: config.token,
      params: { fields: 'id,name,access_token' },
    })
    const directToken = String(page.ok ? page.data?.access_token || '' : '').trim()
    if (directToken) {
      resolvedPageToken = { key, token: directToken, exchanged: true }
      return { ok: true, token: directToken, config, exchanged: true }
    }
    if (!page.ok) exchangeError = page.message || ''

    // Fallback: /me/accounts lists every Page the token can manage along with
    // its Page access token. Follow cursors for a few pages.
    let after = ''
    const seenCursors = new Set()
    for (let pageIndex = 0; pageIndex < 5; pageIndex += 1) {
      const accounts = await graphRequest('me/accounts', {
        token: config.token,
        params: {
          fields: 'id,name,access_token',
          limit: 100,
          ...(after ? { after } : {}),
        },
      })
      if (!accounts.ok) {
        if (!exchangeError) exchangeError = accounts.message || ''
        break
      }
      const rows = Array.isArray(accounts.data?.data) ? accounts.data.data : []
      const match = rows.find((item) => String(item?.id || '') === config.pageId)
      const pageToken = String(match?.access_token || '').trim()
      if (pageToken) {
        resolvedPageToken = { key, token: pageToken, exchanged: true }
        return { ok: true, token: pageToken, config, exchanged: true }
      }
      const nextAfter = String(accounts.data?.paging?.cursors?.after || '')
      if (
        !accounts.data?.paging?.next ||
        !nextAfter ||
        seenCursors.has(nextAfter)
      ) {
        break
      }
      seenCursors.add(nextAfter)
      after = nextAfter
    }

    return {
      ...fail(
        `Facebook Page-এর জন্য Page Access Token পাওয়া যায়নি। META_PAGE_ACCESS_TOKEN-এ দেওয়া টোকেনটি User/System User টোকেন; Business Settings → System Users-এ System User-কে পেজে Full control দিন এবং টোকেনে pages_show_list, pages_read_engagement, pages_manage_posts অনুমতি দিন।${
          exchangeError ? ` (Meta: ${exchangeError})` : ''
        }`,
        'meta_page_token_error',
        502
      ),
      permanent: true,
    }
  })()

  pageTokenInFlight = { key, promise }
  try {
    return await promise
  } finally {
    if (pageTokenInFlight?.key === key) pageTokenInFlight = null
  }
}

const graphPageRequest = async (path, options = {}) => {
  const resolved = await resolveMetaPageToken()
  if (!resolved.ok) return resolved
  return graphRequest(path, { ...options, token: resolved.token })
}

const isHttpUrl = (value) => /^https?:\/\/\S+$/i.test(String(value || '').trim())

const normalizeImageUrls = (values) => {
  const source = Array.isArray(values) ? values : [values]
  const seen = new Set()
  const out = []
  source.forEach((candidate) => {
    const value = String(candidate || '').trim()
    if (!value || value.length > MAX_IMAGE_URL_LENGTH) return
    if (!isHttpUrl(value) || seen.has(value)) return
    seen.add(value)
    out.push(value)
  })
  return out.slice(0, MAX_POST_IMAGES)
}

const postImageUrls = (post) =>
  normalizeImageUrls([
    ...(Array.isArray(post?.imageUrls) ? post.imageUrls : []),
    post?.imageUrl,
  ])

const normalizePost = (post, index = 0) => {
  const raw = post && typeof post === 'object' ? post : {}
  const nowIso = new Date().toISOString()
  const allowedStatus = ['scheduled', 'posted', 'failed']
  const status = allowedStatus.includes(raw.status) ? raw.status : 'scheduled'
  const scheduledTime = new Date(raw.scheduledAt || 0).getTime()
  const imageUrls = postImageUrls(raw)
  return {
    id: String(raw.id || `sp_${index}`),
    kind: String(raw.kind || 'product'),
    status,
    scheduledAt: Number.isFinite(scheduledTime)
      ? new Date(scheduledTime).toISOString()
      : nowIso,
    caption: String(raw.caption || ''),
    imageUrl: imageUrls[0] || '',
    imageUrls,
    link: String(raw.link || ''),
    productId: String(raw.productId || ''),
    productName: String(raw.productName || ''),
    category: String(raw.category || ''),
    createdAt: String(raw.createdAt || nowIso),
    attempts: Math.max(0, Math.floor(Number(raw.attempts) || 0)),
    error: String(raw.error || ''),
    fbPostId: String(raw.fbPostId || ''),
    fbPhotoId: String(raw.fbPhotoId || ''),
    fbPhotoIds: Array.isArray(raw.fbPhotoIds)
      ? raw.fbPhotoIds.map((value) => String(value || '')).filter(Boolean)
      : [],
    fbScheduledAt: String(raw.fbScheduledAt || ''),
    lastAttemptAt: String(raw.lastAttemptAt || ''),
    postedAt: String(raw.postedAt || ''),
    publishedVia: String(raw.publishedVia || ''),
  }
}

const normalizeState = (value) => {
  const raw = value && typeof value === 'object' ? value : {}
  const posts = Array.isArray(raw.posts)
    ? raw.posts.filter(Boolean).map((post, index) => normalizePost(post, index))
    : []
  const lock =
    raw.lock &&
    typeof raw.lock === 'object' &&
    raw.lock.owner &&
    raw.lock.at
      ? { owner: String(raw.lock.owner), at: String(raw.lock.at) }
      : null
  return {
    version: 1,
    settings: normalizeSocialSettings(raw.settings),
    posts,
    lastRun:
      raw.lastRun && typeof raw.lastRun === 'object' ? raw.lastRun : null,
    lock,
  }
}

const readSocialState = async () => {
  const row = await readStoreRow(ROW_KEY, true)
  if (!row.ok) {
    return fail(
      row.message ||
        'সোশ্যাল কিউ লোড করা যায়নি। SUPABASE_SERVICE_ROLE_KEY সেট করা আছে কিনা দেখুন।',
      row.code || 'store_unavailable',
      row.status === 401 || row.status === 403 ? 500 : 503
    )
  }
  return {
    ok: true,
    state: normalizeState(row.value),
    updatedAt: row.updatedAt || '',
  }
}

// Marks Facebook-scheduled posts as published once their slot has passed and
// fails local-only posts whose slot passed before they ever reached Facebook.
const reconcileState = (state, now = new Date()) => {
  const nowMs = now.getTime()
  let changed = false
  const posts = state.posts.map((post) => {
    if (post.status !== 'scheduled') return post
    const when = new Date(post.scheduledAt).getTime()
    if (!Number.isFinite(when)) {
      changed = true
      return {
        ...post,
        status: 'failed',
        error: 'নির্ধারিত সময় সঠিক নয়।',
      }
    }
    if (post.fbPostId && when <= nowMs) {
      changed = true
      return {
        ...post,
        status: 'posted',
        postedAt: post.postedAt || new Date(when).toISOString(),
        publishedVia: post.publishedVia || 'facebook_schedule',
        error: '',
      }
    }
    if (!post.fbPostId && when <= nowMs - 60 * 1000) {
      changed = true
      return {
        ...post,
        status: 'failed',
        error:
          post.error ||
          'নির্ধারিত সময় পেরিয়ে গেছে, কিন্তু পোস্টটি Facebook-এ schedule করা হয়নি।',
      }
    }
    return post
  })
  return {
    state: changed ? { ...state, posts } : state,
    changed,
  }
}

const prunePosts = (posts, now = new Date()) => {
  const cutoff = now.getTime() - HISTORY_DAYS * 24 * 60 * 60 * 1000
  const fresh = posts.filter((post) => {
    if (post.status === 'scheduled') return true
    const when = new Date(
      post.postedAt || post.lastAttemptAt || post.scheduledAt || post.createdAt || 0
    ).getTime()
    return !Number.isFinite(when) || when >= cutoff
  })
  if (fresh.length <= MAX_POSTS) return fresh
  const scheduled = fresh.filter((post) => post.status === 'scheduled')
  const history = fresh
    .filter((post) => post.status !== 'scheduled')
    .sort((a, b) => {
      const aTime = new Date(a.postedAt || a.scheduledAt || 0).getTime() || 0
      const bTime = new Date(b.postedAt || b.scheduledAt || 0).getTime() || 0
      return bTime - aTime
    })
    .slice(0, Math.max(0, MAX_POSTS - scheduled.length))
  return [...scheduled, ...history]
}

const countStats = (posts) => {
  const stats = {
    scheduled: 0,
    scheduledOnFb: 0,
    pending: 0,
    posted: 0,
    failed: 0,
  }
  posts.forEach((post) => {
    if (post.status === 'scheduled') {
      stats.scheduled += 1
      if (post.fbPostId) stats.scheduledOnFb += 1
      else stats.pending += 1
    } else if (post.status === 'posted') {
      stats.posted += 1
    } else if (post.status === 'failed') {
      stats.failed += 1
    }
  })
  return stats
}

export const serializeSocialState = (state) => {
  const config = getMetaConfig()
  return {
    configured: config.configured,
    pageId: config.pageId || '',
    settings: state.settings,
    posts: state.posts,
    stats: countStats(state.posts),
    lastRun: state.lastRun || null,
  }
}

const makeLockOwner = () =>
  `lock_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

const withSocialLock = async (handler) => {
  const owner = makeLockOwner()
  let locked = null

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const read = await readSocialState()
    if (!read.ok) return read
    const lock = read.state.lock
    const lockedAt = lock?.at ? new Date(lock.at).getTime() : 0
    if (
      lock &&
      lock.owner !== owner &&
      Number.isFinite(lockedAt) &&
      Date.now() - lockedAt < LOCK_TTL_MS
    ) {
      return fail(
        'আরেকটি কাজ চলছে। একটু পরে আবার চেষ্টা করুন।',
        'busy',
        409
      )
    }

    const nextState = {
      ...read.state,
      lock: { owner, at: new Date().toISOString() },
    }

    if (read.updatedAt) {
      const write = await writeStoreRowIfUnchanged(
        ROW_KEY,
        nextState,
        read.updatedAt
      )
      if (write.ok) {
        locked = {
          state: nextState,
          updatedAt: write.updatedAt,
          owner,
        }
        break
      }
      if (write.code === 'conflict') continue
      return fail(
        write.message || 'সোশ্যাল কিউ সেভ করা যায়নি।',
        write.code || 'save_failed',
        500
      )
    }

    // First use: create the row, then read its server timestamp for CAS.
    const write = await writeStoreRow(ROW_KEY, nextState)
    if (!write.ok) {
      return fail(
        write.message || 'সোশ্যাল কিউ তৈরি করা যায়নি।',
        write.code || 'save_failed',
        500
      )
    }
    const reread = await readSocialState()
    if (!reread.ok) return reread
    if (reread.state.lock?.owner === owner && reread.updatedAt) {
      locked = { state: reread.state, updatedAt: reread.updatedAt, owner }
      break
    }
  }

  if (!locked) {
    return fail(
      'সোশ্যাল কিউ এখন ব্যস্ত আছে। একটু পরে আবার চেষ্টা করুন।',
      'busy',
      409
    )
  }

  let committed = false
  try {
    const out = await handler(locked.state)
    if (!out || out.ok === false) {
      return out || fail('কাজটি সম্পন্ন করা যায়নি।', 'error', 400)
    }
    if (out.skipPersist) return out

    const finalState = { ...out.state, version: 1, lock: null }
    const write = await writeStoreRowIfUnchanged(
      ROW_KEY,
      finalState,
      locked.updatedAt
    )
    if (!write.ok) {
      return fail(
        'সোশ্যাল কিউ সেভ করা যায়নি। আবার চেষ্টা করুন।',
        'save_failed',
        500
      )
    }
    committed = true
    return { ...out, state: finalState, updatedAt: write.updatedAt }
  } finally {
    if (!committed) {
      try {
        const read = await readSocialState()
        if (
          read.ok &&
          read.state.lock?.owner === owner &&
          read.updatedAt
        ) {
          await writeStoreRowIfUnchanged(
            ROW_KEY,
            { ...read.state, lock: null },
            read.updatedAt
          )
        }
      } catch {
        /* the short lock expires on its own */
      }
    }
  }
}

const loadPlannerData = async () => {
  const [productsRow, categoriesRow, settingsRow] = await Promise.all([
    readStoreRow('products', true),
    readStoreRow('categories', true),
    readStoreRow('settings', true),
  ])
  if (!productsRow.ok || !Array.isArray(productsRow.value)) {
    return fail(
      'প্রোডাক্ট তালিকা লোড করা যায়নি। একটু পরে আবার চেষ্টা করুন।',
      'catalog_error',
      503
    )
  }
  return {
    ok: true,
    products: productsRow.value,
    categories: Array.isArray(categoriesRow.value) ? categoriesRow.value : [],
    settings:
      settingsRow.ok && settingsRow.value && typeof settingsRow.value === 'object'
        ? settingsRow.value
        : {},
  }
}

export const loadSocialStateForClient = async () => {
  const read = await readSocialState()
  if (!read.ok) return read
  const reconciled = reconcileState(read.state)
  return { ok: true, state: reconciled.state }
}

export const saveSocialSettings = async (payload = {}) => {
  const input =
    payload?.settings && typeof payload.settings === 'object'
      ? payload.settings
      : payload
  return withSocialLock(async (state) => {
    const settings = normalizeSocialSettings({ ...state.settings, ...input })
    const reconciled = reconcileState(state).state
    return {
      ok: true,
      state: { ...reconciled, settings },
      result: { ok: true },
    }
  })
}

export const generateSocialPosts = async (payload = {}) => {
  const overrides = {}
  if (payload.autoFill !== undefined) overrides.autoFill = payload.autoFill
  if (payload.days !== undefined) overrides.days = payload.days
  if (payload.postsPerDay !== undefined) {
    overrides.postsPerDay = payload.postsPerDay
  }

  return withSocialLock(async (state) => {
    const settings = normalizeSocialSettings({
      ...state.settings,
      ...overrides,
    })
    const data = await loadPlannerData()
    if (!data.ok) return data
    const now = new Date()
    const existing = reconcileState(state, now).state.posts
    const plan = buildSocialPlan({
      products: data.products,
      categories: data.categories,
      settings: data.settings,
      existingPosts: existing,
      now,
      days: settings.days,
      postsPerDay: settings.postsPerDay,
    })
    const nextState = {
      ...state,
      settings,
      posts: prunePosts([...existing, ...plan], now),
    }
    return {
      ok: true,
      state: nextState,
      result: { ok: true, generated: plan.length },
    }
  })
}

const scheduleWindowError = (post, nowMs) => {
  const when = new Date(post.scheduledAt).getTime()
  if (!Number.isFinite(when)) return 'নির্ধারিত সময় সঠিক নয়।'
  if (when < nowMs + MIN_LEAD_MS) {
    return 'নির্ধারিত সময় খুব কাছে বা পেরিয়ে গেছে; Facebook-এ schedule করা যায়নি। এখনই পোস্ট করতে "এখনই পোস্ট করুন" ব্যবহার করুন।'
  }
  if (when > nowMs + MAX_LEAD_MS) {
    return 'Facebook-এ সর্বোচ্চ ৩০ দিন আগে পর্যন্ত schedule করা যায়।'
  }
  return ''
}

const uploadUnpublishedPhoto = async (config, url) => {
  const result = await graphPageRequest(
    `${encodeURIComponent(config.pageId)}/photos`,
    {
      method: 'POST',
      params: { url, published: 'false' },
    }
  )
  if (!result.ok) return result
  const id = String(result.data?.id || '')
  if (!id) {
    return fail('Facebook থেকে ছবির আইডি পাওয়া যায়নি।', 'meta_error', 502)
  }
  return { ok: true, id }
}

const deleteUploadedPhotos = async (ids) => {
  for (const id of ids) {
    if (!id) continue
    try {
      await graphPageRequest(encodeURIComponent(String(id)), {
        method: 'DELETE',
      })
    } catch {
      /* best-effort cleanup of an unfinished post */
    }
  }
}

// Uploads every image of a multi-photo post as an unpublished Page photo and
// returns their ids. On any failure the already-uploaded photos are removed so
// nothing half-built stays attached to the Page.
const uploadPostPhotos = async (config, images) => {
  const uploaded = []
  for (let i = 0; i < images.length; i += 1) {
    const up = await uploadUnpublishedPhoto(config, images[i])
    if (!up.ok) {
      await deleteUploadedPhotos(uploaded)
      return {
        ...up,
        message: `ছবি ${i + 1}/${images.length} আপলোড করা যায়নি: ${
          up.message || 'Facebook error'
        }`,
      }
    }
    uploaded.push(up.id)
  }
  return { ok: true, ids: uploaded }
}

const attachedMediaParams = (photoIds) => {
  const params = {}
  photoIds.forEach((id, index) => {
    params[`attached_media[${index}]`] = JSON.stringify({ media_fbid: id })
  })
  return params
}

const finishFacebookPost = async (result, uploadedIds, rawData) => {
  if (!result.ok) {
    if (uploadedIds.length) await deleteUploadedPhotos(uploadedIds)
    return result
  }
  const data = result.data || rawData || {}
  const fbPostId = String(data.post_id || data.id || '')
  if (!fbPostId) {
    if (uploadedIds.length) await deleteUploadedPhotos(uploadedIds)
    return fail('Facebook থেকে পোস্ট আইডি পাওয়া যায়নি।', 'meta_error', 502)
  }
  return {
    ok: true,
    fbPostId,
    fbPhotoId: uploadedIds[0] || (data.post_id && data.id ? String(data.id) : ''),
    fbPhotoIds: uploadedIds,
  }
}

const schedulePostOnFacebook = async (post) => {
  const config = getMetaConfig()
  if (!config.configured) return fail('Facebook connection missing.', 'not_configured', 503)
  const whenSeconds = Math.floor(new Date(post.scheduledAt).getTime() / 1000)
  const params = {
    published: 'false',
    scheduled_publish_time: whenSeconds,
    unpublished_content_type: 'SCHEDULED',
  }
  const images = postImageUrls(post)
  if (images.length <= 1) {
    let result
    if (images.length === 1) {
      result = await graphPageRequest(`${encodeURIComponent(config.pageId)}/photos`, {
        method: 'POST',
        params: {
          url: images[0],
          caption: post.caption,
          ...params,
        },
      })
    } else {
      result = await graphPageRequest(`${encodeURIComponent(config.pageId)}/feed`, {
        method: 'POST',
        params: { message: post.caption, ...params },
      })
    }
    return finishFacebookPost(result, [])
  }

  const uploaded = await uploadPostPhotos(config, images)
  if (!uploaded.ok) return uploaded
  const result = await graphPageRequest(
    `${encodeURIComponent(config.pageId)}/feed`,
    {
      method: 'POST',
      params: {
        message: post.caption,
        ...attachedMediaParams(uploaded.ids),
        ...params,
      },
    }
  )
  return finishFacebookPost(result, uploaded.ids)
}

const publishPostOnFacebook = async (post) => {
  const config = getMetaConfig()
  if (!config.configured) return fail('Facebook connection missing.', 'not_configured', 503)
  const images = postImageUrls(post)
  if (images.length <= 1) {
    let result
    if (images.length === 1) {
      result = await graphPageRequest(`${encodeURIComponent(config.pageId)}/photos`, {
        method: 'POST',
        params: {
          url: images[0],
          caption: post.caption,
          published: 'true',
        },
      })
    } else {
      result = await graphPageRequest(`${encodeURIComponent(config.pageId)}/feed`, {
        method: 'POST',
        params: { message: post.caption, published: 'true' },
      })
    }
    return finishFacebookPost(result, [])
  }

  const uploaded = await uploadPostPhotos(config, images)
  if (!uploaded.ok) return uploaded
  const result = await graphPageRequest(
    `${encodeURIComponent(config.pageId)}/feed`,
    {
      method: 'POST',
      params: {
        message: post.caption,
        ...attachedMediaParams(uploaded.ids),
        published: 'true',
      },
    }
  )
  return finishFacebookPost(result, uploaded.ids)
}

const deleteFacebookPost = async (fbPostId) => {
  const result = await graphPageRequest(encodeURIComponent(String(fbPostId)), {
    method: 'DELETE',
  })
  if (result.ok) return result
  const message = String(result.message || '')
  // 803 = object no longer exists; deleting an already-removed schedule is fine.
  if (
    result.graphCode === 803 ||
    /does not exist|unsupported delete request|unknown object/i.test(message)
  ) {
    return { ok: true, alreadyGone: true }
  }
  return result
}

const RATE_LIMIT_MESSAGE =
  'Facebook-এর API রেট লিমিটে পৌঁছেছে (#4)। কিছুক্ষণ (সাধারণত ৩০–৬০ মিনিট) অপেক্ষা করে আবার চেষ্টা করুন।'

const isRateLimitResult = (result) =>
  Boolean(
    result &&
      !result.ok &&
      (result.graphCode === 4 ||
        result.graphCode === 17 ||
        result.graphCode === 32 ||
        result.graphCode === 613 ||
        result.httpStatus === 429 ||
        /rate limit|too many calls|request limit/i.test(
          String(result.message || '')
        ))
  )

const facebookRateLimitFail = () =>
  fail(RATE_LIMIT_MESSAGE, 'rate_limited', 429)

const mapLimit = async (items, concurrency, worker) => {
  const results = new Array(items.length)
  let nextIndex = 0
  const runWorker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await worker(items[index], index)
    }
  }
  const workers = Array.from(
    { length: Math.max(1, Math.min(concurrency, items.length)) },
    () => runWorker()
  )
  await Promise.all(workers)
  return results
}

const syncPendingPosts = async (
  state,
  { limit = 20, concurrency = 4, now = new Date() } = {}
) => {
  const config = getMetaConfig()
  const reconciled = reconcileState(state, now).state
  if (!config.configured) {
    return {
      state: reconciled,
      synced: 0,
      failed: 0,
      pending: countStats(reconciled.posts).pending,
      errors: [],
      notConfigured: true,
    }
  }

  const nowMs = now.getTime()
  const queued = reconciled.posts
    .filter((post) => post.status === 'scheduled' && !post.fbPostId)
    .sort(
      (a, b) =>
        new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
    )
    .slice(0, limit)

  // Multi-photo posts need one upload call per image plus one feed call. Cap
  // the Graph API calls per run so a full week of queued posts does not trip
  // Facebook's app-level rate limit; remaining posts stay pending for the next
  // run (daily cron or "Sync all").
  let callBudget = MAX_SYNC_GRAPH_CALLS
  const candidates = []
  for (const post of queued) {
    const images = postImageUrls(post)
    const cost = images.length <= 1 ? 1 : images.length + 1
    if (candidates.length > 0 && cost > callBudget) break
    candidates.push(post)
    callBudget -= cost
  }
  const hasMultiImage = candidates.some((post) => postImageUrls(post).length > 1)
  const workerConcurrency = hasMultiImage
    ? Math.min(2, concurrency)
    : concurrency

  let stop = false
  const results = await mapLimit(candidates, workerConcurrency, async (post) => {
    if (stop) return null
    const windowError = scheduleWindowError(post, nowMs)
    if (windowError) {
      return { id: post.id, type: 'local_fail', message: windowError }
    }
    const response = await schedulePostOnFacebook(post)
    if (response.ok) {
      return {
        id: post.id,
        type: 'ok',
        fbPostId: response.fbPostId,
        fbPhotoId: response.fbPhotoId,
        fbPhotoIds: response.fbPhotoIds || [],
      }
    }
    if (response.permanent || isRateLimitResult(response)) stop = true
    return {
      id: post.id,
      type: 'fail',
      message: response.message || 'Facebook-এ schedule করা যায়নি।',
    }
  })

  const byId = new Map()
  const errors = []
  let synced = 0
  let failed = 0
  candidates.forEach((post, index) => {
    const outcome = results[index]
    if (!outcome) return
    const nowIso = now.toISOString()
    if (outcome.type === 'ok') {
      synced += 1
      byId.set(post.id, {
        ...post,
        status: 'scheduled',
        fbPostId: outcome.fbPostId,
        fbPhotoId: outcome.fbPhotoId || '',
        fbPhotoIds: outcome.fbPhotoIds || [],
        fbScheduledAt: nowIso,
        attempts: post.attempts + 1,
        lastAttemptAt: nowIso,
        error: '',
      })
    } else if (outcome.type === 'local_fail') {
      failed += 1
      errors.push({ id: post.id, message: outcome.message })
      byId.set(post.id, {
        ...post,
        status: 'failed',
        attempts: post.attempts + 1,
        lastAttemptAt: nowIso,
        error: outcome.message,
      })
    } else {
      failed += 1
      errors.push({ id: post.id, message: outcome.message })
      byId.set(post.id, {
        ...post,
        attempts: post.attempts + 1,
        lastAttemptAt: nowIso,
        error: outcome.message,
      })
    }
  })

  const posts = reconciled.posts.map((post) => byId.get(post.id) || post)
  const after = reconcileState({ ...state, posts }, now).state
  return {
    state: after,
    synced,
    failed,
    pending: countStats(after.posts).pending,
    errors,
  }
}

export const syncSocialSchedule = async (payload = {}) => {
  if (!getMetaConfig().configured) {
    return fail(
      'Facebook Page এখনও কানেক্ট করা হয়নি। আগে META_PAGE_ID ও META_PAGE_ACCESS_TOKEN যোগ করুন।',
      'not_configured',
      503
    )
  }
  const limit = Math.min(6, Math.max(1, Math.floor(Number(payload.limit) || 3)))
  return withSocialLock(async (state) => {
    const out = await syncPendingPosts(state, {
      limit,
      concurrency: Math.min(3, limit),
    })
    const allFailed = out.synced === 0 && out.failed > 0
    return {
      ok: true,
      state: out.state,
      result: {
        ok: !allFailed,
        synced: out.synced,
        failed: out.failed,
        pending: out.pending,
        errors: out.errors,
      },
    }
  })
}

export const updateSocialPost = async (payload = {}) => {
  const id = String(payload.id || '').trim()
  if (!id) return fail('পোস্ট আইডি দেওয়া হয়নি।', 'invalid_request', 400)

  const caption = String(payload.caption || '').trim()
  if (!caption) return fail('ক্যাপশন খালি রাখা যাবে না।', 'invalid_caption', 400)
  if (caption.length > MAX_CAPTION_LENGTH) {
    return fail(
      `ক্যাপশন ${MAX_CAPTION_LENGTH} অক্ষরের বেশি হতে পারবে না।`,
      'invalid_caption',
      400
    )
  }

  const rawImageInputs = [
    ...(Array.isArray(payload.imageUrls)
      ? payload.imageUrls
      : typeof payload.imageUrls === 'string'
        ? payload.imageUrls.split(/[\r\n,]+/)
        : []),
    payload.imageUrl,
  ]
    .map((value) => String(value || '').trim())
    .filter(Boolean)
  if (rawImageInputs.length > MAX_POST_IMAGES) {
    return fail(
      `সর্বোচ্চ ${MAX_POST_IMAGES}টি ছবি দেওয়া যাবে।`,
      'invalid_image',
      400
    )
  }
  for (const value of rawImageInputs) {
    if (!isHttpUrl(value)) {
      return fail('ছবির URL অবশ্যই http:// বা https:// দিয়ে শুরু হতে হবে।', 'invalid_image', 400)
    }
    if (value.length > MAX_IMAGE_URL_LENGTH) {
      return fail('ছবির URL অনেক বড়।', 'invalid_image', 400)
    }
  }
  const imageUrls = normalizeImageUrls(rawImageInputs)
  const imageUrl = imageUrls[0] || ''

  const when = new Date(payload.scheduledAt || '').getTime()
  if (!Number.isFinite(when)) {
    return fail('পোস্টের সময় সঠিক নয়।', 'invalid_time', 400)
  }
  const nowMs = Date.now()
  if (when < nowMs + MIN_LEAD_MS) {
    return fail(
      'কমপক্ষে ১৫ মিনিট পরের সময় দিন। এখনই পোস্ট করতে "এখনই পোস্ট করুন" ব্যবহার করুন।',
      'invalid_time',
      400
    )
  }
  if (when > nowMs + MAX_LEAD_MS) {
    return fail('সর্বোচ্চ ৩০ দিনের মধ্যে সময় দিন।', 'invalid_time', 400)
  }

  const config = getMetaConfig()
  return withSocialLock(async (state) => {
    const now = new Date()
    const reconciled = reconcileState(state, now).state
    const index = reconciled.posts.findIndex((post) => post.id === id)
    if (index === -1) return fail('পোস্টটি পাওয়া যায়নি।', 'not_found', 404)
    const existing = reconciled.posts[index]
    if (existing.status === 'posted') {
      return fail('পোস্ট হয়ে যাওয়া কনটেন্ট এডিট করা যায় না।', 'already_posted', 400)
    }

    const hadFbSchedule = Boolean(existing.fbPostId)
    if (hadFbSchedule && !config.configured) {
      return fail(
        'Facebook connection ছাড়া schedule করা পোস্ট এডিট করা যাবে না। আগে টোকেন ঠিক করুন।',
        'not_configured',
        503
      )
    }
    if (hadFbSchedule) {
      const removed = await deleteFacebookPost(existing.fbPostId)
      if (!removed.ok) {
        return fail(
          `Facebook-এর পুরোনো schedule মুছতে সমস্যা হয়েছে: ${removed.message}`,
          'meta_error',
          502
        )
      }
    }

    const nowIso = now.toISOString()
    let updated = {
      ...existing,
      caption,
      imageUrl,
      imageUrls,
      scheduledAt: new Date(when).toISOString(),
      status: 'scheduled',
      fbPostId: '',
      fbPhotoId: '',
      fbPhotoIds: [],
      fbScheduledAt: '',
      postedAt: '',
      publishedVia: '',
      error: '',
      attempts: 0,
      lastAttemptAt: '',
    }

    let scheduleFailure = ''
    if (config.configured) {
      const response = await schedulePostOnFacebook(updated)
      if (response.ok) {
        updated = {
          ...updated,
          fbPostId: response.fbPostId,
          fbPhotoId: response.fbPhotoId || '',
          fbPhotoIds: response.fbPhotoIds || [],
          fbScheduledAt: nowIso,
          attempts: 1,
          lastAttemptAt: nowIso,
          error: '',
        }
      } else {
        scheduleFailure = response.message || 'Facebook-এ schedule করা যায়নি।'
        updated = {
          ...updated,
          attempts: 1,
          lastAttemptAt: nowIso,
          error: scheduleFailure,
        }
      }
    }

    const posts = reconciled.posts.map((post, i) =>
      i === index ? updated : post
    )
    return {
      ok: true,
      state: { ...reconciled, posts },
      result: {
        ok: !scheduleFailure,
        scheduledOnFb: Boolean(updated.fbPostId),
        message: scheduleFailure,
      },
    }
  })
}

export const deleteSocialPost = async (payload = {}) => {
  const id = String(payload.id || '').trim()
  if (!id) return fail('পোস্ট আইডি দেওয়া হয়নি।', 'invalid_request', 400)
  const config = getMetaConfig()

  return withSocialLock(async (state) => {
    const reconciled = reconcileState(state).state
    const post = reconciled.posts.find((item) => item.id === id)
    if (!post) return fail('পোস্টটি পাওয়া যায়নি।', 'not_found', 404)

    let removedFromFacebook = false
    if (post.status === 'scheduled' && post.fbPostId) {
      if (!config.configured) {
        return fail(
          'Facebook connection ছাড়া schedule করা পোস্ট মুছলে সেটি Facebook-এ পোস্ট হয়ে যেতে পারে। আগে টোকেন ঠিক করুন।',
          'not_configured',
          503
        )
      }
      const removed = await deleteFacebookPost(post.fbPostId)
      if (!removed.ok) {
        if (isRateLimitResult(removed)) return facebookRateLimitFail()
        return fail(
          `Facebook থেকে schedule মুছতে সমস্যা হয়েছে: ${removed.message}`,
          'meta_error',
          502
        )
      }
      removedFromFacebook = true
    }

    return {
      ok: true,
      state: {
        ...reconciled,
        posts: reconciled.posts.filter((item) => item.id !== id),
      },
      result: { ok: true, removedFromFacebook },
    }
  })
}

export const deleteSocialPosts = async (payload = {}) => {
  const rawIds = Array.isArray(payload.ids) ? payload.ids : []
  const ids = [
    ...new Set(
      rawIds
        .map((value) => String(value || '').trim())
        .filter(Boolean)
    ),
  ].slice(0, 60)
  if (!ids.length) {
    return fail('কোনো পোস্ট সিলেক্ট করা হয়নি।', 'invalid_request', 400)
  }
  const config = getMetaConfig()

  return withSocialLock(async (state) => {
    const reconciled = reconcileState(state).state
    const idSet = new Set(ids)
    const targets = reconciled.posts.filter((post) => idSet.has(post.id))
    if (!targets.length) {
      return fail('নির্বাচিত পোস্টগুলো পাওয়া যায়নি।', 'not_found', 404)
    }

    const scheduledOnFb = targets.filter(
      (post) => post.status === 'scheduled' && post.fbPostId
    )
    if (scheduledOnFb.length > 0 && !config.configured) {
      return fail(
        'Facebook connection ছাড়া schedule করা পোস্ট মুছলে সেগুলো Facebook-এ পোস্ট হয়ে যেতে পারে। আগে টোকেন ঠিক করুন।',
        'not_configured',
        503
      )
    }

    const removedFromFacebookIds = new Set()
    const failures = []
    let rateLimited = false
    // One Graph API call at a time so a large batch does not trip Facebook's
    // app-level rate limit; stop calling Facebook as soon as it does.
    for (const post of scheduledOnFb) {
      if (rateLimited) {
        failures.push({ id: post.id, message: RATE_LIMIT_MESSAGE })
        continue
      }
      const removed = await deleteFacebookPost(post.fbPostId)
      if (removed.ok) {
        removedFromFacebookIds.add(post.id)
        continue
      }
      if (isRateLimitResult(removed)) {
        rateLimited = true
        failures.push({ id: post.id, message: RATE_LIMIT_MESSAGE })
        continue
      }
      failures.push({
        id: post.id,
        message:
          removed.message || 'Facebook থেকে schedule মুছতে সমস্যা হয়েছে।',
      })
    }

    const removedIds = new Set(removedFromFacebookIds)
    targets.forEach((post) => {
      if (post.status === 'scheduled' && post.fbPostId) return
      removedIds.add(post.id)
    })

    if (rateLimited && removedIds.size === 0) {
      return facebookRateLimitFail()
    }

    return {
      ok: true,
      state: {
        ...reconciled,
        posts: reconciled.posts.filter((post) => !removedIds.has(post.id)),
      },
      result: {
        ok: true,
        deleted: removedIds.size,
        removedFromFacebook: removedFromFacebookIds.size,
        failed: failures,
      },
    }
  })
}

export const publishSocialPostNow = async (payload = {}) => {
  const id = String(payload.id || '').trim()
  if (!id) return fail('পোস্ট আইডি দেওয়া হয়নি।', 'invalid_request', 400)
  if (!getMetaConfig().configured) {
    return fail(
      'Facebook Page এখনও কানেক্ট করা হয়নি। আগে META_PAGE_ID ও META_PAGE_ACCESS_TOKEN যোগ করুন।',
      'not_configured',
      503
    )
  }

  return withSocialLock(async (state) => {
    const now = new Date()
    const reconciled = reconcileState(state, now).state
    const index = reconciled.posts.findIndex((post) => post.id === id)
    if (index === -1) return fail('পোস্টটি পাওয়া যায়নি।', 'not_found', 404)
    const existing = reconciled.posts[index]
    if (existing.status === 'posted') {
      return fail('এই পোস্টটি আগেই Facebook-এ পোস্ট হয়ে গেছে।', 'already_posted', 400)
    }

    let base = existing
    if (base.fbPostId) {
      const removed = await deleteFacebookPost(base.fbPostId)
      if (!removed.ok) {
        return fail(
          `Facebook-এর পুরনো schedule মুছতে সমস্যা হয়েছে: ${removed.message}`,
          'meta_error',
          502
        )
      }
      base = {
        ...base,
        fbPostId: '',
        fbPhotoId: '',
        fbPhotoIds: [],
        fbScheduledAt: '',
      }
      reconciled.posts = reconciled.posts.map((post, i) =>
        i === index ? base : post
      )
    }

    const nowIso = now.toISOString()
    const response = await publishPostOnFacebook(base)
    let updated
    if (response.ok) {
      updated = {
        ...base,
        status: 'posted',
        postedAt: nowIso,
        fbPostId: response.fbPostId,
        fbPhotoId: response.fbPhotoId || '',
        fbPhotoIds: response.fbPhotoIds || [],
        publishedVia: 'api',
        attempts: base.attempts + 1,
        lastAttemptAt: nowIso,
        error: '',
      }
      reconciled.posts = reconciled.posts.map((post, i) =>
        i === index ? updated : post
      )
      return {
        ok: true,
        state: reconciled,
        result: { ok: true, posted: true },
      }
    }

    const message = response.message || 'Facebook-এ পোস্ট করা যায়নি।'
    const when = new Date(base.scheduledAt).getTime()
    updated = {
      ...base,
      status: Number.isFinite(when) && when > now.getTime() ? 'scheduled' : 'failed',
      attempts: base.attempts + 1,
      lastAttemptAt: nowIso,
      error: message,
    }
    reconciled.posts = reconciled.posts.map((post, i) =>
      i === index ? updated : post
    )
    return {
      ok: true,
      state: reconciled,
      result: { ok: false, posted: false, message },
    }
  })
}

export const testSocialConnection = async () => {
  const config = getMetaConfig()
  if (!config.configured) {
    return fail(
      'Facebook Page এখনও কানেক্ট করা হয়নি। আগে META_PAGE_ID ও META_PAGE_ACCESS_TOKEN যোগ করুন।',
      'not_configured',
      503
    )
  }
  const result = await graphPageRequest(encodeURIComponent(config.pageId), {
    params: { fields: 'id,name,link,fan_count' },
  })
  if (!result.ok) return result
  const data = result.data || {}
  return {
    ok: true,
    page: {
      id: String(data.id || config.pageId),
      name: String(data.name || ''),
      link: String(data.link || ''),
      fanCount: Number(data.fan_count) || 0,
    },
  }
}

export const runSocialCron = async () => {
  const config = getMetaConfig()
  if (!config.configured) {
    return { ok: true, summary: { skipped: 'not_configured' } }
  }

  const locked = await withSocialLock(async (state) => {
    const now = new Date()
    let working = reconcileState(state, now).state
    let generated = 0
    let synced = 0
    let failed = 0
    let errors = []

    if (working.settings.autoFill) {
      const data = await loadPlannerData()
      if (!data.ok) {
        errors.push(data.message || 'Catalog unavailable.')
      } else {
        const plan = buildSocialPlan({
          products: data.products,
          categories: data.categories,
          settings: data.settings,
          existingPosts: working.posts,
          now,
          days: working.settings.days,
          postsPerDay: working.settings.postsPerDay,
        })
        generated = plan.length
        if (plan.length) {
          working = {
            ...working,
            posts: prunePosts([...working.posts, ...plan], now),
          }
        }
      }
      if (config.configured) {
        const out = await syncPendingPosts(working, {
          limit: 15,
          concurrency: 5,
          now,
        })
        working = out.state
        synced = out.synced
        failed = out.failed
        errors = errors.concat(out.errors.map((item) => item.message))
      }
    }

    const summary = {
      at: now.toISOString(),
      mode: working.settings.autoFill ? 'auto' : 'reconcile',
      generated,
      synced,
      failed,
      pending: countStats(working.posts).pending,
      errors: [...new Set(errors.filter(Boolean))].slice(0, 5),
    }
    working = { ...working, lastRun: summary }
    return { ok: true, state: working, result: summary }
  })

  if (!locked.ok) {
    return {
      ok: false,
      code: locked.code,
      message: locked.message,
      status: locked.status || 500,
    }
  }
  return { ok: true, summary: locked.result }
}
