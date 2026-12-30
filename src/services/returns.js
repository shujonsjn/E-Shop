import { uploadDataUrl } from './media'
import { MAX_RETURN_PHOTOS } from '../utils/returns'

// Return photos are optionally attached to a request. Raw camera photos are far
// too large for an order row, so each file is resized/compressed in the browser
// and uploaded to Supabase Storage (media/returns/...). If storage is not
// reachable the compressed data URL is kept instead so the request is not lost.

const MAX_DIMENSION = 1100
const JPEG_QUALITY = 0.72

const compressImageFile = (file) =>
  new Promise((resolve, reject) => {
    if (!file || !/^image\//i.test(file.type || '')) {
      reject(new Error('not_image'))
      return
    }
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read_failed'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('decode_failed'))
      img.onload = () => {
        try {
          const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width || 1, img.height || 1))
          const width = Math.max(1, Math.round((img.width || 1) * scale))
          const height = Math.max(1, Math.round((img.height || 1) * scale))
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const context = canvas.getContext('2d')
          context.fillStyle = '#ffffff'
          context.fillRect(0, 0, width, height)
          context.drawImage(img, 0, 0, width, height)
          resolve(canvas.toDataURL('image/jpeg', JPEG_QUALITY))
        } catch (error) {
          reject(error)
        }
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })

/**
 * Compresses and uploads up to MAX_RETURN_PHOTOS selected files.
 * Returns an array of URLs (or fallback data URLs for files that could not be
 * uploaded). Unreadable files are skipped silently.
 */
export const uploadReturnPhotos = async (files = []) => {
  const list = Array.from(files || []).slice(0, MAX_RETURN_PHOTOS)
  const urls = []
  for (const file of list) {
    try {
      const dataUrl = await compressImageFile(file)
      const uploaded = await uploadDataUrl(dataUrl, 'returns')
      urls.push(uploaded || dataUrl)
    } catch {
      // Skip an unreadable/unsupported file; the rest of the request still works.
    }
  }
  return urls
}
