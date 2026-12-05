// Helpers that keep leftover template artwork and placeholder links off the
// live storefront.

// Uploaded artwork that must not be shown again: the template's promo strip
// advertises a "20% OFF" discount the shop does not run. The hero slides and
// side banners stay as the owner arranged them, so those files are not listed.
const RETIRED_ASSET_FILES = [
  '1794625058910-sysczx.webp', // promo banner: "20% OFF"
  '1794625059133-mh0hqf.webp', // promo banner: "Special offer / exclusive deals"
]

export const isRetiredAsset = (src) => {
  if (typeof src !== 'string') return false
  return RETIRED_ASSET_FILES.some((file) => src.includes(file))
}

// Anything served from /images/... is bundled demo art from the original
// grocery template. Real content is uploaded to Supabase Storage (https://...)
// or stored inline as a data URL, so those are never treated as demo.
export const isDemoAsset = (src) =>
  typeof src === 'string' && (/^\/?images\//i.test(src.trim()) || isRetiredAsset(src))

const GENERIC_SOCIAL =
  /^(?:https?:\/\/)?(?:www\.)?(?:facebook|instagram|youtube|twitter|x|tiktok|linkedin)\.com\/?$/i

// The template shipped https://facebook.com/ etc. as placeholders. Those links
// look active but send customers to the network home page, so hide them.
export const isRealSocialUrl = (url) =>
  typeof url === 'string' && url.trim() !== '' && !GENERIC_SOCIAL.test(url.trim())
