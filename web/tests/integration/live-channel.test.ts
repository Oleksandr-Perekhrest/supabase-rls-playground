import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { Database } from '../../src/lib/database.types'
import { admin, anonKey, createTeamWithBoard, createUser, url, type TestUser } from './helpers'

type Client = SupabaseClient<Database>
type Heard = { payload: Record<string, unknown> }

async function setAuth(user: TestUser): Promise<void> {
  const { data } = await user.client.auth.getSession()
  await user.client.realtime.setAuth(data.session?.access_token ?? '')
}

// Resolves to the subscribe status within 10 s. Listeners must be registered before this call.
function join(channel: RealtimeChannel): Promise<'SUBSCRIBED' | 'CHANNEL_ERROR'> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('join timeout')), 10_000)
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR') {
        clearTimeout(timer)
        resolve(status)
      }
    })
  })
}

// Every case builds its channel on a client with no channels left: realtime-js returns an existing
// channel for a repeated topic, which would make an isolation case vacuous.
function channel(client: Client, topic: string, opts: { private: boolean; presenceKey?: string }): RealtimeChannel {
  const config: { private: boolean; broadcast: { self: boolean }; presence?: { key: string } } = {
    private: opts.private,
    broadcast: { self: false },
  }
  if (opts.presenceKey) config.presence = { key: opts.presenceKey }
  return client.channel(topic, { config })
}

function listen(ch: RealtimeChannel, heard: Heard[]): RealtimeChannel {
  return ch.on('broadcast', { event: 'live' }, (msg) => heard.push({ payload: msg.payload as Record<string, unknown> }))
}

async function waitFor(check: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (check()) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('timed out waiting for realtime message')
}

const quiet = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('private board live channel', () => {
  let alice: TestUser
  let bob: TestUser
  let victor: TestUser
  let eve: TestUser
  let anon: Client
  let boardId: string
  let topic: string

  beforeAll(async () => {
    ;[alice, bob, victor, eve] = await Promise.all([
      createUser('Alice'),
      createUser('Bob'),
      createUser('Victor'),
      createUser('Eve'),
    ])
    const board = await createTeamWithBoard(alice)
    boardId = board.boardId
    topic = `board:${boardId}`
    const added = await admin.from('team_members').insert([
      { team_id: board.teamId, user_id: bob.id, role: 'member' },
      { team_id: board.teamId, user_id: victor.id, role: 'viewer' },
    ])
    expect(added.error).toBeNull()
    anon = createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    await Promise.all([alice, bob, victor, eve].map(setAuth))
  })

  afterEach(async () => {
    await Promise.all([...[alice, bob, victor, eve].map((u) => u.client), anon].map((c) => c.removeAllChannels()))
  })

  it('members and viewers join and hear each other; viewers may send', async () => {
    const heard: Heard[] = []
    const b = listen(channel(bob.client, topic, { private: true }), heard)
    const v = channel(victor.client, topic, { private: true })
    expect(await join(b)).toBe('SUBSCRIBED')
    expect(await join(v)).toBe('SUBSCRIBED')

    const sid = crypto.randomUUID()
    await v.send({ type: 'broadcast', event: 'live', payload: { sid } })
    await waitFor(() => heard.some((m) => m.payload.sid === sid))
  })

  it('outsiders and anon cannot join a private board channel', async () => {
    expect(await join(channel(eve.client, topic, { private: true }))).toBe('CHANNEL_ERROR')
    expect(await join(channel(anon, topic, { private: true }))).toBe('CHANNEL_ERROR')
  })

  it('anon can listen on a public board but cannot send', async () => {
    const published = await alice.client.from('boards').update({ is_public: true }).eq('id', boardId).select('id')
    expect(published.error).toBeNull()
    expect(published.data).toHaveLength(1)
    try {
      const anonHeard: Heard[] = []
      const bobHeard: Heard[] = []
      const a = listen(channel(anon, topic, { private: true }), anonHeard)
      const b = listen(channel(bob.client, topic, { private: true }), bobHeard)
      expect(await join(a)).toBe('SUBSCRIBED')
      expect(await join(b)).toBe('SUBSCRIBED')

      const fromBob = crypto.randomUUID()
      await b.send({ type: 'broadcast', event: 'live', payload: { sid: fromBob } })
      await waitFor(() => anonHeard.some((m) => m.payload.sid === fromBob))

      const fromAnon = crypto.randomUUID()
      await a.send({ type: 'broadcast', event: 'live', payload: { sid: fromAnon } })
      await quiet(3000)
      expect(bobHeard.filter((m) => m.payload.sid === fromAnon)).toEqual([])
    } finally {
      await alice.client.from('boards').update({ is_public: false }).eq('id', boardId)
    }
  })

  it('a signed-in outsider can listen on a public board but cannot send or track', async () => {
    const published = await alice.client.from('boards').update({ is_public: true }).eq('id', boardId).select('id')
    expect(published.error).toBeNull()
    expect(published.data).toHaveLength(1)
    try {
      const eveHeard: Heard[] = []
      const bobHeard: Heard[] = []
      const e = listen(channel(eve.client, topic, { private: true, presenceKey: 'eve-outsider' }), eveHeard).on(
        'presence',
        { event: 'sync' },
        () => undefined,
      )
      const b = listen(channel(bob.client, topic, { private: true, presenceKey: 'bob-member' }), bobHeard).on(
        'presence',
        { event: 'sync' },
        () => undefined,
      )
      expect(await join(e)).toBe('SUBSCRIBED')
      expect(await join(b)).toBe('SUBSCRIBED')

      // Positive control: bob's message reaches eve, so her failed send below is not vacuous.
      const fromBob = crypto.randomUUID()
      await b.send({ type: 'broadcast', event: 'live', payload: { sid: fromBob } })
      await waitFor(() => eveHeard.some((m) => m.payload.sid === fromBob))

      const fromEve = crypto.randomUUID()
      await e.send({ type: 'broadcast', event: 'live', payload: { sid: fromEve } })
      await e.track({ userId: eve.id, name: 'Alice', clientId: 'eve-outsider' }).catch(() => undefined)
      await b.track({ userId: bob.id, name: 'Bob', clientId: 'bob-member' })
      await waitFor(() => Object.keys(b.presenceState()).includes('bob-member'))
      await quiet(3000)
      expect(bobHeard.filter((m) => m.payload.sid === fromEve)).toEqual([])
      expect(Object.keys(b.presenceState())).not.toContain('eve-outsider')
    } finally {
      await alice.client.from('boards').update({ is_public: false }).eq('id', boardId)
    }
  })

  it('a public channel with the same topic hears nothing', async () => {
    const eveHeard: Heard[] = []
    const bobHeard: Heard[] = []
    const synced = () => undefined
    const e = listen(channel(eve.client, topic, { private: false, presenceKey: 'eve-client' }), eveHeard).on(
      'presence',
      { event: 'sync' },
      synced,
    )
    const b = listen(channel(bob.client, topic, { private: true, presenceKey: 'bob-client' }), bobHeard).on(
      'presence',
      { event: 'sync' },
      synced,
    )
    const v = channel(victor.client, topic, { private: true, presenceKey: 'victor-client' }).on(
      'presence',
      { event: 'sync' },
      synced,
    )
    expect(await join(e)).toBe('SUBSCRIBED')
    expect(await join(b)).toBe('SUBSCRIBED')
    expect(await join(v)).toBe('SUBSCRIBED')

    // Presence on the private channel; positive control: bob sees victor, so tracking works.
    await b.track({ userId: bob.id, name: 'Bob', clientId: 'bob-client' })
    await v.track({ userId: victor.id, name: 'Victor', clientId: 'victor-client' })
    await e.track({ userId: eve.id, name: 'Eve', clientId: 'eve-client' })
    await waitFor(() => Object.keys(b.presenceState()).includes('victor-client'))

    // Victor's message reaching bob proves the private side is live, so eve's silence is not vacuous.
    const sid = crypto.randomUUID()
    await v.send({ type: 'broadcast', event: 'live', payload: { sid } })
    await b.send({ type: 'broadcast', event: 'live', payload: { sid } })
    // Reverse direction: eve's public-channel send must not reach the private channel.
    const fromEve = crypto.randomUUID()
    await e.send({ type: 'broadcast', event: 'live', payload: { sid: fromEve } })
    await waitFor(() => bobHeard.some((m) => m.payload.sid === sid))
    await quiet(3000)
    expect(eveHeard).toEqual([])
    expect(bobHeard.filter((m) => m.payload.sid === fromEve)).toEqual([])
    // Presence isolation: eve's public channel holds only her own key, and bob never sees hers.
    expect(Object.keys(e.presenceState())).toEqual(['eve-client'])
    expect(Object.keys(b.presenceState()).sort()).toEqual(['bob-client', 'victor-client'])
  })

  it('presence lists both members', async () => {
    const synced = () => undefined
    const b = channel(bob.client, topic, { private: true, presenceKey: 'bob-client' }).on(
      'presence',
      { event: 'sync' },
      synced,
    )
    const v = channel(victor.client, topic, { private: true, presenceKey: 'victor-client' }).on(
      'presence',
      { event: 'sync' },
      synced,
    )
    expect(await join(b)).toBe('SUBSCRIBED')
    expect(await join(v)).toBe('SUBSCRIBED')
    await b.track({ userId: bob.id, name: 'Bob', clientId: 'bob-client' })
    await v.track({ userId: victor.id, name: 'Victor', clientId: 'victor-client' })
    await waitFor(() => Object.keys(b.presenceState()).length === 2)
    expect(Object.keys(b.presenceState()).sort()).toEqual(['bob-client', 'victor-client'])
  })
})
