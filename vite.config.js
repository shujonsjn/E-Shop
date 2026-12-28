import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// client-zip is written for modern engines and uses BigInt literals (`0n`),
// which esbuild cannot lower to the safari12 target. Rewriting them as
// `BigInt(0)` keeps the older-iOS build possible; the chunk is only loaded on
// demand from the admin "download images" action, never by the storefront.
const clientZipBigInts = {
  name: 'client-zip-bigint-literals',
  enforce: 'pre',
  transform(code, id) {
    if (!id.replace(/\\/g, '/').includes('/node_modules/client-zip/')) return null
    if (!id.endsWith('.js')) return null
    return {
      code: code.replace(/\b(0[xX][0-9a-fA-F]+|\d+)n\b/g, 'BigInt($1)'),
      map: null,
    }
  },
}

const vendorChunk = (rawId) => {
  const id = rawId.replace(/\\/g, '/')
  if (!id.includes('node_modules')) return undefined
  // client-zip is only used by the admin "download images as ZIP" action. It
  // contains BigInt literals (`0n`), which older iOS Safari cannot even parse,
  // so it must never share the eagerly preloaded vendor chunk with the shop.
  if (id.includes('/node_modules/client-zip/')) return undefined
  // Keep the Supabase SDK in its own lazily loaded chunk; it must never share
  // a chunk with eagerly imported UI code.
  if (id.includes('/node_modules/@supabase/')) return 'supabase'
  if (id.includes('/node_modules/lucide-react/')) return 'icons'
  if (
    id.includes('/node_modules/react/') ||
    id.includes('/node_modules/react-dom/') ||
    id.includes('/node_modules/scheduler/')
  ) {
    return 'react-vendor'
  }
  if (
    id.includes('/node_modules/react-router/') ||
    id.includes('/node_modules/react-router-dom/') ||
    id.includes('/node_modules/@remix-run/')
  ) {
    return 'router'
  }
  return 'vendor'
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Search-engine ownership meta tags. Google is usually verified by the
  // static HTML file in public/, but the meta tag stays supported; Bing
  // Webmaster Tools only offers an XML file or the msvalidate.01 meta tag.
  const verificationTags = [
    ['google-site-verification', env.VITE_GOOGLE_SITE_VERIFICATION],
    ['msvalidate.01', env.VITE_BING_SITE_VERIFICATION],
  ]
    .map(([name, raw]) => ({ name, content: String(raw || '').trim() }))
    .filter((entry) => entry.content)
  const siteVerification = verificationTags.length
    ? [
        {
          name: 'seo-site-verification',
          transformIndexHtml: () =>
            verificationTags.map(({ name, content }) => ({
              tag: 'meta',
              attrs: { name, content },
              injectTo: 'head',
            })),
        },
      ]
    : []

  return {
    plugins: [clientZipBigInts, react(), ...siteVerification],
    build: {
      // Safari 12 = iOS 12.5, the oldest iOS that still gets a modern module
      // build. The runtime APIs Safari 12/13 lack are shimmed in
      // src/polyfills.js so iPhones that never updated past iOS 12/13 can boot.
      target: ['es2019', 'safari12'],
      rollupOptions: {
        output: {
          manualChunks: vendorChunk,
        },
      },
    },
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: false,
      open: false,
      watch: {
        usePolling: true,
        interval: 100,
      },
    },
  }
})
