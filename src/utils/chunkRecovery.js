// After a new deploy Vercel replaces the hashed JS files. A tab that was left
// open on the previous build still points at the old chunk names, so opening
// any lazy-loaded page (product, cart, admin…) fails to fetch its chunk and the
// error boundary shows "Something went wrong". Reloading once picks up the new
// index.html and the page opens normally. The guard stops a reload loop when a
// chunk is genuinely missing (for example, a network failure).
const RELOAD_KEY = 'gb_chunk_reload_at'
const RELOAD_COOLDOWN_MS = 15000
let reloadTried = false

const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /loading chunk \S+ failed/i,
  /chunkloaderror/i,
  /failed to load module script/i,
]

export const isChunkLoadError = (error) => {
  if (!error) return false
  const text = `${error.name || ''} ${error.message || ''} ${error.stack || ''}`
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(text))
}

export const reloadOnceForChunkError = () => {
  if (reloadTried) return false
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (last && Date.now() - last < RELOAD_COOLDOWN_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // Storage blocked: the in-memory guard still allows one reload per page.
  }
  reloadTried = true
  window.location.reload()
  return true
}
