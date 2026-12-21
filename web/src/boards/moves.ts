// Pure card and column ordering helpers. Must not import lib/supabase.ts so unit tests run without env vars.
import { positionForDrop } from '../lib/position'

export type Column = { id: string; name: string; position: number }

export type Card = {
  id: string
  column_id: string
  title: string
  description: string
  position: number
  assignee_id: string | null
  created_by: string
  updated_at: string
  comment_count?: number
}

export function cardsInColumn(cards: Card[], columnId: string): Card[] {
  return cards.filter((c) => c.column_id === columnId).sort((a, b) => a.position - b.position)
}

/** The optimistic cache transform for a drop: patch the card and keep the array sorted by position. */
export function applyMove(cards: Card[], cardId: string, columnId: string, position: number): Card[] {
  return cards
    .map((c) => (c.id === cardId ? { ...c, column_id: columnId, position } : c))
    .sort((a, b) => a.position - b.position)
}

/** The optimistic cache transform for a column drop: patch its position and keep the array sorted. */
export function applyColumnMove(columns: Column[], columnId: string, position: number): Column[] {
  return columns.map((c) => (c.id === columnId ? { ...c, position } : c)).sort((a, b) => a.position - b.position)
}

/** Column id to the ordered card ids in it: the drag draft. */
export type Lists = Record<string, string[]>

/** The current order of every column; columns without cards get an empty list. */
export function toLists(cards: Card[], columnIds: string[]): Lists {
  return Object.fromEntries(columnIds.map((id) => [id, cardsInColumn(cards, id).map((c) => c.id)]))
}

/** The draft column holding `id`. */
export function columnOf(lists: Lists, id: string): string | undefined {
  return Object.keys(lists).find((col) => lists[col]!.includes(id))
}

/**
 * Moves `activeId` next to the card it is over (after it when `below`), or to the end of
 * the column it is over. Returns null when nothing changes.
 */
export function moveOver(
  lists: Lists,
  activeId: string,
  over: { id: string; type: 'card' | 'column' },
  below: boolean,
): Lists | null {
  if (over.id === activeId) return null
  const from = columnOf(lists, activeId)
  const to = over.type === 'column' ? over.id : columnOf(lists, over.id)
  if (from === undefined || to === undefined || !(to in lists)) return null
  const target = lists[to]!.filter((id) => id !== activeId)
  const index = over.type === 'column' ? target.length : target.indexOf(over.id) + (below ? 1 : 0)
  target.splice(index, 0, activeId)
  if (from === to && target.every((id, i) => lists[to]![i] === id)) return null
  const next = { ...lists, [to]: target }
  if (from !== to) next[from] = lists[from]!.filter((id) => id !== activeId)
  return next
}

/**
 * Where the dragged card lands, given the draft order. Neighbour positions are read from the
 * current `cards`, so a draft built before a realtime refetch still yields a valid position.
 * Returns null when the card keeps its column and its place between the same neighbours.
 */
export function dropPlan(cards: Card[], lists: Lists, activeId: string): { columnId: string; position: number } | null {
  const moved = cards.find((c) => c.id === activeId)
  const columnId = columnOf(lists, activeId)
  if (!moved || columnId === undefined) return null
  const positions = new Map(cards.map((c) => [c.id, c.position]))
  const present = lists[columnId]!.filter((id) => id === activeId || positions.has(id))
  const index = present.indexOf(activeId)
  const siblings = present.filter((id) => id !== activeId).map((id) => positions.get(id)!)
  if (moved.column_id === columnId) {
    const before = siblings[index - 1]
    const after = siblings[index]
    if ((before === undefined || before < moved.position) && (after === undefined || moved.position < after)) return null
  }
  return { columnId, position: positionForDrop(siblings, index) }
}

/**
 * Where a dragged column lands: it takes the over column's index (arrayMove semantics).
 * Returns null when its index does not change.
 */
export function planColumnMove(columns: Column[], activeId: string, overId: string): number | null {
  const sorted = [...columns].sort((a, b) => a.position - b.position)
  const from = sorted.findIndex((c) => c.id === activeId)
  const to = sorted.findIndex((c) => c.id === overId)
  if (from === -1 || to === -1 || from === to) return null
  const siblings = sorted.filter((c) => c.id !== activeId).map((c) => c.position)
  return positionForDrop(siblings, to)
}
