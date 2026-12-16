import { arrayMove } from '@dnd-kit/sortable'
import { describe, expect, it } from 'vitest'
import type { Card } from './moves'
import { applyMove, cardsInColumn, dropPlan, moveOver, planColumnMove, toLists } from './moves'

const card = (id: string, column_id: string, position: number): Card => ({
  id,
  column_id,
  title: id,
  description: '',
  position,
  assignee_id: null,
  created_by: 'u',
  updated_at: '',
})

const cards = [card('a', 'todo', 1), card('b', 'todo', 2), card('c', 'todo', 3), card('d', 'doing', 1)]
const ids = (list: Card[]) => list.map((c) => c.id)

describe('applyMove', () => {
  it('reorders within a column when moved to the top', () => {
    const next = applyMove(cards, 'c', 'todo', 0)
    expect(ids(cardsInColumn(next, 'todo'))).toEqual(['c', 'a', 'b'])
  })

  it('puts a card at the right index in another column', () => {
    const next = applyMove(cards, 'b', 'doing', 1.5)
    expect(ids(cardsInColumn(next, 'doing'))).toEqual(['d', 'b'])
    expect(ids(cardsInColumn(next, 'todo'))).toEqual(['a', 'c'])
  })

  it('reverts one card without undoing other changes (the move rollback)', () => {
    const moved = applyMove(cards, 'a', 'doing', 2)
    const newer = applyMove(moved, 'c', 'todo', 0) // a later change from realtime
    const reverted = applyMove(newer, 'a', 'todo', 1)
    expect(ids(cardsInColumn(reverted, 'todo'))).toEqual(['c', 'a', 'b'])
    expect(ids(cardsInColumn(reverted, 'doing'))).toEqual(['d'])
  })

  it('does not mutate its input', () => {
    applyMove(cards, 'c', 'todo', 0)
    expect(cards.find((c) => c.id === 'c')?.position).toBe(3)
  })
})

describe('live reordering', () => {
  const board = [card('a1', 'a', 1), card('a2', 'a', 2), card('a3', 'a', 3), card('b1', 'b', 1)]
  const lists = toLists(board, ['a', 'b', 'c'])

  it('toLists lists every column, sorted by position', () => {
    const shuffled = [board[2]!, board[0]!, board[3]!, board[1]!]
    expect(toLists(shuffled, ['a', 'b', 'c'])).toEqual({ a: ['a1', 'a2', 'a3'], b: ['b1'], c: [] })
  })

  it('moveOver within a column', () => {
    expect(moveOver(lists, 'a1', { id: 'a3', type: 'card' }, false)?.a).toEqual(['a2', 'a1', 'a3'])
    expect(moveOver(lists, 'a1', { id: 'a3', type: 'card' }, true)?.a).toEqual(['a2', 'a3', 'a1'])
  })

  it('same-column drop uses arrayMove semantics', () => {
    const draft = { ...lists, a: arrayMove(lists.a!, 0, 1) }
    expect(draft.a).toEqual(['a2', 'a1', 'a3'])
    expect(dropPlan(board, draft, 'a1')).toEqual({ columnId: 'a', position: 2.5 })
  })

  it('moveOver across columns', () => {
    const next = moveOver(lists, 'a2', { id: 'b1', type: 'card' }, false)
    expect(next?.a).toEqual(['a1', 'a3'])
    expect(next?.b).toEqual(['a2', 'b1'])
  })

  it('moveOver onto an empty column', () => {
    const next = moveOver(lists, 'a1', { id: 'c', type: 'column' }, false)
    expect(next?.c).toEqual(['a1'])
    expect(next?.a).toEqual(['a2', 'a3'])
  })

  it('moveOver onto a column appends to its end', () => {
    expect(moveOver(lists, 'a1', { id: 'b', type: 'column' }, false)?.b).toEqual(['b1', 'a1'])
  })

  it('moveOver returns null when unchanged', () => {
    expect(moveOver(lists, 'a1', { id: 'a1', type: 'card' }, false)).toBeNull()
    expect(moveOver(lists, 'a3', { id: 'a', type: 'column' }, false)).toBeNull()
    expect(moveOver(lists, 'a1', { id: 'zzz', type: 'card' }, false)).toBeNull()
  })

  it('dropPlan midpoint', () => {
    expect(dropPlan(board, { ...lists, a: ['a2', 'a1', 'a3'] }, 'a1')).toEqual({ columnId: 'a', position: 2.5 })
    expect(dropPlan(board, moveOver(lists, 'a2', { id: 'b1', type: 'card' }, false)!, 'a2')).toEqual({
      columnId: 'b',
      position: 0,
    })
    expect(dropPlan(board, moveOver(lists, 'a1', { id: 'c', type: 'column' }, false)!, 'a1')).toEqual({
      columnId: 'c',
      position: 1,
    })
  })

  it('dropPlan unchanged', () => {
    expect(dropPlan(board, toLists(board, ['a', 'b', 'c']), 'a2')).toBeNull()
  })

  it('dropPlan uses current positions', () => {
    const draft = { ...lists, a: ['a2', 'a1', 'a3'] }
    const current = board.map((c) => (c.id === 'a3' ? { ...c, position: 10 } : c))
    expect(dropPlan(current, draft, 'a1')).toEqual({ columnId: 'a', position: 6 })
  })

  it('dropPlan skips ids no longer in cards', () => {
    const current = board.filter((c) => c.id !== 'a2')
    expect(dropPlan(current, { ...lists, a: ['a2', 'a3', 'a1'] }, 'a1')).toEqual({ columnId: 'a', position: 4 })
  })

  it('dropPlan returns null for a card missing from the draft', () => {
    expect(dropPlan(board, lists, 'zzz')).toBeNull()
  })
})

describe('planColumnMove', () => {
  const cols = [
    { id: 'x', name: 'X', position: 1 },
    { id: 'y', name: 'Y', position: 2 },
    { id: 'z', name: 'Z', position: 3 },
  ]

  it('moves a column to the over column index', () => {
    expect(planColumnMove(cols, 'x', 'z')).toBe(4)
    expect(planColumnMove(cols, 'z', 'x')).toBe(0)
    expect(planColumnMove(cols, 'x', 'y')).toBe(2.5)
  })

  it('returns null when the index does not change', () => {
    expect(planColumnMove(cols, 'y', 'y')).toBeNull()
  })
})
