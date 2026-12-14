import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { expectRows } from '../lib/rls'
import { positionForDrop } from '../lib/position'
import { supabase } from '../lib/supabase'

export type Board = { id: string; team_id: string; name: string; is_public: boolean }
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
}

export const DEFAULT_COLUMNS = ['To do', 'In progress', 'Done']

export function useBoards(teamId: string) {
  return useQuery({
    queryKey: ['boards', teamId],
    queryFn: async (): Promise<Board[]> => {
      const { data, error } = await supabase
        .from('boards')
        .select('id, team_id, name, is_public')
        .eq('team_id', teamId)
        .order('created_at')
      if (error) throw error
      return data
    },
  })
}

export function useBoard(boardId: string) {
  return useQuery({
    queryKey: ['board', boardId],
    queryFn: async (): Promise<Board | null> => {
      const { data, error } = await supabase
        .from('boards')
        .select('id, team_id, name, is_public')
        .eq('id', boardId)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
}

export function useColumns(boardId: string) {
  return useQuery({
    queryKey: ['columns', boardId],
    queryFn: async (): Promise<Column[]> => {
      const { data, error } = await supabase
        .from('columns')
        .select('id, name, position')
        .eq('board_id', boardId)
        .order('position')
      if (error) throw error
      return data
    },
  })
}

export function useCards(boardId: string) {
  return useQuery({
    queryKey: ['cards', boardId],
    queryFn: async (): Promise<Card[]> => {
      const { data, error } = await supabase
        .from('cards')
        .select('id, column_id, title, description, position, assignee_id, created_by, updated_at')
        .eq('board_id', boardId)
        .order('position')
      if (error) throw error
      return data
    },
  })
}

export async function createBoard(teamId: string, name: string): Promise<string> {
  const rows = expectRows(await supabase.from('boards').insert({ team_id: teamId, name }).select('id'))
  const id = rows[0]!.id
  // Not atomic with the insert above: if this fails, a member can add the columns again.
  expectRows(
    await supabase
      .from('columns')
      .insert(DEFAULT_COLUMNS.map((columnName, i) => ({ board_id: id, name: columnName, position: i + 1 })))
      .select('id'),
  )
  return id
}

export async function renameBoard(boardId: string, name: string) {
  return expectRows(await supabase.from('boards').update({ name }).eq('id', boardId).select('id'))
}

export async function deleteBoard(boardId: string) {
  return expectRows(await supabase.from('boards').delete().eq('id', boardId).select('id'))
}

export async function createColumn(boardId: string, name: string) {
  const { data, error } = await supabase
    .from('columns')
    .select('position')
    .eq('board_id', boardId)
    .order('position', { ascending: false })
    .limit(1)
  if (error) throw error
  const position = (data[0]?.position ?? 0) + 1
  return expectRows(
    await supabase.from('columns').insert({ board_id: boardId, name, position }).select('id'),
  )
}

export async function renameColumn(columnId: string, name: string) {
  return expectRows(await supabase.from('columns').update({ name }).eq('id', columnId).select('id'))
}

export async function deleteColumn(columnId: string) {
  return expectRows(await supabase.from('columns').delete().eq('id', columnId).select('id'))
}

export async function createCard(boardId: string, columnId: string, title: string) {
  const { data, error } = await supabase
    .from('cards')
    .select('position')
    .eq('column_id', columnId)
    .order('position', { ascending: false })
    .limit(1)
  if (error) throw error
  const position = (data[0]?.position ?? 0) + 1
  // created_by is left to its default (auth.uid()).
  return expectRows(
    await supabase
      .from('cards')
      .insert({ board_id: boardId, column_id: columnId, title, position })
      .select('id'),
  )
}

export async function moveCard(cardId: string, columnId: string, position: number) {
  return expectRows(
    await supabase
      .from('cards')
      .update({ column_id: columnId, position })
      .eq('id', cardId)
      .select('id'),
  )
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

export function useBoardMutations(boardId: string) {
  const qc = useQueryClient()
  const cardsKey = ['cards', boardId]

  const move = useMutation({
    mutationFn: (v: { cardId: string; columnId: string; position: number }) =>
      moveCard(v.cardId, v.columnId, v.position),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: cardsKey })
      const previous = qc.getQueryData<Card[]>(cardsKey)
      qc.setQueryData<Card[]>(cardsKey, (old) =>
        old?.map((c) => (c.id === v.cardId ? { ...c, column_id: v.columnId, position: v.position } : c)),
      )
      return { previous }
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) qc.setQueryData(cardsKey, ctx.previous)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: cardsKey }),
  })

  return { move }
}
