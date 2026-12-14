import { beforeAll, describe, expect, it } from 'vitest'
import { admin, createInvite, createTeamWithBoard, createUser, invokeAccept, url, type TestUser } from './helpers'

let alice: TestUser
let bob: TestUser
let carol: TestUser
let dave: TestUser
let frank: TestUser
let oscar: TestUser
let teamId: string

beforeAll(async () => {
  ;[alice, bob, carol, dave, frank, oscar] = await Promise.all([
    createUser('Alice'),
    createUser('Bob'),
    createUser('Carol'),
    createUser('Dave'),
    createUser('Frank'),
    createUser('Oscar'),
  ])
  ;({ teamId } = await createTeamWithBoard(alice))
  // Warm up the edge runtime (first call downloads npm deps) so no test pays the cold start.
  expect((await invokeAccept(oscar, 'warm-up')).status).toBe(404)
})

describe('accept-invite', () => {
  it('joins the team with the invite role', async () => {
    const token = await createInvite(alice, teamId, 'viewer')
    expect(await invokeAccept(bob, token)).toEqual({ status: 200, body: { team_id: teamId } })
    const { data } = await bob.client.from('team_members').select('role').eq('team_id', teamId).eq('user_id', bob.id)
    expect(data).toEqual([{ role: 'viewer' }])
  })

  it('rejects a used invite', async () => {
    const token = await createInvite(alice, teamId, 'member')
    expect((await invokeAccept(carol, token)).status).toBe(200)
    expect(await invokeAccept(oscar, token)).toEqual({ status: 409, body: { error: 'invite_used' } })
  })

  it('rejects an expired invite', async () => {
    const token = await createInvite(alice, teamId, 'member')
    const upd = await admin
      .from('team_invites')
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq('token', token)
      .select('id')
    expect(upd.error).toBeNull()
    expect(await invokeAccept(oscar, token)).toEqual({ status: 410, body: { error: 'invite_expired' } })
  })

  it('rejects an unknown token', async () => {
    expect(await invokeAccept(oscar, 'no-such-token')).toEqual({ status: 404, body: { error: 'invite_not_found' } })
  })

  it('reports already_member without consuming the invite', async () => {
    const token = await createInvite(alice, teamId, 'member')
    expect(await invokeAccept(alice, token)).toEqual({ status: 409, body: { error: 'already_member' } })
    const { data } = await admin.from('team_invites').select('used_at').eq('token', token).single()
    expect(data?.used_at).toBeNull()
  })

  it('requires a signed-in user', async () => {
    expect((await invokeAccept(null, 'x')).status).toBe(401)
  })

  it('validates the body', async () => {
    expect(await invokeAccept(oscar, 42)).toEqual({ status: 400, body: { error: 'bad_request' } })
    expect((await invokeAccept(oscar, 'x'.repeat(129))).status).toBe(400)
  })

  it('answers the browser CORS preflight (local gateway)', async () => {
    // The browser calls the function cross-origin (127.0.0.1:3000 → :54321). Locally, Kong answers OPTIONS
    // itself (200 + Access-Control-Allow-Origin: *) without forwarding it, so this checks the local gateway only;
    // the handler's own OPTIONS → 204 branch runs only on the hosted platform (checked after deploy, Plan 5).
    const res = await fetch(`${url}/functions/v1/accept-invite`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://127.0.0.1:3000',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization, content-type, apikey, x-client-info',
      },
    })
    expect([200, 204]).toContain(res.status)
    expect(res.headers.get('access-control-allow-origin')).toBeTruthy()
  })

  it('lets exactly one of two parallel accepts win', async () => {
    const token = await createInvite(alice, teamId, 'member')
    const results = await Promise.all([invokeAccept(dave, token), invokeAccept(oscar, token)])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
  })

  it('maps a parallel double-join by one user to already_member', async () => {
    const t1 = await createInvite(alice, teamId, 'member')
    const t2 = await createInvite(alice, teamId, 'viewer')
    const results = await Promise.all([invokeAccept(frank, t1), invokeAccept(frank, t2)])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]) // never 500
  })
})
