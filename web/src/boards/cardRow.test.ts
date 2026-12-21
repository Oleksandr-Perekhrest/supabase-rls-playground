import { describe, expect, it } from 'vitest'
import { toCard, type CardRow } from './cardRow'

const row: CardRow = {
  id: 'c1',
  column_id: 'col',
  title: 'T',
  description: '',
  position: 1,
  assignee_id: null,
  created_by: 'u',
  updated_at: '2026-01-01',
  card_comments: [],
}

describe('toCard', () => {
  it('maps the embedded count', () => {
    expect(toCard({ ...row, card_comments: [{ count: 2 }] }).comment_count).toBe(2)
  })
  it('defaults to zero and drops the embed', () => {
    const card = toCard(row)
    expect(card.comment_count).toBe(0)
    expect('card_comments' in card).toBe(false)
  })
})
