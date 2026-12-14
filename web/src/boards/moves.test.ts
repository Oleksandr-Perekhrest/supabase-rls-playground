import { describe, expect, it } from 'vitest'
import type { Card } from './moves'
import { applyMove, cardsInColumn, planMove } from './moves'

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

describe('planMove', () => {
  it('returns null when the card is dropped on its own slot', () => {
    expect(planMove(cards, 'b', 'todo', 1)).toBeNull()
    expect(planMove(cards, 'a', 'todo', 0)).toBeNull()
  })

  it('drops at the top of another column', () => {
    expect(planMove(cards, 'a', 'doing', 0)).toEqual({ columnId: 'doing', position: 0 })
  })

  it('drops at the bottom of another column', () => {
    expect(planMove(cards, 'a', 'doing', 1)).toEqual({ columnId: 'doing', position: 2 })
  })

  it('drops into an empty column', () => {
    expect(planMove(cards, 'a', 'done', 0)).toEqual({ columnId: 'done', position: 1 })
  })

  it('moves down within a column (index is without the moved card)', () => {
    // a -> after c: siblings [2, 3], index 2
    expect(planMove(cards, 'a', 'todo', 2)).toEqual({ columnId: 'todo', position: 4 })
    // a -> between b and c: index 1
    expect(planMove(cards, 'a', 'todo', 1)).toEqual({ columnId: 'todo', position: 2.5 })
  })

  it('moves up within a column', () => {
    // c -> top: siblings [1, 2], index 0
    expect(planMove(cards, 'c', 'todo', 0)).toEqual({ columnId: 'todo', position: 0 })
    // c -> between a and b
    expect(planMove(cards, 'c', 'todo', 1)).toEqual({ columnId: 'todo', position: 1.5 })
  })

  it('returns null for an unknown card', () => {
    expect(planMove(cards, 'zzz', 'todo', 0)).toBeNull()
  })
})
