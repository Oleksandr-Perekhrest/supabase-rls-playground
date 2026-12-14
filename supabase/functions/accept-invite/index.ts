// accept-invite: joins the signed-in caller to a team using an invite token.
//
// This is the one place the app uses the service role (spec §8.3). It is used ONLY for the
// single validated call to public.accept_invite, which is executable by the service role only.
// The caller's identity comes from their JWT (auth.getUser with the anon-key client), never
// from the request body. Only `token` is read from the body; invite columns (team, role,
// expiry) are never trusted from the client.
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

// P0001 message prefixes raised by public.accept_invite → HTTP status.
const errorStatus: Record<string, number> = {
  invite_not_found: 404,
  invite_expired: 410,
  invite_used: 409,
  already_member: 409,
  demo_guard: 403,
}

function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`missing env ${name}`)
  return value
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  try {
    const authorization = req.headers.get('Authorization')
    if (!authorization) return json(401, { error: 'unauthorized' })

    let token: unknown
    try {
      token = ((await req.json()) as { token?: unknown })?.token
    } catch {
      return json(400, { error: 'bad_request' })
    }
    if (typeof token !== 'string' || token.length === 0 || token.length > 128) {
      return json(400, { error: 'bad_request' })
    }

    const url = env('SUPABASE_URL')
    const userClient = createClient(url, env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: userData, error: userError } = await userClient.auth.getUser()
    if (userError || !userData.user) return json(401, { error: 'unauthorized' })

    const serviceClient = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await serviceClient.rpc('accept_invite', {
      p_token: token,
      p_user_id: userData.user.id,
    })

    if (error) {
      if (error.code === 'P0001') {
        const prefix = error.message.split(':')[0] ?? ''
        const status = errorStatus[prefix]
        if (status) return json(status, { error: prefix })
      }
      console.error('accept_invite failed', error.code, error.message)
      return json(500, { error: 'internal' })
    }

    return json(200, { team_id: data })
  } catch (e) {
    console.error('accept-invite crashed', e)
    return json(500, { error: 'internal' })
  }
})
