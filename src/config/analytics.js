// Public measurement IDs for GA4 and the Meta Pixel.
//
// These are NOT secrets — they are meant to ship inside the browser bundle
// (the same way the official snippets include them). Keeping them here means
// the site starts tracking after a normal `git push` without needing access to
// the Vercel dashboard.
//
// Vercel Environment Variables (VITE_GA4_ID / VITE_META_PIXEL_ID) still win
// when they exist, so either method works.
export const GA4_MEASUREMENT_ID = 'G-99XHCMXG8V'
export const META_PIXEL_ID = '1660094582584758'
