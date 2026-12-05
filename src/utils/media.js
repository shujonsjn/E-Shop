// Helpers that keep leftover template artwork and placeholder links off the
// live storefront.

// Uploaded artwork that must not be shown again: it advertises discounts the
// shop does not run (15% / 20% off), is an "App Store / Google Play only"
// banner for an app that does not exist, or has a deployment URL baked into
// the image. The files stay in storage, but the storefront hides them until
// the owner uploads a replacement through Admin -> Site Content.
const RETIRED_ASSET_FILES = [
  '1794625057754-nfj5kq.webp', // hero: "UP TO 15% OFF"
  '1796127404728-c5njp3.webp', // hero: prints e-shop-peach-tho-49.vercel.app
  '1794636362470-ji040x.webp', // side banner: app-only / App Store buttons
  '1794625058691-52jh12.webp', // side banner: "Special offer / big discount"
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
