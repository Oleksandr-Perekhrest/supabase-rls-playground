import type { RealtimeChannel } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTeamWithBoard, createUser, type TestUser } from './helpers'

type Event = { table: string; type: string; row: Record<string, unknown> }

async function subscribe(user: TestUser, boardId: string, events: Event[]): Promise<RealtimeChannel> {
  const { data } = await user.client.auth.getSession()
  await user.client.realtime.setAuth(data.session?.access_token ?? '')
  const channel = user.client.channel(`board:${boardId}:${crypto.randomUUID()}`)
  const filter = `board_id=eq.${boardId}`
  for (const table of ['cards', 'activity_log']) {
    channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, (p) =>
      events.push({ table, type: p.eventType, row: p.new }),
    )
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('subscribe timeout')), 10_000)
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer)
        resolve()
      }
    })
  })
  return channel
}

async function waitFor(check: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (check()) return
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('timed out waiting for realtime event')
}

describe('realtime board events', () => {
  let alice: TestUser
  let bob: TestUser
  let eve: TestUser
  const channels: RealtimeChannel[] = []

  beforeAll(async () => {
    alice = await createUser('Alice')
    bob = await createUser('Bob')
    eve = await createUser('Eve')
  })

  afterAll(async () => {
    await Promise.all([alice, bob, eve].map((u) => u?.client.removeAllChannels()))
    void channels
  })

  it('delivers to members, not to outsiders, and reports deletes through the activity log', async () => {
    const { teamId, boardId, columnId } = await createTeamWithBoard(alice)
    const added = await alice.client.from('team_members').insert({ team_id: teamId, user_id: bob.id, role: 'member' }).select()
    expect(added.error).toBeNull()

    const bobEvents: Event[] = []
    const eveEvents: Event[] = []
    channels.push(await subscribe(bob, boardId, bobEvents), await subscribe(eve, boardId, eveEvents))

    // Right after `supabase db reset` Realtime needs a moment before it streams the new
    // publication; write throwaway cards until bob sees one, so the real assertions are not racy.
    for (let i = 0; i < 6 && !bobEvents.some((e) => e.table === 'cards'); i++) {
      await alice.client.from('cards').insert({ board_id: boardId, column_id: columnId, title: 'warm-up', position: 0 })
      await waitFor(() => bobEvents.some((e) => e.table === 'cards'), 3000).catch(() => undefined)
    }

    const card = await alice.client
      .from('cards')
      .insert({ board_id: boardId, column_id: columnId, title: 'Realtime card', position: 1 })
      .select('id')
      .single()
    expect(card.error).toBeNull()

    await waitFor(() => bobEvents.some((e) => e.table === 'cards' && e.row.title === 'Realtime card'))
    await waitFor(() => bobEvents.some((e) => e.table === 'activity_log'))
    await new Promise((r) => setTimeout(r, 5000))
    expect(eveEvents).toHaveLength(0)

    const del = await alice.client.from('cards').delete().eq('id', card.data!.id).select()
    expect(del.error).toBeNull()
    await waitFor(() => bobEvents.some((e) => e.table === 'activity_log' && e.row.action === 'cards.delete'))
  }, 30_000)
})
