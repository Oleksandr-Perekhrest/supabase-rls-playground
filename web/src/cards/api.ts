import { useQuery } from '@tanstack/react-query'
import { expectRows } from '../lib/rls'
import { supabase } from '../lib/supabase'

export type CardPatch = Partial<{ title: string; description: string; assignee_id: string | null }>
export type Comment = { id: string; author_id: string; body: string; created_at: string }

export async function updateCard(cardId: string, patch: CardPatch) {
  return expectRows(await supabase.from('cards').update(patch).eq('id', cardId).select('id'))
}

export async function deleteCard(cardId: string) {
  return expectRows(await supabase.from('cards').delete().eq('id', cardId).select('id'))
}

export function useComments(cardId: string) {
  return useQuery({
    queryKey: ['comments', cardId],
    queryFn: async (): Promise<Comment[]> => {
      const { data, error } = await supabase
        .from('card_comments')
        .select('id, author_id, body, created_at')
        .eq('card_id', cardId)
        .order('created_at')
      if (error) throw error
      return data
    },
  })
}

export async function addComment(cardId: string, body: string) {
  // author_id is left to its default (auth.uid()).
  return expectRows(
    await supabase.from('card_comments').insert({ card_id: cardId, body }).select('id'),
  )
}

export async function editComment(id: string, body: string) {
  return expectRows(await supabase.from('card_comments').update({ body }).eq('id', id).select('id'))
}

export async function deleteComment(id: string) {
  return expectRows(await supabase.from('card_comments').delete().eq('id', id).select('id'))
}
