// Test-only helpers. The service role key is read from process.env (web/.env.test.local) and
// used only to create confirmed users and to tamper with fixtures; never in web/src.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/lib/database.types'

function env(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}. Run ./scripts/local-env.sh after supabase start.`)
  return value
}

export const url = env('VITE_SUPABASE_URL')
export const anonKey = env('VITE_SUPABASE_ANON_KEY')

export const admin = createClient<Database>(url, env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
})

export interface TestUser {
  id: string
  email: string
  client: SupabaseClient<Database>
}

const PASSWORD = 'e2e-password-1'

export async function createUser(displayName: string): Promise<TestUser> {
  const email = `e2e-${crypto.randomUUID()}@test.local`
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const signIn = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (signIn.error) throw signIn.error
  return { id: data.user.id, email, client }
}

export async function createTeamWithBoard(
  owner: TestUser,
): Promise<{ teamId: string; boardId: string; columnId: string }> {
  const team = await owner.client.rpc('create_team', { p_name: `Team ${crypto.randomUUID().slice(0, 8)}` })
  if (team.error) throw team.error
  const teamId = team.data
  const board = await owner.client.from('boards').insert({ team_id: teamId, name: 'Board' }).select('id').single()
  if (board.error) throw board.error
  const column = await owner.client
    .from('columns')
    .insert({ board_id: board.data.id, name: 'To do', position: 1 })
    .select('id')
    .single()
  if (column.error) throw column.error
  return { teamId, boardId: board.data.id, columnId: column.data.id }
}

export async function createInvite(owner: TestUser, teamId: string, role: 'member' | 'viewer'): Promise<string> {
  const { data, error } = await owner.client.from('team_invites').insert({ team_id: teamId, role }).select('token').single()
  if (error) throw error
  return data.token
}

export async function invokeAccept(user: TestUser | null, token: unknown): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { 'content-type': 'application/json', apikey: anonKey }
  if (user) {
    const { data } = await user.client.auth.getSession()
    headers.authorization = `Bearer ${data.session?.access_token ?? ''}`
  }
  const res = await fetch(`${url}/functions/v1/accept-invite`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ token }),
  })
  const text = await res.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    // keep the raw text
  }
  return { status: res.status, body }
}

export async function invokeDemoLogin(
  user: unknown,
  method = 'POST',
): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${url}/functions/v1/demo-login`, {
    method,
    headers: { 'content-type': 'application/json', apikey: anonKey },
    body: method === 'POST' ? JSON.stringify({ user }) : undefined,
  })
  const text = await res.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    // keep the raw text
  }
  return { status: res.status, body }
}

// Calls a cron-only Edge Function the way private.invoke_edge_function does. `secret` overrides
// the x-cron-secret header (null sends none); by default it is CRON_SECRET from .env.test.local.
export async function invokeCron(
  fn: 'ghost-tick' | 'reset-demo',
  body?: unknown,
  opts: { secret?: string | null; method?: string } = {},
): Promise<{ status: number; body: unknown }> {
  const method = opts.method ?? 'POST'
  const headers: Record<string, string> = { 'content-type': 'application/json', apikey: anonKey }
  const secret = opts.secret === undefined ? env('CRON_SECRET') : opts.secret
  if (secret !== null) headers['x-cron-secret'] = secret
  const res = await fetch(`${url}/functions/v1/${fn}`, {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  })
  const text = await res.text()
  let parsed: unknown = text
  try {
    parsed = JSON.parse(text)
  } catch {
    // keep the raw text
  }
  return { status: res.status, body: parsed }
}

// A client signed in as one of the four demo users through the demo-login function.
export async function demoClient(user: 'alice' | 'bob' | 'victor' | 'eve'): Promise<SupabaseClient<Database>> {
  const login = await invokeDemoLogin(user)
  if (login.status !== 200) throw new Error(`demo-login ${user} failed: ${login.status} ${JSON.stringify(login.body)}`)
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.setSession(login.body as { access_token: string; refresh_token: string })
  if (error) throw error
  return client
}
