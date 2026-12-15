// ghost-tick: one action by a ghost user on the shared demo world, called by pg_cron (via
// private.invoke_edge_function) with the shared secret in `x-cron-secret`.
//
// Uses ONLY the anon key (spec §4): it signs in as the ghost with DEMO_PASSWORD and acts through
// the normal API, so RLS applies exactly as it does to a visitor. Dan (member) moves, creates,
// comments and renames cards. Olena (viewer) attempts a move or an edit: RLS returns zero rows and
// the denial is recorded with log_denied_attempt. If RLS ever lets her write through, the function
// fails loudly with `500 rls_violation`. The session is always closed in `finally`, so ticks don't
// pile up refresh tokens. The password is never logged.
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

// Parses the optional test body. Empty or non-JSON → random. Returns null for a bad request.
function choose(text: string): { ghost: Ghost; action: GhostAction } | null {
  let body: unknown = {}
  if (text.trim() !== '') {
    try {
      body = JSON.parse(text)
    } catch {
      body = {}
    }
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) body = {}
  const { ghost, action } = body as { ghost?: unknown; action?: unknown }

  if (ghost !== undefined && (typeof ghost !== 'string' || !GHOSTS.has(ghost))) return null
  if (action !== undefined && (typeof action !== 'string' || ownerOf(action) === null)) return null

  if (ghost !== undefined && action !== undefined) {
    if (!ACTIONS[ghost as Ghost].has(action as string)) return null
    return { ghost: ghost as Ghost, action: action as GhostAction }
  }
  if (action !== undefined) return { ghost: ownerOf(action as string)!, action: action as GhostAction }
  const g = (ghost as Ghost | undefined) ?? weighted(GHOST_WEIGHTS)
  return { ghost: g, action: weighted(ACTION_WEIGHTS[g]) }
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

async function create(db: SupabaseClient, world: World, userId: string): Promise<Result> {
  const ghost = 'dan'
  if (world.columns.length === 0) return { ghost, action: 'create', outcome: 'skipped' }
  const column = pick(world.columns)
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
  return { ghost, action: 'create', outcome: 'done', card_id: inserted[0].id }
}

async function act(db: SupabaseClient, ghost: Ghost, action: GhostAction, userId: string): Promise<Response> {
  try {
    return await actOnWorld(db, ghost, action, userId)
  } catch (e) {
    if (e instanceof TargetGone) {
      // Logged, so a constant FK error (a bug, not a race) shows up in the function logs.
      console.warn('ghost-tick skipped', ghost, action, e.message)
      return json(200, { ghost, action, outcome: 'skipped' })
    }
    throw e
  }
}

async function actOnWorld(db: SupabaseClient, ghost: Ghost, action: GhostAction, userId: string): Promise<Response> {
  const world = await loadWorld(db)
  const skipped = () => json(200, { ghost, action, outcome: 'skipped' })
  if (world.boardIds.length === 0) return skipped()

  switch (action) {
    case 'move': {
      const target = moveTarget(world)
      if (!target) return skipped()
      const position = await nextPosition(db, target.to)
      const rows = must(
        await db.from('cards').update({ column_id: target.to, position }).eq('id', target.card.id).select('id'),
      ) as { id: string }[]
      await expectOneRow(db, rows, target.card.id, 'move')
      return json(200, {
        ghost,
        action,
        outcome: 'done',
        card_id: target.card.id,
        from_column: target.card.column_id,
        to_column: target.to,
      })
    }
    case 'create':
      return json(200, await create(db, world, userId))
    case 'comment': {
      if (world.cards.length === 0) return skipped()
      const card = pick(world.cards)
      const rows = must(
        await db.from('card_comments').insert({ card_id: card.id, body: pick(COMMENTS) }).select('id'),
      ) as { id: string }[]
      if (rows.length !== 1) throw new QueryError('comment insert returned no row')
      return json(200, { ghost, action, outcome: 'done', card_id: card.id })
    }
    case 'edit_title': {
      const candidates = world.cards.filter((c) => c.created_by === userId)
      if (candidates.length === 0) return json(200, await create(db, world, userId))
      const card = pick(candidates)
      const rows = must(
        await db.from('cards').update({ title: otherTitle(card.title) }).eq('id', card.id).select('id'),
      ) as { id: string }[]
      await expectOneRow(db, rows, card.id, 'edit')
      return json(200, { ghost, action, outcome: 'done', card_id: card.id })
    }
    case 'attempt_move':
    case 'attempt_edit': {
      let card: Card
      let rows: { id: string }[]
      if (action === 'attempt_move') {
        const target = moveTarget(world)
        if (!target) return skipped()
        card = target.card
        const position = await nextPosition(db, target.to)
        rows = must(
          await db.from('cards').update({ column_id: target.to, position }).eq('id', card.id).select('id'),
        ) as { id: string }[]
      } else {
        if (world.cards.length === 0) return skipped()
        card = pick(world.cards)
        rows = must(
          await db.from('cards').update({ title: otherTitle(card.title) }).eq('id', card.id).select('id'),
        ) as { id: string }[]
      }
      if (rows.length > 0) {
        console.error('ghost-tick rls_violation', ghost, action, card.id)
        return json(500, { error: 'rls_violation' })
      }
      // Zero rows also means "the card is gone". Only a card that still exists was denied by RLS.
      if (!(await cardExists(db, card.id))) return skipped()
      const logId = must(
        await db.rpc('log_denied_attempt', {
          p_board_id: card.board_id,
          p_action: action === 'attempt_move' ? 'card.move' : 'card.edit',
          p_details: { title: card.title },
        }),
      ) as string
      return json(200, { ghost, action, outcome: 'denied', card_id: card.id, log_id: logId })
    }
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
    if (error || !data.user) {
      console.error('ghost-tick sign-in failed', ghost, error?.message)
      return json(502, { error: 'ghost_login_failed' })
    }
    return await act(db, ghost, action, data.user.id)
  } catch (e) {
    console.error('ghost-tick failed', ghost, action, e instanceof Error ? e.message : 'unknown error')
    return json(500, { error: 'ghost_failed' })
  } finally {
    await db.auth.signOut({ scope: 'local' }).catch(() => {})
  }
})
