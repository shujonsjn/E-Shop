import crypto from 'node:crypto'
import {
  getSupabaseConfig,
  isCronRequest,
  readStoreRow,
  sendJson,
  writeStoreRow,
  writeStoreRowIfUnchanged,
} from '../_lib/resellerhub.js'

// Copies product artwork into the shop's own Supabase Storage bucket.
//
// ResellerHub's image host started timing out, which left the catalogue with
// broken thumbnails, and older products still pointed at bundled files under
// /images/products. This job mirrors each external or local image once,
// rewrites the `store` rows to the Storage URL and skips images that are
// already there, so daily syncs never need to copy the same file twice.
//
// Runs from the daily Vercel Cron (see vercel.json) and can be triggered on
// demand with `vercel crons run /api/resellerhub/images`.

const BUCKET = 'media'
const STORE_KEYS = ['products', 'categories', 'brands', 'settings']
const IMAGE_KEY_RE = /^(image|images|gallery|logo|siteLogo|icon|thumbnail|photo)$/i
const LOCAL_PRODUCT_IMAGE_RE = /^\/images\/products\//
const SITE_ORIGIN = 'https://kinile.com'
const DEFAULT_BATCH = 80
const MAX_BATCH = 120
const CONCURRENCY = 8
const IMAGE_PROXY = 'https://images.weserv.nl/'

const fetchWithTimeout = async (url, options = {}, timeoutMs = 20000) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

const isLocalProductImage = (value) =>
  typeof value === 'string' && LOCAL_PRODUCT_IMAGE_RE.test(value.trim())

const isHostedAsset = (value, projectUrl) => {
  if (typeof value !== 'string') return false
  const src = value.trim()
  if (!src) return true
  if (src.startsWith('data:')) return true
  if (src.startsWith('/')) return !isLocalProductImage(src)
  if (src.startsWith(`${projectUrl}/storage/v1/object/public/${BUCKET}/`)) return true
  return false
}

const isExternalImage = (value, projectUrl) => {
  if (typeof value !== 'string') return false
  const src = value.trim()
  if (!/^https?:\/\//i.test(src)) return false
  return !isHostedAsset(src, projectUrl)
}

const needsMigration = (value, projectUrl) =>
  isExternalImage(value, projectUrl) || isLocalProductImage(value)

const walkImages = (value, visit, key = '') => {
  if (typeof value === 'string') {
    if (IMAGE_KEY_RE.test(key)) visit(value)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item) => walkImages(item, visit, key))
    return
  }
  if (value && typeof value === 'object') {
    for (const [childKey, childValue] of Object.entries(value)) {
      walkImages(childValue, visit, childKey)
    }
  }
}

const collectPendingImages = (rows, projectUrl) => {
  const urls = []
  const seen = new Set()
  rows.forEach((row) => {
    walkImages(row.value, (src) => {
      const trimmed = src.trim()
      if (!needsMigration(trimmed, projectUrl) || seen.has(trimmed)) return
      seen.add(trimmed)
      urls.push(trimmed)
    })
  })
  const external = urls.filter((src) => isExternalImage(src, projectUrl)).length
  return { urls, external, local: urls.length - external }
}

const applyImageMap = (value, urlMap, projectUrl) => {
  let changed = 0
  const walk = (node, key = '') => {
    if (typeof node === 'string') {
      if (!IMAGE_KEY_RE.test(key) || !needsMigration(node, projectUrl)) return node
      const replacement = urlMap.get(node.trim())
      if (!replacement) return node
      changed += 1
      return replacement
    }
    if (Array.isArray(node)) return node.map((item) => walk(item, key))
    if (node && typeof node === 'object') {
      const next = {}
      for (const [childKey, childValue] of Object.entries(node)) {
        next[childKey] = walk(childValue, childKey)
      }
      return next
    }
    return node
  }
  return { value: walk(value), changed }
}

const objectPathFor = (src) => {
  const hash = crypto.createHash('sha256').update(src).digest('hex').slice(0, 28)
  return `products/catalog/${hash}.webp`
}

const objectExists = async (publicUrl) => {
  try {
    const response = await fetchWithTimeout(publicUrl, { method: 'HEAD' }, 10000)
    return response.ok
  } catch {
    return false
  }
}

const downloadImage = async (src) => {
  const sourceUrl = isLocalProductImage(src) ? `${SITE_ORIGIN}${src}` : src
  const proxyUrl =
    `${IMAGE_PROXY}?url=${encodeURIComponent(sourceUrl)}` +
    '&w=800&h=800&fit=inside&we&output=webp&q=78'
  const attempts = [proxyUrl, sourceUrl]
  let lastError = ''

  for (const url of attempts) {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          headers: {
            Accept: 'image/webp,image/apng,image/*,*/*;q=0.8',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36',
          },
        },
        20000
      )
      if (!response.ok) {
        lastError = `HTTP ${response.status}`
        continue
      }
      const contentType = String(response.headers.get('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase()
      if (!contentType.startsWith('image/')) {
        lastError = `unexpected content-type: ${contentType || 'none'}`
        continue
      }
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.byteLength < 64) {
        lastError = 'empty image'
        continue
      }
      return { bytes, contentType }
    } catch (error) {
      lastError = error?.name === 'AbortError' ? 'timeout' : error?.message || 'fetch failed'
    }
  }
  throw new Error(lastError || 'download failed')
}

const uploadImage = async (projectUrl, serviceKey, src) => {
  const path = objectPathFor(src)
  const publicUrl = `${projectUrl}/storage/v1/object/public/${BUCKET}/${path}`
  if (await objectExists(publicUrl)) return { url: publicUrl, reused: true }

  const { bytes, contentType } = await downloadImage(src)
  const uploadUrl = `${projectUrl}/storage/v1/object/${BUCKET}/${path}`
  const response = await fetchWithTimeout(
    uploadUrl,
    {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': contentType,
        'x-upsert': 'true',
        'cache-control': 'public, max-age=31536000, immutable',
      },
      body: bytes,
    },
    30000
  )
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(
      `storage upload HTTP ${response.status}${text ? `: ${text.slice(0, 140)}` : ''}`
    )
  }
  return { url: publicUrl, reused: false }
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, message: 'Method not allowed' })
  }
  if (!isCronRequest(req)) {
    return sendJson(res, 401, {
      ok: false,
      code: 'unauthorized',
      message: 'Cron secret is required.',
    })
  }

  const { url, serviceKey } = getSupabaseConfig()
  if (!url || !serviceKey) {
    return sendJson(res, 503, {
      ok: false,
      code: 'service_role_missing',
      message: 'SUPABASE_SERVICE_ROLE_KEY is not set for this deployment.',
    })
  }
  const projectUrl = url.replace(/\/+$/, '')

  const parsedUrl = new URL(req.url || '/', 'https://local')
  const requested = Number(parsedUrl.searchParams.get('limit') || DEFAULT_BATCH)
  const batchSize = Math.max(
    1,
    Math.min(MAX_BATCH, Number.isFinite(requested) ? Math.floor(requested) : DEFAULT_BATCH)
  )

  const rows = []
  for (const key of STORE_KEYS) {
    const row = await readStoreRow(key, true)
    if (!row.ok) {
      console.error('[resellerhub-images] read failed', key, row.status || '', row.code || '', row.message || '')
      const failure = {
        ok: false,
        code: 'supabase_error',
        message: `Could not read the ${key} row.`,
      }
      console.log('[resellerhub-images]', JSON.stringify(failure))
      return sendJson(res, 502, failure)
    }
    if (row.value !== null && row.value !== undefined) {
      rows.push({ key, value: row.value })
    }
  }

  const pending = collectPendingImages(rows, projectUrl)
  const candidates = pending.urls
  const batch = candidates.slice(0, batchSize)
  const urlMap = new Map()
  const failures = []
  let reused = 0

  if (batch.length > 0) {
    let nextIndex = 0
    const worker = async () => {
      while (true) {
        const index = nextIndex
        nextIndex += 1
        if (index >= batch.length) return
        const src = batch[index]
        try {
          const result = await uploadImage(projectUrl, serviceKey, src)
          urlMap.set(src, result.url)
          if (result.reused) reused += 1
        } catch (error) {
          failures.push({
            url: src,
            message: String(error?.message || error).slice(0, 180),
          })
        }
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, batch.length) }, () => worker())
    )
  }

  let updatedRows = 0
  let replaced = 0
  if (urlMap.size > 0) {
    // Re-read right before saving and write only if the row has not changed
    // since that read. A concurrent invocation or admin save therefore cannot
    // lose the other side's updates; on a conflict we retry with fresh data.
    for (const key of STORE_KEYS) {
      let savedRow = false
      let lastError = null
      for (let attempt = 0; attempt < 12 && !savedRow; attempt += 1) {
        const current = await readStoreRow(key, true)
        if (!current.ok) {
          lastError = current
          break
        }
        if (current.value === null || current.value === undefined) {
          savedRow = true
          break
        }
        const mapped = applyImageMap(current.value, urlMap, projectUrl)
        if (mapped.changed === 0) {
          savedRow = true
          break
        }
        const saved = current.updatedAt
          ? await writeStoreRowIfUnchanged(key, mapped.value, current.updatedAt)
          : await writeStoreRow(key, mapped.value)
        if (saved.ok) {
          updatedRows += 1
          replaced += mapped.changed
          savedRow = true
          break
        }
        lastError = saved
        if (saved.code !== 'conflict') break
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
      if (!savedRow) {
        console.error(
          '[resellerhub-images] write failed',
          key,
          lastError?.status || '',
          lastError?.code || '',
          lastError?.message || ''
        )
        const failure = {
          ok: false,
          code: 'supabase_write_failed',
          message: lastError?.message || `Could not save the ${key} row.`,
          migrated: urlMap.size,
          failed: failures.length,
          updatedRows,
          replaced,
        }
        console.log('[resellerhub-images]', JSON.stringify(failure))
        return sendJson(res, 502, failure)
      }
    }
  }

  // Count what is still unhosted after the save so callers can tell whether
  // the migration has finished without another slow public read.
  let remaining = null
  let externalRemaining = null
  let localRemaining = null
  let freshRows = []
  for (const key of STORE_KEYS) {
    const row = await readStoreRow(key, true)
    if (row.ok && row.value !== null && row.value !== undefined) {
      freshRows.push({ key, value: row.value })
    }
  }
  if (freshRows.length > 0) {
    const fresh = collectPendingImages(freshRows, projectUrl)
    remaining = fresh.urls.length
    externalRemaining = fresh.external
    localRemaining = fresh.local
  }

  const summary = {
    ok: true,
    total: candidates.length,
    processed: batch.length,
    migrated: urlMap.size,
    reused,
    replaced,
    updatedRows,
    failed: failures.length,
    failures: failures.slice(0, 5),
    remaining,
    externalRemaining,
    localRemaining,
    at: new Date().toISOString(),
  }
  console.log('[resellerhub-images]', JSON.stringify(summary))
  return sendJson(res, 200, summary)
}
