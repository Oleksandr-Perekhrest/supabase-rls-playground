// reset-demo: the daily reset of the shared demo world, called by pg_cron (via
// private.invoke_edge_function) with the shared secret in `x-cron-secret`.
//
// Uses the service role for two things only (spec §8.6):
//   1. the service-role-only RPC public.reset_demo, which restores the demo/ghost accounts with
//      DEMO_PASSWORD and re-seeds the demo teams;
//   2. the Storage API: list demo attachments with the service-role-only RPC
//      public.demo_attachment_paths and remove them (a SQL delete would leave the files behind).
// The storage sweep runs AFTER the database reset, so a file uploaded to a demo card while the
// reset runs (into the old demo team's folder) is swept now instead of the next night.
// Regular teams' data and files are never touched: demo_attachment_paths excludes their folders.
// The password is never logged.
import '@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from '@supabase/supabase-js'
import { isCronRequest } from '../_shared/cron.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const BUCKET = 'card-attachments'
const CHUNK = 100
const PAGE_SIZE = 1000 // PostgREST max_rows
const MAX_PAGES = 20

function failed(step: 'config' | 'storage' | 'database', message: string): Response {
  console.error('reset-demo failed', step, message)
  return json(500, { error: 'reset_failed', step })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (!(await isCronRequest(req))) return json(401, { error: 'unauthorized' })

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const password = Deno.env.get('DEMO_PASSWORD')
  if (!url || !serviceKey || !password) return failed('config', 'missing env')

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Step 1: restore the demo accounts and re-seed the demo data. A failure here does not stop
  // the storage sweep: demo files are swept either way.
  let databaseError: string | null = null
  try {
    const { error } = await admin.rpc('reset_demo', { p_password: password })
    if (error) databaseError = error.message
  } catch (e) {
    databaseError = e instanceof Error ? e.message : 'unknown error'
  }

  // Step 2: remove demo attachments through the Storage API.
  let removed = 0
  let storageError: string | null = null
  try {
    // PostgREST caps an RPC result at max_rows (1000), so fetch and remove page by page until a
    // page comes back short. The iteration cap stops a loop if removal silently makes no progress.
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data: paths, error } = await admin.rpc('demo_attachment_paths')
      if (error) throw new Error(error.message)
      const list = (paths ?? []) as string[]
      for (let i = 0; i < list.length; i += CHUNK) {
        const chunk = list.slice(i, i + CHUNK)
        const { data, error: removeError } = await admin.storage.from(BUCKET).remove(chunk)
        if (removeError) throw new Error(removeError.message)
        removed += data?.length ?? 0
      }
      if (list.length < PAGE_SIZE) break
    }
  } catch (e) {
    storageError = e instanceof Error ? e.message : 'unknown error'
  }

  if (databaseError !== null) {
    if (storageError !== null) console.error('reset-demo failed', 'storage', storageError)
    return failed('database', databaseError)
  }
  if (storageError !== null) return failed('storage', storageError)
  return json(200, { removed_attachments: removed })
})
