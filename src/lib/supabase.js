// The Supabase SDK is the largest dependency in the storefront bundle. It is
// loaded on demand (first cloud sync, sign-in, order, media upload) so the
// first paint only waits for the small storefront shell and the cached data.
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)
export const supabaseProjectUrl = url || ''

let clientPromise = null

const createSupabaseClient = async () => {
  if (!isSupabaseConfigured) return null
  const { createClient } = await import('@supabase/supabase-js')
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
    global: { headers: { 'x-application-name': 'e-shop' } },
  })
}

/**
 * Returns the shared Supabase client, loading the SDK only once. Resolves to
 * `null` when the project has no Supabase environment configured.
 */
export const getSupabase = () => {
  if (!isSupabaseConfigured) return Promise.resolve(null)
  if (!clientPromise) {
    clientPromise = createSupabaseClient().catch((error) => {
      // Allow a later retry (for example after a transient chunk-load failure).
      clientPromise = null
      throw error
    })
  }
  return clientPromise
}
