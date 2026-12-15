// Tests that act on the shared demo world (ghost actions, the daily reset). They live in one file
// so Vitest runs them sequentially. They create data with unique suffixes and never assume
// seeded counts. Note: running this file resets the local demo world.
import { beforeAll, describe, expect, it } from 'vitest'
import { admin, createTeamWithBoard, createUser, demoClient, invokeCron, invokeDemoLogin } from './helpers'

const BUCKET = 'card-attachments'

function suffix(): string {
  return crypto.randomUUID().slice(0, 8)
}

function textFile(content: string): Blob {
  return new Blob([content], { type: 'text/plain' })
}

interface Tick {
  ghost: string
  action: string
  outcome: 'done' | 'denied' | 'skipped'
  card_id?: string
  log_id?: string
  from_column?: string
  to_column?: string
}

async function demoBoardIds(): Promise<string[]> {
  const teams = await admin.from('teams').select('id').eq('is_demo', true)
  expect(teams.error).toBeNull()
  const teamIds = teams.data!.map((t) => t.id)
  const boards = await admin.from('boards').select('id').in('team_id', teamIds)
  expect(boards.error).toBeNull()
  return boards.data!.map((b) => b.id)
}

async function demoCards(): Promise<Map<string, { column_id: string; title: string }>> {
  const cards = await admin.from('cards').select('id, column_id, title').in('board_id', await demoBoardIds())
  expect(cards.error).toBeNull()
  return new Map(cards.data!.map((c) => [c.id, { column_id: c.column_id, title: c.title }]))
}

async function countRows(table: 'cards' | 'activity_log' | 'card_comments'): Promise<number> {
  const res = await admin.from(table).select('id', { count: 'exact', head: true })
  expect(res.error).toBeNull()
  return res.count!
}

describe('ghost-tick', () => {
  let danId = ''
  let olenaId = ''

  beforeAll(async () => {
    const dan = await admin.from('profiles').select('id').eq('demo_key', 'dan').single()
    const olena = await admin.from('profiles').select('id').eq('demo_key', 'olena').single()
    expect(dan.error).toBeNull()
    expect(olena.error).toBeNull()
    danId = dan.data!.id
    olenaId = olena.data!.id
  })

  it('rejects strangers', async () => {
    const before = await Promise.all([countRows('cards'), countRows('activity_log'), countRows('card_comments')])

    expect(await invokeCron('ghost-tick', { ghost: 'dan', action: 'move' }, { secret: null })).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    })
    expect(await invokeCron('ghost-tick', { ghost: 'dan', action: 'create' }, { secret: 'wrong' })).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    })
    expect((await invokeCron('ghost-tick', undefined, { method: 'GET' })).status).toBe(405)
    expect(await invokeCron('ghost-tick', { ghost: 'dan', action: 'attempt_move' })).toEqual({
      status: 400,
      body: { error: 'bad_request' },
    })
    expect(await invokeCron('ghost-tick', { ghost: 'mallory' })).toEqual({
      status: 400,
      body: { error: 'bad_request' },
    })
    expect(await invokeCron('ghost-tick', { action: 'delete_everything' })).toEqual({
      status: 400,
      body: { error: 'bad_request' },
    })

    // No side effects: none of the rejected calls wrote anything.
    const after = await Promise.all([countRows('cards'), countRows('activity_log'), countRows('card_comments')])
    expect(after).toEqual(before)
  }, 60_000)

  it("olena's move is denied and logged", async () => {
    const before = await demoCards()
    const res = await invokeCron('ghost-tick', { ghost: 'olena', action: 'attempt_move' })
    expect(res.status).toBe(200)
    const tick = res.body as Tick
    expect(tick).toMatchObject({ ghost: 'olena', action: 'attempt_move', outcome: 'denied' })
    const card = before.get(tick.card_id!)
    expect(card).toBeDefined()

    const log = await admin
      .from('activity_log')
      .select('actor_id, action, succeeded, details')
      .eq('id', tick.log_id!)
      .single()
    expect(log.error).toBeNull()
    expect(log.data).toMatchObject({ actor_id: olenaId, action: 'card.move', succeeded: false })
    expect((log.data!.details as { title?: string }).title).toBe(card!.title)

    const now = await admin.from('cards').select('column_id').eq('id', tick.card_id!).single()
    expect(now.error).toBeNull()
    expect(now.data!.column_id).toBe(card!.column_id)
  }, 60_000)

  it("olena's edit is denied", async () => {
    const before = await demoCards()
    const res = await invokeCron('ghost-tick', { ghost: 'olena', action: 'attempt_edit' })
    expect(res.status).toBe(200)
    const tick = res.body as Tick
    expect(tick).toMatchObject({ ghost: 'olena', action: 'attempt_edit', outcome: 'denied' })
    const card = before.get(tick.card_id!)
    expect(card).toBeDefined()

    const log = await admin
      .from('activity_log')
      .select('actor_id, action, succeeded, details')
      .eq('id', tick.log_id!)
      .single()
    expect(log.error).toBeNull()
    expect(log.data).toMatchObject({ actor_id: olenaId, action: 'card.edit', succeeded: false })
    expect((log.data!.details as { title?: string }).title).toBe(card!.title)

    const now = await admin.from('cards').select('title').eq('id', tick.card_id!).single()
    expect(now.error).toBeNull()
    expect(now.data!.title).toBe(card!.title)
  }, 60_000)

  it('dan moves a card', async () => {
    const res = await invokeCron('ghost-tick', { ghost: 'dan', action: 'move' })
    expect(res.status).toBe(200)
    const tick = res.body as Tick
    expect(tick).toMatchObject({ ghost: 'dan', action: 'move', outcome: 'done' })
    expect(tick.to_column).toBeTruthy()
    expect(tick.to_column).not.toBe(tick.from_column)

    const card = await admin.from('cards').select('column_id').eq('id', tick.card_id!).single()
    expect(card.error).toBeNull()
    expect(card.data!.column_id).toBe(tick.to_column)

    const log = await admin
      .from('activity_log')
      .select('id')
      .eq('action', 'cards.move')
      .eq('actor_id', danId)
      .eq('details->>id', tick.card_id!)
      .eq('details->>to_column', tick.to_column!)
    expect(log.error).toBeNull()
    expect(log.data!.length).toBeGreaterThanOrEqual(1)
  }, 60_000)

  it('dan comments', async () => {
    const res = await invokeCron('ghost-tick', { ghost: 'dan', action: 'comment' })
    expect(res.status).toBe(200)
    const tick = res.body as Tick
    expect(tick).toMatchObject({ ghost: 'dan', action: 'comment', outcome: 'done' })

    const comments = await admin.from('card_comments').select('id').eq('card_id', tick.card_id!).eq('author_id', danId)
    expect(comments.error).toBeNull()
    expect(comments.data!.length).toBeGreaterThanOrEqual(1)
  }, 60_000)

  it('dan keeps his cards capped', async () => {
    const created: string[] = []
    for (let i = 0; i < 6; i++) {
      const res = await invokeCron('ghost-tick', { ghost: 'dan', action: 'create' })
      expect(res.status).toBe(200)
      expect(res.body).toMatchObject({ ghost: 'dan', action: 'create', outcome: 'done' })
      created.push((res.body as Tick).card_id!)
    }
    expect(new Set(created).size).toBe(6)
    // The newest card survives the cap; only the oldest ones are deleted.
    const newest = await admin.from('cards').select('id').eq('id', created[5]!)
    expect(newest.error).toBeNull()
    expect(newest.data).toHaveLength(1)
    const own = await admin
      .from('cards')
      .select('id', { count: 'exact', head: true })
      .eq('created_by', danId)
      .in('board_id', await demoBoardIds())
    expect(own.error).toBeNull()
    expect(own.count).toBe(5)
  }, 60_000)

  it('random tick works', async () => {
    const res = await invokeCron('ghost-tick')
    expect(res.status).toBe(200)
    expect(['done', 'denied', 'skipped']).toContain((res.body as Tick).outcome)
  }, 60_000)
})

describe('reset-demo', () => {
  it('rejects strangers', async () => {
    const acmeId = async () => {
      const res = await admin.from('teams').select('id').eq('name', 'Acme Demo Team').single()
      expect(res.error).toBeNull()
      return res.data!.id
    }
    const before = await acmeId()
    expect(await invokeCron('reset-demo', undefined, { secret: null })).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    })
    expect(await invokeCron('reset-demo', undefined, { secret: 'wrong' })).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    })
    expect((await invokeCron('reset-demo', undefined, { method: 'GET' })).status).toBe(405)
    // No reset ran: the demo team was not re-seeded with a new id.
    expect(await acmeId()).toBe(before)
  }, 60_000)

  it('wipes demo data and keeps regular data', async () => {
    const s = suffix()

    // Bob adds a card with an attachment to Acme's Product Launch board.
    const bob = await demoClient('bob')
    const acme = await bob.from('teams').select('id').eq('name', 'Acme Demo Team').single()
    expect(acme.error).toBeNull()
    const acmeId = acme.data!.id
    const board = await bob.from('boards').select('id').eq('team_id', acmeId).eq('name', 'Product Launch').single()
    expect(board.error).toBeNull()
    const column = await bob
      .from('columns')
      .select('id')
      .eq('board_id', board.data!.id)
      .order('position')
      .limit(1)
      .single()
    expect(column.error).toBeNull()
    const demoCard = await bob
      .from('cards')
      .insert({ board_id: board.data!.id, column_id: column.data!.id, title: `Reset ${s}`, position: 1000 })
      .select('id')
      .single()
    expect(demoCard.error).toBeNull()
    const demoCardId = demoCard.data!.id
    const demoUpload = await bob.storage
      .from(BUCKET)
      .upload(`${acmeId}/${demoCardId}/note-${s}.txt`, textFile('demo'), { contentType: 'text/plain' })
    expect(demoUpload.error).toBeNull()

    // A regular user's team, card and attachment must survive the reset.
    const reg = await createUser('Regular')
    const { teamId, boardId, columnId } = await createTeamWithBoard(reg)
    const keepCard = await reg.client
      .from('cards')
      .insert({ board_id: boardId, column_id: columnId, title: `Keep ${s}`, position: 1 })
      .select('id')
      .single()
    expect(keepCard.error).toBeNull()
    const keepCardId = keepCard.data!.id
    const keepUpload = await reg.client.storage
      .from(BUCKET)
      .upload(`${teamId}/${keepCardId}/keep-${s}.txt`, textFile('keep'), { contentType: 'text/plain' })
    expect(keepUpload.error).toBeNull()

    // A visitor vandalised Alice's profile.
    const hacked = await admin.from('profiles').update({ display_name: 'Hacked' }).eq('demo_key', 'alice')
    expect(hacked.error).toBeNull()

    const res = await invokeCron('reset-demo')
    expect(res.status).toBe(200)
    expect((res.body as { removed_attachments: number }).removed_attachments).toBeGreaterThanOrEqual(1)

    // Demo data is re-seeded: a new Acme, no visitor card, no visitor file.
    const newAcme = await admin.from('teams').select('id').eq('name', 'Acme Demo Team').single()
    expect(newAcme.error).toBeNull()
    expect(newAcme.data!.id).not.toBe(acmeId)
    const gone = await admin.from('cards').select('id').eq('title', `Reset ${s}`)
    expect(gone.error).toBeNull()
    expect(gone.data).toEqual([])
    const demoFiles = await admin.storage.from(BUCKET).list(`${acmeId}/${demoCardId}`)
    expect(demoFiles.error).toBeNull()
    expect(demoFiles.data).toEqual([])

    // Regular data is untouched.
    const kept = await admin.from('cards').select('id').eq('title', `Keep ${s}`)
    expect(kept.error).toBeNull()
    expect(kept.data).toEqual([{ id: keepCardId }])
    const keepFiles = await admin.storage.from(BUCKET).list(`${teamId}/${keepCardId}`)
    expect(keepFiles.error).toBeNull()
    expect(keepFiles.data?.map((o) => o.name)).toEqual([`keep-${s}.txt`])

    // Demo accounts are restored and still log in.
    const alice = await admin.from('profiles').select('display_name').eq('demo_key', 'alice').single()
    expect(alice.error).toBeNull()
    expect(alice.data!.display_name).toBe('Alice')
    expect((await invokeDemoLogin('alice')).status).toBe(200)
  }, 60_000)
})
