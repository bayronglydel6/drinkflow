import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabaseConfigurationError = Boolean(supabaseUrl) !== Boolean(supabaseAnonKey)
  ? 'Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable Supabase authentication.'
  : ''

export const supabaseClient = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      persistSession: true,
    },
  })
  : null

export function getDrinkFlowProfile(user) {
  const role = user.app_metadata?.role
  const roleKey = role === 'store_owner' ? 'store'
    : role === 'admin' ? 'admin'
      : role === 'delivery' ? 'delivery'
        : null
  return {
    id: user.id,
    email: user.email || '',
    name: user.user_metadata?.full_name || user.email || 'DrinkFlow user',
    role: roleKey,
    storeId: user.app_metadata?.store_id || '',
    referenceCode: user.app_metadata?.reference_code || '',
    authProvider: 'supabase',
  }
}
