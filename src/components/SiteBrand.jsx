import { useEffect, useState } from 'react'
import SafeImage from './SafeImage'
import { useSettings } from '../context/SettingsContext'

// Bundled basket mark used when no custom logo is uploaded. It is the icon
// portion of the Kinile.com brand lockup; the site name text sits beside it.
export const DEFAULT_SITE_LOGO = '/images/kinile-mark.png'

const splitName = (value) => {
  const name = String(value || '').trim() || 'Kinile.com'
  const dot = name.lastIndexOf('.')
  if (dot > 0 && dot < name.length - 1) {
    return [name.slice(0, dot), name.slice(dot)]
  }
  return [name, '']
}

const BrandMark = ({ src, heightClass, badge }) => {
  const [wide, setWide] = useState(false)

  useEffect(() => {
    setWide(false)
  }, [src])

  // A full horizontal logo (icon + wordmark) is cropped to its left icon so the
  // text beside it is the real site name, not a second baked-in wordmark.
  const handleLoad = (event) => {
    const { naturalWidth, naturalHeight } = event.currentTarget
    if (naturalWidth && naturalHeight && naturalWidth / naturalHeight > 2.2) {
      setWide(true)
    }
  }

  const image = wide ? (
    <span
      className={`relative block shrink-0 overflow-hidden ${heightClass}`}
      style={{ aspectRatio: '124 / 90' }}
    >
      <SafeImage
        src={src}
        alt=""
        loading="eager"
        onLoad={handleLoad}
        className="absolute left-0 top-0 h-full w-auto max-w-none object-contain"
      />
    </span>
  ) : (
    <SafeImage
      src={src}
      alt=""
      loading="eager"
      onLoad={handleLoad}
      className={`${heightClass} w-auto shrink-0 object-contain`}
    />
  )

  if (!badge) return image
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-black/5">
      {image}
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
  badge = false,
}) => {
  const { settings } = useSettings()
  const logoSrc = String(settings?.siteLogo || '').trim() || DEFAULT_SITE_LOGO
  const [base, suffix] = splitName(settings?.siteName)

  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <BrandMark src={logoSrc} heightClass={markClass} badge={badge} />
      <span className={`whitespace-nowrap ${nameClass}`}>
        <span className={baseClass}>{base}</span>
        {suffix ? <span className={accentClass}>{suffix}</span> : null}
      </span>
    </span>
  )
}

export default SiteBrand
