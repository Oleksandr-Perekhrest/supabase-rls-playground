// Pure: screen reader text for drags, naming cards by title and columns by name instead of ids.
// Must not import lib/supabase.ts or demo/session.ts so unit tests run without env vars.
import type { Announcements, ScreenReaderInstructions } from '@dnd-kit/core'
import { cardsInColumn, columnOf, type Card, type Column, type Lists } from './moves'

export type AnnounceData = { cards: Card[]; columns: Column[]; lists: Lists | null }

export const screenReaderInstructions: ScreenReaderInstructions = {
  draggable:
    'To pick up a card or column, press space. While dragging, use the arrow keys to move it. ' +
    'Press space again to drop it, or escape to cancel.',
}

type Ref = { id: string | number }

export function makeAnnouncements(get: () => AnnounceData): Announcements {
  const sortedColumns = (d: AnnounceData) => [...d.columns].sort((a, b) => a.position - b.position)
  const columnName = (d: AnnounceData, id: string) => d.columns.find((c) => c.id === id)?.name ?? 'unknown'
  const columnPlace = (d: AnnounceData, id: string) => {
    const cols = sortedColumns(d)
    return `position ${cols.findIndex((c) => c.id === id) + 1} of ${cols.length}`
  }
  const isColumn = (d: AnnounceData, id: string) => d.columns.some((c) => c.id === id)
  const cardIds = (d: AnnounceData, columnId: string) =>
    d.lists?.[columnId] ?? cardsInColumn(d.cards, columnId).map((c) => c.id)
  const cardTitle = (d: AnnounceData, id: string) => d.cards.find((c) => c.id === id)?.title ?? 'unknown'
  // The column a card is in, or the column itself when `id` is one.
  const owningColumn = (d: AnnounceData, id: string) => {
    if (isColumn(d, id)) return id
    if (d.lists) {
      const inDraft = columnOf(d.lists, id)
      if (inDraft) return inDraft
    }
    return d.cards.find((c) => c.id === id)?.column_id
  }
  const describe = (d: AnnounceData, active: string, over: string) => {
    if (isColumn(d, active)) return `${columnName(d, over)}, ${columnPlace(d, over)}`
    const col = owningColumn(d, over)
    if (!col) return 'nothing'
    const ids = cardIds(d, col)
    const i = ids.indexOf(over)
    const place = i === -1 ? '' : `, position ${i + 1} of ${ids.length}`
    return `column ${columnName(d, col)}${place}`
  }
  const label = (d: AnnounceData, id: string) =>
    isColumn(d, id) ? `column ${columnName(d, id)}` : `card ${cardTitle(d, id)}`
  const id = (r: Ref) => String(r.id)

  return {
    onDragStart({ active }) {
      const d = get()
      return `Picked up ${label(d, id(active))}.`
    },
    onDragOver({ active, over }) {
      const d = get()
      if (!over) return `${capital(label(d, id(active)))} is not over a drop area.`
      if (isColumn(d, id(active))) return `Column ${columnName(d, id(active))} is over ${describe(d, id(active), id(over))}.`
      return `${capital(label(d, id(active)))} is over ${describe(d, id(active), id(over))}.`
    },
    onDragEnd({ active, over }) {
      const d = get()
      const a = id(active)
      if (!over) return `${capital(label(d, a))} was dropped.`
      if (isColumn(d, a)) return `Moved column ${columnName(d, a)} to ${columnPlace(d, id(over))}.`
      const col = owningColumn(d, id(over))
      return `${capital(label(d, a))} was dropped in column ${col ? columnName(d, col) : 'unknown'}.`
    },
    onDragCancel() {
      return 'Dragging was cancelled.'
    },
  }
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
