// Test-only: the service role key comes from web/.env.test.local and is never used in web/src.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

export function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of readFileSync(new URL('../.env.test.local', import.meta.url), 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m) out[m[1]!] = m[2]!
  }
  return out
}

export function adminClient() {
  const env = loadEnv()
  return createClient(env.VITE_SUPABASE_URL!, env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
