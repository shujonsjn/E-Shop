// Downloads product images as a ZIP built in the browser. Each product gets a
// folder named after it and the archive contains images only — no CSV, JSON or
// report files. `client-zip` is loaded on demand so the admin bundle stays
// small until someone actually downloads images.

const IMAGE_CONCURRENCY = 5
const IMAGE_TIMEOUT_MS = 30000
const FOLDER_NAME_MAX = 100
const PROGRESS_THROTTLE_MS = 80

const INVALID_FILE_CHARS = /[<>:"/\\|?*\u0000-\u001F\u007F]/g
const RESERVED_FILE_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

const EXTENSIONS_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/pjpeg': 'jpg',
  'image/png': 'png',
  'image/x-png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/tiff': 'tif',
}

const KNOWN_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'svg',
  'bmp',
  'ico',
  'avif',
  'heic',
  'heif',
  'tif',
  'tiff',
])

const createAbortError = () => {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('Image download cancelled', 'AbortError')
  }
  const error = new Error('Image download cancelled')
  error.name = 'AbortError'
  return error
}

const cleanFolderText = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(INVALID_FILE_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim()

/** Makes one product name safe as a folder on Windows, macOS and Linux. */
export const sanitizeProductFolderName = (value, fallback = 'product') => {
  let name = cleanFolderText(value)
  if (!name) name = cleanFolderText(fallback)
  if (!name) name = 'product'
  if (RESERVED_FILE_NAMES.test(name)) name = `_${name}`

  const chars = Array.from(name)
  if (chars.length > FOLDER_NAME_MAX) {
    name = chars.slice(0, FOLDER_NAME_MAX).join('').replace(/[.\s]+$/g, '').trim()
  }
  return name || 'product'
}

const uniqueFolderName = (base, used) => {
  let candidate = base
  let suffix = 2
  while (used.has(candidate.toLowerCase())) {
    const marker = ` (${suffix})`
    const chars = Array.from(base)
    const trimmedBase = chars
      .slice(0, Math.max(1, FOLDER_NAME_MAX - marker.length))
      .join('')
      .replace(/[.\s]+$/g, '')
      .trim()
    candidate = `${trimmedBase || 'product'}${marker}`
    suffix += 1
  }
  used.add(candidate.toLowerCase())
  return candidate
}

const resolveImageUrl = (raw) => {
  const value = String(raw ?? '').trim()
  if (!value) return ''
  if (/^data:image\//i.test(value)) return value
  try {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://localhost'
    const parsed = new URL(value, `${origin}/`)
    if (!/^(?:https?:|blob:)$/i.test(parsed.protocol)) return ''
    return parsed.href
  } catch {
    return ''
  }
}

/**
 * All unique image URLs of one product, cover first, in their stored order.
 * Older products may only have `image` or `gallery`, so both are included.
 */
export const getProductImageUrls = (product) => {
  if (!product) return []
  const candidates = []
  const addList = (list) => {
    if (!Array.isArray(list)) return
    list.forEach((item) => {
      if (typeof item === 'string') candidates.push(item)
    })
  }
  // The table uses `images[0]` as the cover, then falls back to `image`.
  // Keep that cover first, then the stored order, then legacy `gallery` items.
  addList(product.images)
  if (typeof product.image === 'string') candidates.push(product.image)
  addList(product.gallery)

  const seen = new Set()
  const urls = []
  candidates.forEach((raw) => {
    const resolved = resolveImageUrl(raw)
    if (!resolved || seen.has(resolved)) return
    seen.add(resolved)
    urls.push(resolved)
  })
  return urls
}

const productDisplayName = (product, index = 0) =>
  String(
    product?.name ||
      product?.name_bn ||
      product?.slug ||
      `product-${product?.id ?? index + 1}`
  ).trim()

const dateStamp = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const buildPlan = (products, { single = false } = {}) => {
  const list = (Array.isArray(products) ? products : []).filter(Boolean)
  const usedFolders = new Set()
  const emptyProducts = []
  const tasks = []
  let folderForFirstProduct = ''

  list.forEach((product, index) => {
    const name = productDisplayName(product, index)
    const fallback = product?.slug || `product-${product?.id ?? index + 1}`
    const baseFolder = sanitizeProductFolderName(name, fallback)
    const urls = getProductImageUrls(product)

    if (urls.length === 0) {
      emptyProducts.push({ id: product?.id, name })
      return
    }

    const folder = uniqueFolderName(baseFolder, usedFolders)
    if (!folderForFirstProduct) folderForFirstProduct = folder
    urls.forEach((url) => {
      tasks.push({
        productId: product?.id,
        productName: name,
        url,
        folder,
      })
    })
  })

  const zipName =
    single && folderForFirstProduct
      ? `${folderForFirstProduct}.zip`
      : `product-images-${dateStamp()}.zip`

  return {
    zipName,
    totalProducts: list.length,
    productsWithImages: usedFolders.size,
    emptyProducts,
    tasks,
    totalImages: tasks.length,
  }
}

const extensionFromUrl = (url) => {
  try {
    const pathname = new URL(url).pathname
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i)
    if (!match) return ''
    const ext = match[1].toLowerCase()
    if (!KNOWN_EXTENSIONS.has(ext)) return ''
    return ext === 'jpeg' ? 'jpg' : ext === 'tiff' ? 'tif' : ext
  } catch {
    return ''
  }
}

const extensionForImage = (contentType, url) => {
  const mime = String(contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  if (EXTENSIONS_BY_MIME[mime]) return EXTENSIONS_BY_MIME[mime]
  return extensionFromUrl(url) || 'jpg'
}

const fetchImageBlob = async (url, signal) => {
  if (signal?.aborted) return { ok: false, reason: 'aborted' }

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, IMAGE_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })

  try {
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      },
      signal: controller.signal,
    })

    if (!response.ok) {
      try {
        await response.body?.cancel()
      } catch {
        /* the body may already be closed */
      }
      return { ok: false, reason: `http_${response.status}` }
    }

    const rawContentType = String(response.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase()
    const genericContentType =
      !rawContentType ||
      rawContentType === 'application/octet-stream' ||
      rawContentType === 'binary/octet-stream'
    const urlExtension = extensionFromUrl(url)
    if (!rawContentType.startsWith('image/') && !(genericContentType && urlExtension)) {
      try {
        await response.body?.cancel()
      } catch {
        /* ignore */
      }
      return { ok: false, reason: 'not_image' }
    }

    const ext = extensionForImage(rawContentType, url)
    const blob = await response.blob()
    if (!blob || blob.size === 0) return { ok: false, reason: 'empty' }
    return { ok: true, blob, ext }
  } catch {
    if (timedOut) return { ok: false, reason: 'timeout' }
    if (signal?.aborted) return { ok: false, reason: 'aborted' }
    return { ok: false, reason: 'network' }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Keep the URL alive briefly so Safari has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/**
 * Streams all images of the given products into one ZIP and saves it through
 * the browser. Only images are included. Products without images are skipped
 * and reported in `emptyProducts`; individual failures are reported in
 * `failures` instead of failing the whole archive. Cancelling `signal` rejects
 * with an AbortError.
 *
 * @param {Array<object>} products
 * @param {{ signal?: AbortSignal, onProgress?: (progress: object) => void, single?: boolean }} options
 *   `single` names the archive after the product (row download); otherwise the
 *   archive is always `product-images-YYYY-MM-DD.zip` (bulk download), even for
 *   one selected product.
 */
export const downloadProductImagesZip = async (products, options = {}) => {
  const { signal, onProgress, single = false } = options
  const plan = buildPlan(products, { single })

  const emitPrepared = () => {
    onProgress?.({
      phase: 'prepared',
      zipName: plan.zipName,
      total: plan.totalImages,
      totalProducts: plan.totalProducts,
      productsWithImages: plan.productsWithImages,
      emptyProducts: plan.emptyProducts,
      processed: 0,
      bytes: 0,
      failed: 0,
    })
  }

  emitPrepared()

  if (plan.tasks.length === 0) {
    const error = new Error('No images to download')
    error.code = 'no_images'
    error.result = {
      zipName: plan.zipName,
      total: 0,
      totalProducts: plan.totalProducts,
      downloaded: 0,
      failed: 0,
      failures: [],
      emptyProducts: plan.emptyProducts,
      bytes: 0,
    }
    throw error
  }

  if (signal?.aborted) throw createAbortError()

  const { downloadZip } = await import('client-zip')

  const failures = []
  let processed = 0
  let downloaded = 0
  let bytes = 0
  let lastProgressAt = 0
  const folderImageCounts = new Map()
  const lastModified = new Date()

  const emitProgress = (phase = 'downloading', force = false) => {
    const now = Date.now()
    if (!force && now - lastProgressAt < PROGRESS_THROTTLE_MS) return
    lastProgressAt = now
    onProgress?.({
      phase,
      zipName: plan.zipName,
      total: plan.tasks.length,
      totalProducts: plan.totalProducts,
      productsWithImages: plan.productsWithImages,
      emptyProducts: plan.emptyProducts,
      processed,
      bytes,
      failed: failures.length,
    })
  }

  async function* zipEntries() {
    const tasks = plan.tasks
    const pending = new Map()
    let nextIndex = 0
    let active = 0

    const startFetch = (index) => {
      const task = tasks[index]
      active += 1
      const promise = fetchImageBlob(task.url, signal).finally(() => {
        active -= 1
      })
      pending.set(index, promise)
    }

    const fillWindow = () => {
      while (!signal?.aborted && nextIndex < tasks.length && active < IMAGE_CONCURRENCY) {
        startFetch(nextIndex)
        nextIndex += 1
      }
    }

    for (let index = 0; index < tasks.length; index += 1) {
      fillWindow()
      if (signal?.aborted) throw createAbortError()

      const task = tasks[index]
      const fetched = await pending.get(index)
      pending.delete(index)
      fillWindow()

      if (signal?.aborted) throw createAbortError()

      processed += 1
      if (fetched.ok) {
        downloaded += 1
        bytes += fetched.blob.size
        const count = (folderImageCounts.get(task.folder) || 0) + 1
        folderImageCounts.set(task.folder, count)
        const fileName = `${String(count).padStart(2, '0')}.${fetched.ext}`
        emitProgress('downloading')
        yield {
          name: `${task.folder}/${fileName}`,
          input: fetched.blob,
          lastModified,
        }
      } else {
        failures.push({
          productId: task.productId,
          productName: task.productName,
          url: task.url,
          reason: fetched.reason,
        })
        emitProgress('downloading')
      }
    }
  }

  const result = () => ({
    zipName: plan.zipName,
    total: plan.tasks.length,
    totalProducts: plan.totalProducts,
    downloaded,
    failed: failures.length,
    failures: failures.slice(),
    emptyProducts: plan.emptyProducts.slice(),
    bytes,
  })

  let blob
  try {
    const response = downloadZip(zipEntries(), { buffersAreUTF8: true })
    blob = await response.blob()
  } catch (error) {
    if (signal?.aborted) throw createAbortError()
    if (error?.name === 'AbortError') throw error
    if (downloaded === 0) {
      const noImages = new Error('No images could be downloaded')
      noImages.code = 'no_images'
      noImages.result = result()
      throw noImages
    }
    throw error
  }

  if (signal?.aborted) throw createAbortError()

  if (downloaded === 0) {
    const noImages = new Error('No images could be downloaded')
    noImages.code = 'no_images'
    noImages.result = result()
    throw noImages
  }

  emitProgress('packing', true)
  saveBlob(blob, plan.zipName)
  const finalResult = result()
  emitProgress('done', true)
  return finalResult
}
