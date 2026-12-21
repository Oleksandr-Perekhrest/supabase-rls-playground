// ghost-tick: one action by a ghost user on the shared demo world, called by pg_cron (via
// private.invoke_edge_function) with the shared secret in `x-cron-secret`.
//
// Announce -> wait -> act. The ghost picks its target, announces the action on the board's private
// Realtime channel (topic `board:<id>`, event `live`), waits a random delay while sending a
// heartbeat every 3 s, performs the action, and ends the signal (`end`, or `denied` for Olena's
// RLS-rejected attempts). Signals go out through Realtime's HTTP broadcast endpoint with the ghost's
// own JWT, so the `realtime.messages` policies apply to the ghost like to anyone else. They are
// cosmetic: a failed broadcast is logged and ignored.
//
// Uses ONLY the anon key (spec §4): it signs in as the ghost with DEMO_PASSWORD and acts through
// the normal API, so RLS applies exactly as it does to a visitor. Dan (member) moves, creates,
// comments and renames cards. Olena (viewer) attempts a move or an edit: RLS returns zero rows and
// the denial is recorded with log_denied_attempt. If RLS ever lets her write through, the function
// fails loudly with `500 rls_violation`. The session is always closed in `finally`, so ticks don't
// pile up refresh tokens. The password is never logged.
//
// Test-only body fields: `delay_ms` (integer 0..10000, replaces the random delay) and `board_id`
// (uuid of a demo board the ghost can see; the target is chosen only from that board).
import '@supabase/functions-js/edge-runtime.d.ts'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { isCronRequest } from '../_shared/cron.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

type Ghost = 'dan' | 'olena'
type GhostAction = 'move' | 'create' | 'comment' | 'edit_title' | 'attempt_move' | 'attempt_edit'

// Sets, so that keys like `constructor` or `__proto__` can never match.
const GHOSTS = new Set<string>(['dan', 'olena'])
const ACTIONS: Record<Ghost, Set<string>> = {
  dan: new Set(['move', 'create', 'comment', 'edit_title']),
  olena: new Set(['attempt_move', 'attempt_edit']),
}

const GHOST_WEIGHTS: [Ghost, number][] = [
  ['dan', 75],
  ['olena', 25],
]
const ACTION_WEIGHTS: Record<Ghost, [GhostAction, number][]> = {
  dan: [
    ['move', 40],
    ['comment', 25],
    ['create', 20],
    ['edit_title', 15],
  ],
  olena: [
    ['attempt_move', 60],
    ['attempt_edit', 40],
  ],
}

const GHOST_CARD_CAP = 5

const TITLES = [
  'Update onboarding checklist',
  'Fix typo on the landing page',
  'Review analytics dashboard',
  'Draft release notes',
  'Collect feedback from beta users',
  'Prepare sprint demo',
  'Clean up stale feature flags',
  'Write FAQ for support',
  'Check mobile layout on small screens',
  'Plan next team retro',
]

const COMMENTS = [
  'Looks good to me.',
  'I can pick this up tomorrow.',
  'Any blockers here?',
  'Added a few notes in the doc.',
  'Moving this forward.',
  'Can we split this into smaller tasks?',
  'Nice progress!',
  'Let us discuss this at the stand-up.',
  'Waiting on design for this one.',
]

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

function weighted<T>(entries: [T, number][]): T {
  const total = entries.reduce((sum, [, w]) => sum + w, 0)
  let r = Math.random() * total
  for (const [value, w] of entries) {
    r -= w
    if (r < 0) return value
  }
  return entries[entries.length - 1][0]
}

function ownerOf(action: string): Ghost | null {
  if (ACTIONS.dan.has(action)) return 'dan'
  if (ACTIONS.olena.has(action)) return 'olena'
  return null
}

interface Choice {
  ghost: Ghost
  action: GhostAction
  delayMs?: number
  boardId?: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_DELAY_MS = 10_000

// Parses the optional test body. Empty or non-JSON → random. Returns null for a bad request.
function choose(text: string): Choice | null {
  let body: unknown = {}
  if (text.trim() !== '') {
    try {
      body = JSON.parse(text)
    } catch {
      body = {}
    }
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) body = {}
  const { ghost, action, delay_ms, board_id } = body as {
    ghost?: unknown
    action?: unknown
    delay_ms?: unknown
    board_id?: unknown
  }

  if (ghost !== undefined && (typeof ghost !== 'string' || !GHOSTS.has(ghost))) return null
  if (action !== undefined && (typeof action !== 'string' || ownerOf(action) === null)) return null
  if (delay_ms !== undefined && (!Number.isInteger(delay_ms) || (delay_ms as number) < 0 || (delay_ms as number) > MAX_DELAY_MS)) {
    return null
  }
  if (board_id !== undefined && (typeof board_id !== 'string' || !UUID.test(board_id))) return null
  const extra = { delayMs: delay_ms as number | undefined, boardId: (board_id as string | undefined)?.toLowerCase() }

  if (ghost !== undefined && action !== undefined) {
    if (!ACTIONS[ghost as Ghost].has(action as string)) return null
    return { ghost: ghost as Ghost, action: action as GhostAction, ...extra }
  }
  if (action !== undefined) return { ghost: ownerOf(action as string)!, action: action as GhostAction, ...extra }
  const g = (ghost as Ghost | undefined) ?? weighted(GHOST_WEIGHTS)
  return { ghost: g, action: weighted(ACTION_WEIGHTS[g]), ...extra }
}

class QueryError extends Error {}
// The chosen card or column disappeared between loadWorld and the write (a visitor deleted it).
// Normal shared-demo traffic: the tick reports `skipped` instead of failing.
class TargetGone extends Error {}

const FOREIGN_KEY_VIOLATION = '23503'

function must<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    if (res.error.code === FOREIGN_KEY_VIOLATION) throw new TargetGone(res.error.message)
    throw new QueryError(res.error.message)
  }
  return res.data as T
}

async function cardExists(db: SupabaseClient, id: string): Promise<boolean> {
  const rows = must(await db.from('cards').select('id').eq('id', id)) as { id: string }[]
  return rows.length > 0
}

// A write by a member that matched no row: the card is gone (skip) or something is wrong (fail).
async function expectOneRow(db: SupabaseClient, rows: { id: string }[], cardId: string, what: string): Promise<void> {
  if (rows.length === 1) return
  if (!(await cardExists(db, cardId))) throw new TargetGone(`${what}: card ${cardId} is gone`)
  throw new QueryError(`${what} updated no row`)
}

interface Card {
  id: string
  board_id: string
  column_id: string
  title: string
  created_by: string
}
interface Column {
  id: string
  board_id: string
}
interface World {
  boardIds: string[]
  columns: Column[]
  cards: Card[]
}

// The demo boards, columns and cards as the ghost sees them (RLS applies).
async function loadWorld(db: SupabaseClient): Promise<World> {
  const teams = must(await db.from('teams').select('id').eq('is_demo', true)) as { id: string }[]
  if (teams.length === 0) return { boardIds: [], columns: [], cards: [] }
  const boards = must(
    await db.from('boards').select('id').in('team_id', teams.map((t) => t.id)),
  ) as { id: string }[]
  const boardIds = boards.map((b) => b.id)
  if (boardIds.length === 0) return { boardIds, columns: [], cards: [] }
  const columns = must(await db.from('columns').select('id, board_id').in('board_id', boardIds)) as Column[]
  const cards = must(
    await db.from('cards').select('id, board_id, column_id, title, created_by').in('board_id', boardIds),
  ) as Card[]
  return { boardIds, columns, cards }
}

async function nextPosition(db: SupabaseClient, columnId: string): Promise<number> {
  const rows = must(
    await db.from('cards').select('position').eq('column_id', columnId).order('position', { ascending: false }).limit(1),
  ) as { position: number }[]
  return rows.length === 0 ? 1 : rows[0].position + 1
}

// A random card on a board with 2+ columns and a random other column of that board.
function moveTarget(world: World): { card: Card; to: string } | null {
  const byBoard = new Map<string, string[]>()
  for (const c of world.columns) byBoard.set(c.board_id, [...(byBoard.get(c.board_id) ?? []), c.id])
  const movable = world.cards.filter((c) => (byBoard.get(c.board_id)?.length ?? 0) >= 2)
  if (movable.length === 0) return null
  const card = pick(movable)
  const to = pick(byBoard.get(card.board_id)!.filter((id) => id !== card.column_id))
  return { card, to }
}

function otherTitle(current: string): string {
  return pick(TITLES.filter((t) => t !== current))
}

type Result = Record<string, unknown>

// Mirrors LiveMessage in web/src/live/protocol.ts (Deno cannot import web/src).
type LiveKind = 'card.add' | 'card.edit' | 'card.comment' | 'card.move'
type LivePhase = 'start' | 'beat' | 'end' | 'denied'
interface LiveMessage {
  v: 1
  sid: string
  phase: LivePhase
  kind: LiveKind
  target: { cardId?: string; columnId?: string; title?: string }
  actor: { userId: string; name: string; clientId: string; tabId: string; ghost: boolean }
}

const HEARTBEAT_MS = 3000
const SEND_TIMEOUT_MS = 1500
const DELAYS_MS: Record<GhostAction, [number, number]> = {
  move: [6000, 10000],
  attempt_move: [6000, 10000],
  edit_title: [8000, 14000],
  attempt_edit: [8000, 14000],
  create: [8000, 14000],
  comment: [12000, 20000],
}

function randomDelay(action: GhostAction): number {
  const [min, max] = DELAYS_MS[action]
  return min + Math.floor(Math.random() * (max - min + 1))
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// A chosen target plus the write that acts on it. Picking happens before announcing; `run` after.
interface Plan {
  kind: LiveKind
  target: LiveMessage['target']
  run: () => Promise<Result>
}

// Sends signals as the ghost. Best effort: the broadcast endpoint answers 202 even when RLS refuses
// the message, so only a receiver can tell whether it was delivered.
class Signal {
  private readonly sid = crypto.randomUUID()
  constructor(
    private readonly url: string,
    private readonly anonKey: string,
    private readonly token: string,
    private readonly boardId: string,
    private readonly plan: Plan,
    private readonly actor: LiveMessage['actor'],
  ) {}

  async send(phase: LivePhase): Promise<void> {
    const payload: LiveMessage = {
      v: 1,
      sid: this.sid,
      phase,
      kind: this.plan.kind,
      target: this.plan.target,
      actor: this.actor,
    }
    try {
      const res = await fetch(`${this.url}/realtime/v1/api/broadcast`, {
        method: 'POST',
        // Signals are cosmetic: a stalled Realtime must not hold the tick (pg_net gives it 30 s).
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        headers: { apikey: this.anonKey, Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ topic: `board:${this.boardId}`, event: 'live', payload, private: true }],
        }),
      })
      if (!res.ok) console.warn('ghost-tick broadcast failed', phase, res.status)
      await res.body?.cancel()
    } catch (e) {
      console.warn('ghost-tick broadcast failed', phase, e instanceof Error ? e.message : 'unknown error')
    }
  }

  // Waits `ms` by the clock, sending a heartbeat every HEARTBEAT_MS while time is left. The time a
  // heartbeat send takes counts against the wait, so a slow Realtime never lengthens the delay.
  async wait(ms: number): Promise<void> {
    const deadline = Date.now() + ms
    let nextBeat = Date.now() + HEARTBEAT_MS
    while (Date.now() < deadline) {
      await sleep(Math.min(nextBeat, deadline) - Date.now())
      if (Date.now() >= deadline) break
      await this.send('beat')
      nextBeat += HEARTBEAT_MS
    }
  }
}

async function planCreate(db: SupabaseClient, world: World, userId: string): Promise<Plan | null> {
  if (world.columns.length === 0) return null
  const column = pick(world.columns)
  return {
    kind: 'card.add',
    target: { columnId: column.id },
    run: async () => {
      const position = await nextPosition(db, column.id)
      const inserted = must(
        await db
          .from('cards')
          .insert({ board_id: column.board_id, column_id: column.id, title: pick(TITLES), position })
          .select('id'),
      ) as { id: string }[]
      if (inserted.length !== 1) throw new QueryError('insert returned no row')

      // Keep the ghost's footprint small: delete his oldest cards beyond the cap.
      const own = must(
        await db
          .from('cards')
          .select('id')
          .eq('created_by', userId)
          .in('board_id', world.boardIds)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true }),
      ) as { id: string }[]
      if (own.length > GHOST_CARD_CAP) {
        const extra = own.slice(0, own.length - GHOST_CARD_CAP).map((c) => c.id)
        const deleted = must(await db.from('cards').delete().in('id', extra).select('id')) as { id: string }[]
        // A visitor may delete one of these cards at the same moment, so fewer rows is fine.
        if (deleted.length > extra.length) throw new QueryError('cap delete removed more rows than expected')
      }
      return { ghost: 'dan', action: 'create', outcome: 'done', card_id: inserted[0].id }
    },
  }
}

async function planFor(db: SupabaseClient, world: World, ghost: Ghost, action: GhostAction, userId: string): Promise<Plan | null> {
  switch (action) {
    case 'move': {
      const target = moveTarget(world)
      if (!target) return null
      return {
        kind: 'card.move',
        target: { cardId: target.card.id, title: target.card.title },
        run: async () => {
          const position = await nextPosition(db, target.to)
          const rows = must(
            await db.from('cards').update({ column_id: target.to, position }).eq('id', target.card.id).select('id'),
          ) as { id: string }[]
          await expectOneRow(db, rows, target.card.id, 'move')
          return {
            ghost,
            action,
            outcome: 'done',
            card_id: target.card.id,
            from_column: target.card.column_id,
            to_column: target.to,
          }
        },
      }
    }
    case 'create':
      return planCreate(db, world, userId)
    case 'comment': {
      if (world.cards.length === 0) return null
      const card = pick(world.cards)
      return {
        kind: 'card.comment',
        target: { cardId: card.id, title: card.title },
        run: async () => {
          const rows = must(
            await db.from('card_comments').insert({ card_id: card.id, body: pick(COMMENTS) }).select('id'),
          ) as { id: string }[]
          if (rows.length !== 1) throw new QueryError('comment insert returned no row')
          return { ghost, action, outcome: 'done', card_id: card.id }
        },
      }
    }
    case 'edit_title': {
      const candidates = world.cards.filter((c) => c.created_by === userId)
      if (candidates.length === 0) return planCreate(db, world, userId)
      const card = pick(candidates)
      return {
        kind: 'card.edit',
        target: { cardId: card.id, title: card.title },
        run: async () => {
          const rows = must(
            await db.from('cards').update({ title: otherTitle(card.title) }).eq('id', card.id).select('id'),
          ) as { id: string }[]
          await expectOneRow(db, rows, card.id, 'edit')
          return { ghost, action, outcome: 'done', card_id: card.id }
        },
      }
    }
    case 'attempt_move':
    case 'attempt_edit': {
      let card: Card
      let attempt: () => Promise<{ id: string }[]>
      if (action === 'attempt_move') {
        const target = moveTarget(world)
        if (!target) return null
        card = target.card
        attempt = async () => {
          const position = await nextPosition(db, target.to)
          return must(
            await db.from('cards').update({ column_id: target.to, position }).eq('id', target.card.id).select('id'),
          ) as { id: string }[]
        }
      } else {
        if (world.cards.length === 0) return null
        const picked = pick(world.cards)
        card = picked
        attempt = async () =>
          must(
            await db.from('cards').update({ title: otherTitle(picked.title) }).eq('id', picked.id).select('id'),
          ) as { id: string }[]
      }
      return {
        kind: action === 'attempt_move' ? 'card.move' : 'card.edit',
        target: { cardId: card.id, title: card.title },
        run: async () => {
          const rows = await attempt()
          if (rows.length > 0) {
            console.error('ghost-tick rls_violation', ghost, action, card.id)
            return { error: 'rls_violation' }
          }
          // Zero rows also means "the card is gone". Only a card that still exists was denied by RLS.
          if (!(await cardExists(db, card.id))) return { ghost, action, outcome: 'skipped' }
          const logId = must(
            await db.rpc('log_denied_attempt', {
              p_board_id: card.board_id,
              p_action: action === 'attempt_move' ? 'card.move' : 'card.edit',
              p_details: { title: card.title },
            }),
          ) as string
          return { ghost, action, outcome: 'denied', card_id: card.id, log_id: logId }
        },
      }
    }
  }
}

interface Session {
  url: string
  anonKey: string
  token: string
  userId: string
}

async function act(db: SupabaseClient, session: Session, choice: Choice): Promise<Response> {
  const { ghost, action } = choice
  try {
    return await actOnWorld(db, session, choice)
  } catch (e) {
    if (e instanceof TargetGone) {
      // Logged, so a constant FK error (a bug, not a race) shows up in the function logs.
      console.warn('ghost-tick skipped', ghost, action, e.message)
      return json(200, { ghost, action, outcome: 'skipped' })
    }
    throw e
  }
}

async function actOnWorld(db: SupabaseClient, session: Session, choice: Choice): Promise<Response> {
  const { ghost, action, boardId } = choice
  const { userId } = session
  let world = await loadWorld(db)
  if (boardId !== undefined) {
    if (!world.boardIds.includes(boardId)) return json(400, { error: 'bad_request' })
    // Only the target is narrowed. boardIds stays whole: Dan's card cap counts every demo board.
    world = {
      boardIds: world.boardIds,
      columns: world.columns.filter((c) => c.board_id === boardId),
      cards: world.cards.filter((c) => c.board_id === boardId),
    }
  }
  const skipped = () => json(200, { ghost, action, outcome: 'skipped' })
  if (world.boardIds.length === 0) return skipped()

  const plan = await planFor(db, world, ghost, action, userId)
  if (!plan) return skipped()

  const planBoard = plan.target.cardId
    ? world.cards.find((c) => c.id === plan.target.cardId)!.board_id
    : world.columns.find((c) => c.id === plan.target.columnId)!.board_id
  const profile = must(await db.from('profiles').select('display_name').eq('id', userId)) as { display_name: string }[]
  const name = profile[0]?.display_name ?? ghost
  const signal = new Signal(session.url, session.anonKey, session.token, planBoard, plan, {
    userId,
    name,
    clientId: `ghost:${ghost}`,
    tabId: `ghost:${ghost}`,
    ghost: true,
  })

  let final: LivePhase = 'end'
  await signal.send('start')
  try {
    await signal.wait(choice.delayMs ?? randomDelay(action))
    const result = await plan.run()
    if (result.error === 'rls_violation') return json(500, result)
    if (result.outcome === 'denied') final = 'denied'
    return json(200, result)
  } finally {
    await signal.send(final)
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })
  if (!(await isCronRequest(req))) return json(401, { error: 'unauthorized' })

  const choice = choose(await req.text())
  if (!choice) return json(400, { error: 'bad_request' })
  const { ghost, action } = choice

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const password = Deno.env.get('DEMO_PASSWORD')
  if (!url || !anonKey || !password) {
    console.error('ghost-tick failed', 'missing env')
    return json(500, { error: 'ghost_failed' })
  }

  const db = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  try {
    const { data, error } = await db.auth.signInWithPassword({ email: `${ghost}@demo.local`, password })
    if (error || !data.user || !data.session) {
      console.error('ghost-tick sign-in failed', ghost, error?.message)
      return json(502, { error: 'ghost_login_failed' })
    }
    return await act(db, { url, anonKey, token: data.session.access_token, userId: data.user.id }, choice)
  } catch (e) {
    console.error('ghost-tick failed', ghost, action, e instanceof Error ? e.message : 'unknown error')
    return json(500, { error: 'ghost_failed' })
  } finally {
    await db.auth.signOut({ scope: 'local' }).catch(() => {})
  }
})
