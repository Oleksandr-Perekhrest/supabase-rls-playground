import { describe, expect, it } from 'vitest'
import type { Card } from './moves'
import { applyMove, cardsInColumn } from './moves'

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

  it('does not mutate its input', () => {
    applyMove(cards, 'c', 'todo', 0)
    expect(cards.find((c) => c.id === 'c')?.position).toBe(3)
  })
})
