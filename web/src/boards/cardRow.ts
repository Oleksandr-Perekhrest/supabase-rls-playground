// Pure row mapping for the cards query. Must not import lib/supabase.ts so unit tests run without env vars.
import type { Card } from './moves'

export type CardRow = Omit<Card, 'comment_count'> & { card_comments: { count: number }[] }

export function toCard(row: CardRow): Card {
  const { card_comments, ...card } = row
  return { ...card, comment_count: card_comments[0]?.count ?? 0 }
}
