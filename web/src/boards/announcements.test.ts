import { describe, expect, it } from 'vitest'
import { makeAnnouncements } from './announcements'
import type { Card, Column } from './moves'

const columns: Column[] = [
  { id: 'c1', name: 'To do', position: 1 },
  { id: 'c2', name: 'Doing', position: 2 },
  { id: 'c3', name: 'Done', position: 3 },
]
const card = (id: string, title: string, column_id: string, position: number): Card => ({
  id, title, column_id, position, description: '', assignee_id: null, created_by: 'u', updated_at: '',
})
const cards = [card('k1', 'Write launch announcement', 'c1', 1), card('k2', 'Ship it', 'c1', 2), card('k3', 'Party', 'c3', 1)]
const a = makeAnnouncements(() => ({ cards, columns, lists: null }))
const ref = (id: string) => ({ id }) as never
const ev = (active: string, over?: string) => ({ active: ref(active), over: over ? ref(over) : null }) as never

describe('makeAnnouncements', () => {
  it('names a card by title on pickup', () => {
    expect(a.onDragStart!({ active: ref('k1') } as never)).toBe('Picked up card Write launch announcement.')
  })
  it('names a column by name on pickup', () => {
    expect(a.onDragStart!({ active: ref('c3') } as never)).toBe('Picked up column Done.')
  })
  it('says where a card is over, with position', () => {
    expect(a.onDragOver!(ev('k3', 'k2'))).toBe('Card Party is over column To do, position 2 of 2.')
  })
  it('says a card is over a column', () => {
    expect(a.onDragOver!(ev('k1', 'c3'))).toBe('Card Write launch announcement is over column Done.')
  })
  it('announces a card drop by column name', () => {
    expect(a.onDragEnd!(ev('k1', 'c3'))).toBe('Card Write launch announcement was dropped in column Done.')
  })
  it('announces a column move with position', () => {
    expect(a.onDragEnd!(ev('c3', 'c1'))).toBe('Moved column Done to position 1 of 3.')
  })
  it('announces a drop outside any target and a cancel', () => {
    expect(a.onDragEnd!(ev('k1'))).toBe('Card Write launch announcement was dropped.')
    expect(a.onDragCancel!(ev('k1'))).toBe('Dragging was cancelled.')
  })
  it('never mentions ids', () => {
    expect(a.onDragOver!(ev('c1', 'c2'))).toBe('Column To do is over Doing, position 2 of 3.')
  })
})
