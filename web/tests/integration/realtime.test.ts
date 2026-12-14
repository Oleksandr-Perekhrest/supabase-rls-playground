import type { RealtimeChannel } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTeamWithBoard, createUser, type TestUser } from './helpers'

type Event = { table: string; type: string; row: Record<string, unknown> }

// Mirrors the app: board-filtered cards/activity_log, plus card_comments INSERT with no filter (RLS only).
async function subscribe(user: TestUser, boardIds: string[], events: Event[]): Promise<RealtimeChannel> {
  const { data } = await user.client.auth.getSession()
  await user.client.realtime.setAuth(data.session?.access_token ?? '')
  const channel = user.client.channel(`board:${crypto.randomUUID()}`)
  const record = (table: string) => (p: { eventType: string; new: Record<string, unknown> }) =>
    events.push({ table, type: p.eventType, row: p.new })
  for (const boardId of boardIds) {
    const filter = `board_id=eq.${boardId}`
    for (const table of ['cards', 'activity_log']) {
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, record(table))
    }
  }
  channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'card_comments' }, record('card_comments'))
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('subscribe timeout')), 10_000)
    channel.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer)
        resolve()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer)
        reject(err ?? new Error(`subscribe failed: ${status}`))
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
    const a = await createTeamWithBoard(alice)
    const e = await createTeamWithBoard(eve)
    const added = await alice.client
      .from('team_members')
      .insert({ team_id: a.teamId, user_id: bob.id, role: 'member' })
      .select()
    expect(added.error).toBeNull()

    const bobEvents: Event[] = []
    const eveEvents: Event[] = []
    // Eve listens to alice's board (the filter alone would match) AND her own board.
    channels.push(
      await subscribe(bob, [a.boardId], bobEvents),
      await subscribe(eve, [a.boardId, e.boardId], eveEvents),
    )

    // Right after `supabase db reset` Realtime needs a moment before it streams the new publication.
    // Write throwaway cards until each subscriber sees one, so the real assertions are not racy.
    for (let i = 0; i < 6 && !bobEvents.some((ev) => ev.table === 'cards'); i++) {
      await alice.client.from('cards').insert({ board_id: a.boardId, column_id: a.columnId, title: 'warm-up', position: 0 })
      await waitFor(() => bobEvents.some((ev) => ev.table === 'cards'), 3000).catch(() => undefined)
    }
    expect(bobEvents.some((ev) => ev.table === 'cards')).toBe(true)

    // Prove eve's channel is live for both bindings by writing to HER board, so "nothing from alice" is not vacuous.
    let eveCardId = ''
    for (let i = 0; i < 6 && !eveEvents.some((ev) => ev.table === 'cards'); i++) {
      const own = await eve.client
        .from('cards')
        .insert({ board_id: e.boardId, column_id: e.columnId, title: 'eve warm-up', position: i })
        .select('id')
        .single()
      expect(own.error).toBeNull()
      eveCardId = own.data!.id
      await waitFor(() => eveEvents.some((ev) => ev.table === 'cards'), 3000).catch(() => undefined)
    }
    expect(eveEvents.some((ev) => ev.table === 'cards' && ev.row.board_id === e.boardId)).toBe(true)
    const ownComment = await eve.client.from('card_comments').insert({ card_id: eveCardId, body: 'eve comment' }).select('id')
    expect(ownComment.error).toBeNull()
    await waitFor(() => eveEvents.some((ev) => ev.table === 'card_comments' && ev.row.body === 'eve comment'))

    const card = await alice.client
      .from('cards')
      .insert({ board_id: a.boardId, column_id: a.columnId, title: 'Realtime card', position: 1 })
      .select('id')
      .single()
    expect(card.error).toBeNull()
    const comment = await alice.client
      .from('card_comments')
      .insert({ card_id: card.data!.id, body: 'Realtime comment' })
      .select('id')
    expect(comment.error).toBeNull()

    await waitFor(() => bobEvents.some((ev) => ev.table === 'cards' && ev.row.title === 'Realtime card'))
    await waitFor(() => bobEvents.some((ev) => ev.table === 'activity_log'))
    await waitFor(() => bobEvents.some((ev) => ev.table === 'card_comments' && ev.row.body === 'Realtime comment'))
    await new Promise((r) => setTimeout(r, 3000))

    const fromAlice = (ev: Event) =>
      ev.row.board_id === a.boardId || ev.row.card_id === card.data!.id || ev.row.body === 'Realtime comment'
    expect(eveEvents.filter(fromAlice)).toEqual([])
    // Everything eve did receive belongs to her own board or her own card.
    expect(eveEvents.every((ev) => ev.row.board_id === e.boardId || ev.row.card_id === eveCardId)).toBe(true)

    const del = await alice.client.from('cards').delete().eq('id', card.data!.id).select()
    expect(del.error).toBeNull()
    await waitFor(() => bobEvents.some((ev) => ev.table === 'activity_log' && ev.row.action === 'cards.delete'))
  }, 45_000)
})
