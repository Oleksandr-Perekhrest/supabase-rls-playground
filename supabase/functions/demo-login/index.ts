// demo-login: signs a visitor in as one of the four shared demo users and returns the session tokens.
//
// Uses ONLY the anon key: it signs in with the demo password (DEMO_PASSWORD, from the function's
// env, never from the client or the repo) and needs no service role. Ghost users (dan, olena) are
// never offered here. The allow-list is a Set so that keys like `constructor` or `__proto__` can
// never match.
import '@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from '@supabase/supabase-js'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const DEMO_KEYS = new Set(['alice', 'bob', 'victor', 'eve'])

function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`missing env ${name}`)
  return value
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  let user: unknown
  try {
    user = ((await req.json()) as { user?: unknown })?.user
  } catch {
    return json(400, { error: 'bad_request' })
  }
  if (typeof user !== 'string' || !DEMO_KEYS.has(user)) return json(400, { error: 'bad_request' })

  try {
    const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await client.auth.signInWithPassword({
      email: `${user}@demo.local`,
      password: env('DEMO_PASSWORD'),
    })
    if (error || !data.session) {
      console.error('demo-login sign-in failed', user, error?.message)
      return json(502, { error: 'demo_login_failed' })
    }
    return json(200, {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    })
  } catch (e) {
    console.error('demo-login failed', e instanceof Error ? e.message : 'unknown error')
    return json(502, { error: 'demo_login_failed' })
  }
})
