import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const vendorChunk = (rawId) => {
  const id = rawId.replace(/\\/g, '/')
  if (!id.includes('node_modules')) return undefined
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
  const siteVerification = String(env.VITE_GOOGLE_SITE_VERIFICATION || '').trim()
  const googleSiteVerification = siteVerification
    ? {
        name: 'google-site-verification',
        transformIndexHtml: () => [
          {
            tag: 'meta',
            attrs: {
              name: 'google-site-verification',
              content: siteVerification,
            },
            injectTo: 'head',
          },
        ],
      }
    : null

  return {
    plugins: [react(), googleSiteVerification].filter(Boolean),
    build: {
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
