import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { expectRows } from '../lib/rls'
import { markOwn } from '../live/useResultMotion'
import { supabase } from '../lib/supabase'
import { toCard, type CardRow } from './cardRow'
import { applyColumnMove, applyMove, type Card, type Column } from './moves'

export type Board = { id: string; team_id: string; name: string; is_public: boolean }
export type { Card, Column }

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

export function useBoard(boardId: string | null) {
  return useQuery({
    queryKey: ['board', boardId],
    enabled: boardId !== null,
    queryFn: async (): Promise<Board | null> => {
      const { data, error } = await supabase
        .from('boards')
        .select('id, team_id, name, is_public')
        .eq('id', boardId!)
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
        .select('id, column_id, title, description, position, assignee_id, created_by, updated_at, card_comments(count)')
        .eq('board_id', boardId)
        .order('position')
      if (error) throw error
      return (data as CardRow[]).map(toCard)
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

export async function createCard(
  boardId: string,
  columnId: string,
  fields: { title: string; description: string; assigneeId: string | null },
) {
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
      .insert({
        board_id: boardId,
        column_id: columnId,
        title: fields.title,
        description: fields.description,
        assignee_id: fields.assigneeId,
        position,
      })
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

export async function moveColumn(columnId: string, position: number) {
  return expectRows(await supabase.from('columns').update({ position }).eq('id', columnId).select('id'))
}

export function useBoardMutations(boardId: string) {
  const qc = useQueryClient()
  const cardsKey = ['cards', boardId]
  const columnsKey = ['columns', boardId]

  type Place = { columnId: string; position: number }
  const move = useMutation({
    // `from`: where the card was before the drag. BoardPage applies its optimistic move before
    // mutate(), so the cache no longer knows; other callers may leave it out.
    mutationFn: (v: { cardId: string; columnId: string; position: number; from?: Place }) =>
      moveCard(v.cardId, v.columnId, v.position),
    meta: { action: 'card.move', boardId },
    onMutate: async (v) => {
      markOwn(boardId, v.cardId)
      const card = qc.getQueryData<Card[]>(cardsKey)?.find((c) => c.id === v.cardId)
      const from = v.from ?? (card && { columnId: card.column_id, position: card.position })
      await qc.cancelQueries({ queryKey: cardsKey })
      qc.setQueryData<Card[]>(cardsKey, (old) => old && applyMove(old, v.cardId, v.columnId, v.position))
      return { from }
    },
    onError: (_e, v, ctx) => {
      // Revert only this card, on the current cache: a whole-board snapshot could undo newer changes.
      const from = ctx?.from
      if (from) qc.setQueryData<Card[]>(cardsKey, (old) => old && applyMove(old, v.cardId, from.columnId, from.position))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: cardsKey }),
  })

  const columnMove = useMutation({
    // `from`: the column's position before the drag, for the same reason as `move`.
    mutationFn: (v: { columnId: string; position: number; from?: number }) => moveColumn(v.columnId, v.position),
    meta: { action: 'column.edit', boardId },
    onMutate: async (v) => {
      markOwn(boardId, v.columnId)
      const from = v.from ?? qc.getQueryData<Column[]>(columnsKey)?.find((c) => c.id === v.columnId)?.position
      await qc.cancelQueries({ queryKey: columnsKey })
      qc.setQueryData<Column[]>(columnsKey, (old) => old && applyColumnMove(old, v.columnId, v.position))
      return { from }
    },
    onError: (_e, v, ctx) => {
      // Revert only this column, on the current cache.
      const from = ctx?.from
      if (from !== undefined) qc.setQueryData<Column[]>(columnsKey, (old) => old && applyColumnMove(old, v.columnId, from))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: columnsKey }),
  })

  return { move, moveColumn: columnMove }
}

export type ActivityRow = {
  id: string
  actor_id: string | null
  action: string
  details: Record<string, unknown>
  succeeded: boolean
  created_at: string
}

// Board feed only: team-level events (team_members.*) have a null board_id in log_activity,
// so they do not appear here. Plan 3 can add a team-level feed using describeActivity.
export function useActivity(boardId: string) {
  return useQuery({
    queryKey: ['activity', boardId],
    queryFn: async (): Promise<ActivityRow[]> => {
      const { data, error } = await supabase
        .from('activity_log')
        .select('id, actor_id, action, details, succeeded, created_at')
        .eq('board_id', boardId)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return data.map((r) => ({ ...r, details: (r.details ?? {}) as Record<string, unknown> }))
    },
  })
}

export async function setBoardPublic(boardId: string, isPublic: boolean) {
  return expectRows(await supabase.from('boards').update({ is_public: isPublic }).eq('id', boardId).select('id'))
}

export function publicBoardLink(boardId: string): string {
  return `${window.location.origin}/public/boards/${boardId}`
}
