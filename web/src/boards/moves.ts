// Pure card-ordering helpers. Must not import lib/supabase.ts so unit tests run without env vars.
import { positionForDrop } from '../lib/position'

export type Card = {
  id: string
  column_id: string
  title: string
  description: string
  position: number
  assignee_id: string | null
  created_by: string
  updated_at: string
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

/**
 * Where a dropped card lands. `index` is the final index in the target column's list
 * without the moved card. Returns null when nothing changes (same column, same slot).
 */
export function planMove(
  cards: Card[],
  cardId: string,
  targetColumnId: string,
  index: number,
): { columnId: string; position: number } | null {
  const moved = cards.find((c) => c.id === cardId)
  if (!moved) return null
  const column = cards
    .filter((c) => c.column_id === targetColumnId)
    .sort((a, b) => a.position - b.position)
  if (moved.column_id === targetColumnId && column.findIndex((c) => c.id === cardId) === index) {
    return null
  }
  const siblings = column.filter((c) => c.id !== cardId).map((c) => c.position)
  return { columnId: targetColumnId, position: positionForDrop(siblings, index) }
}
