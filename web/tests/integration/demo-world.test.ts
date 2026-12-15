// Tests that act on the shared demo world (ghost actions, the daily reset). They live in one file
// so Vitest runs them sequentially. They create data with unique suffixes and never assume
// seeded counts. Note: running this file resets the local demo world.
import { describe, expect, it } from 'vitest'
import { admin, createTeamWithBoard, createUser, demoClient, invokeCron, invokeDemoLogin } from './helpers'

const BUCKET = 'card-attachments'

function suffix(): string {
  return crypto.randomUUID().slice(0, 8)
}

function textFile(content: string): Blob {
  return new Blob([content], { type: 'text/plain' })
}

describe('reset-demo', () => {
  it('rejects strangers', async () => {
    expect(await invokeCron('reset-demo', undefined, { secret: null })).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    })
    expect(await invokeCron('reset-demo', undefined, { secret: 'wrong' })).toEqual({
      status: 401,
      body: { error: 'unauthorized' },
    })
    expect((await invokeCron('reset-demo', undefined, { method: 'GET' })).status).toBe(405)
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
