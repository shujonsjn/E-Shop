import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'

// One safe image element for every product / banner image on the storefront.
// - Lazy-loads and decodes off the main thread by default so long catalog pages
//   do not block first paint.
// - Shows a neutral, light-grey placeholder when an image is missing, blocked
//   by the network or points at a deleted file, instead of the browser's broken
//   image icon.
// - Resets itself when the `src` changes (gallery thumbnails, new search page).
const SafeImage = ({
  src,
  alt = '',
  className = '',
  loading = 'lazy',
  decoding = 'async',
  priority = false,
  onLoad,
  onError,
  ...rest
}) => {
  const cleanSrc = typeof src === 'string' ? src.trim() : ''
  const [failed, setFailed] = useState(!cleanSrc)

  useEffect(() => {
    setFailed(!cleanSrc)
  }, [cleanSrc])

  if (!cleanSrc || failed) {
    const decorative = !alt
    return (
      <span
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : alt}
        aria-hidden={decorative || undefined}
        data-image-fallback="true"
        className={`inline-flex min-h-6 min-w-6 items-center justify-center overflow-hidden bg-gray-100 text-gray-300 ${className}`}
      >
        <ImageOff aria-hidden="true" className="h-1/2 max-h-8 w-1/2 max-w-8 opacity-70" />
      </span>
    )
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      loading={priority ? 'eager' : loading}
      decoding={decoding}
      {...(priority ? { fetchpriority: 'high' } : {})}
      onLoad={onLoad}
      onError={(event) => {
        setFailed(true)
        onError?.(event)
      }}
      className={className}
      {...rest}
    />
  )
}

export default SafeImage
