import { useEffect, useState } from 'react'
import SafeImage from './SafeImage'
import { useSettings } from '../context/SettingsContext'

// Bundled basket mark used when no custom logo is uploaded. It is the icon
// portion of the Kinile.com brand lockup; the site name text sits beside it.
// The PNG has a fully transparent background.
export const DEFAULT_SITE_LOGO = '/images/kinile-mark.png'

const MARK_RATIO = 124 / 90

const splitName = (value) => {
  const name = String(value || '').trim() || 'Kinile.com'
  const dot = name.lastIndexOf('.')
  if (dot > 0 && dot < name.length - 1) {
    return [name.slice(0, dot), name.slice(dot)]
  }
  return [name, '']
}

// Cuts the left icon out of a wide logo (icon + wordmark) and makes its white
// background transparent so the mark sits cleanly on dark headers/footers.
const extractMark = (img) => {
  const nw = img.naturalWidth
  const nh = img.naturalHeight
  if (!nw || !nh) return null
  const cropW = Math.max(1, Math.min(nw, Math.round(nh * MARK_RATIO)))
  const canvas = document.createElement('canvas')
  canvas.width = cropW
  canvas.height = nh
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, cropW, nh, 0, 0, cropW, nh)

  const pixels = ctx.getImageData(0, 0, cropW, nh)
  const data = pixels.data
  const removed = new Uint8Array(cropW * nh)
  const stack = []
  const isWhite = (idx) => {
    const p = idx * 4
    return data[p] > 228 && data[p + 1] > 228 && data[p + 2] > 228
  }
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= cropW || y >= nh) return
    const idx = y * cropW + x
    if (removed[idx] || !isWhite(idx)) return
    removed[idx] = 1
    stack.push(idx)
  }
  for (let x = 0; x < cropW; x += 1) {
    visit(x, 0)
    visit(x, nh - 1)
  }
  for (let y = 0; y < nh; y += 1) {
    visit(0, y)
    visit(cropW - 1, y)
  }
  while (stack.length) {
    const idx = stack.pop()
    const x = idx % cropW
    const y = (idx - x) / cropW
    visit(x - 1, y)
    visit(x + 1, y)
    visit(x, y - 1)
    visit(x, y + 1)
  }
  for (let idx = 0; idx < removed.length; idx += 1) {
    if (removed[idx]) data[idx * 4 + 3] = 0
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL('image/png')
}

const BrandMark = ({ src, heightClass }) => {
  const [processed, setProcessed] = useState(null)

  useEffect(() => {
    setProcessed(null)
  }, [src])

  const handleLoad = (event) => {
    if (processed) return
    const img = event.currentTarget
    const nw = img.naturalWidth
    const nh = img.naturalHeight
    if (!nw || !nh || nw / nh <= 2.2) return
    try {
      const mark = extractMark(img)
      setProcessed(mark || DEFAULT_SITE_LOGO)
    } catch {
      // Canvas is blocked for a cross-origin image without CORS: fall back to
      // the transparent bundled mark instead of a white rectangle.
      setProcessed(DEFAULT_SITE_LOGO)
    }
  }

  const displaySrc = processed || src
  const needsCors = /^https?:/i.test(displaySrc)

  return (
    <span
      className={`relative block shrink-0 overflow-hidden ${heightClass}`}
      style={{ aspectRatio: '124 / 90' }}
    >
      <SafeImage
        src={displaySrc}
        alt=""
        loading="eager"
        onLoad={handleLoad}
        crossOrigin={needsCors ? 'anonymous' : undefined}
        className="absolute left-0 top-0 h-full w-auto max-w-none object-contain"
      />
    </span>
  )
}

// Brand lockup: logo mark first, then the editable site name text.
const SiteBrand = ({
  markClass = 'h-10',
  nameClass = 'text-xl font-extrabold leading-none tracking-tight sm:text-2xl',
  baseClass = 'text-[#0B4DA2]',
  accentClass = 'text-[#F28C28]',
  className = '',
}) => {
  const { settings } = useSettings()
  const logoSrc = String(settings?.siteLogo || '').trim() || DEFAULT_SITE_LOGO
  const [base, suffix] = splitName(settings?.siteName)

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <BrandMark src={logoSrc} heightClass={markClass} />
      <span className={`whitespace-nowrap ${nameClass}`}>
        <span className={baseClass}>{base}</span>
        {suffix ? <span className={accentClass}>{suffix}</span> : null}
      </span>
    </span>
  )
}

export default SiteBrand
