import { createClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import { admin, anonKey, createUser, invokeDemoLogin, url } from './helpers'

interface Tokens {
  access_token: string
  refresh_token: string
}

function newClient() {
  return createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
}

describe('demo-login', () => {
  beforeAll(async () => {
    // Warm up the edge runtime (first invocation can be slow).
    const res = await invokeDemoLogin('nobody')
    expect(res.status).toBe(400)
  }, 60_000)

  it.each(['alice', 'bob', 'victor', 'eve'])('logs in as %s', async (key) => {
    const res = await invokeDemoLogin(key)
    expect(res.status).toBe(200)
    const client = newClient()
    const { error } = await client.auth.setSession(res.body as Tokens)
    expect(error).toBeNull()
    const { data } = await client.auth.getUser()
    expect(data.user?.email).toBe(`${key}@demo.local`)
    expect(data.user?.app_metadata.kind).toBe('demo')
  })

  it.each(['dan', 'olena', 'mallory', '', 42, 'alice@demo.local', 'constructor', '__proto__'])(
    'rejects ghosts and unknown users: %j',
    async (user) => {
      expect(await invokeDemoLogin(user)).toEqual({ status: 400, body: { error: 'bad_request' } })
    },
  )

  it('rejects non-POST', async () => {
    const res = await invokeDemoLogin('alice', 'GET')
    expect(res.status).toBe(405)
  })

  it('demo credentials cannot be changed by the demo user', async () => {
    const login = await invokeDemoLogin('alice')
    expect(login.status).toBe(200)
    const client = newClient()
    const { data: sess, error: sessError } = await client.auth.setSession(login.body as Tokens)
    expect(sessError).toBeNull()
    const aliceId = sess.user!.id

    const pw = await client.auth.updateUser({ password: 'hijacked-123' })
    // The trigger's P0001 surfaces from GoTrue as a 500 (logs: `demo_guard: demo account
    // credentials are locked`). Regular users get no error for the same calls (control below).
    expect(pw.error?.status).toBe(500)
    expect(pw.error?.message).toMatch(/password storage/i)
    const em = await client.auth.updateUser({ email: 'mallory@test.local' })
    expect(em.error?.status).toBe(500)
    expect(em.error?.message).toMatch(/email change/i)

    const { data: stored, error } = await admin.auth.admin.getUserById(aliceId)
    expect(error).toBeNull()
    expect(stored.user?.email).toBe('alice@demo.local')
    expect(stored.user?.new_email || null).toBeNull()

    // The next visitor can still log in as Alice with the real password.
    expect((await invokeDemoLogin('alice')).status).toBe(200)
  })

  it('regular users can still change their password', async () => {
    const reg = await createUser('Reg')
    const { error } = await reg.client.auth.updateUser({ password: 'new-password-1' })
    expect(error).toBeNull()
    // Control: the same email-change call that errors for Alice succeeds for a regular user.
    const email = await reg.client.auth.updateUser({ email: `changed-${crypto.randomUUID()}@test.local` })
    expect(email.error).toBeNull()
  })
})
