// The only Supabase client in the app. Uses the anon key: every authorization decision is
// made by Postgres RLS. Never import this from unit-tested lib modules (it throws without env).
import { createClient } from '@supabase/supabase-js'
import { authStorageOptions } from '../demo/storage'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !anonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Run ./scripts/local-env.sh (see README, "Local development").',
  )
}

export const supabaseUrl = url
export const supabaseAnonKey = anonKey

export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
    ...authStorageOptions(typeof sessionStorage === 'undefined' ? null : sessionStorage),
  },
})
