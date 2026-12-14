import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import type { Card } from './moves'

// Deletes are deliberately not subscribed: Realtime cannot filter or RLS-check DELETE events,
// so subscribing would leak row ids across tenants. They arrive as activity_log inserts whose
// action ends in ".delete" instead.
export function useBoardRealtime(boardId: string): void {
  const qc = useQueryClient()

  useEffect(() => {
    const pending = new Map<string, readonly unknown[]>()
    let timer: ReturnType<typeof setTimeout> | undefined

    const invalidate = (...keys: (readonly unknown[])[]) => {
      for (const key of keys) pending.set(JSON.stringify(key), key)
      clearTimeout(timer)
      timer = setTimeout(() => {
        const batch = [...pending.values()]
        pending.clear()
        for (const queryKey of batch) void qc.invalidateQueries({ queryKey })
      }, 200)
    }

    const onComment = (payload: { new: unknown }) => {
      const cardId = (payload.new as { card_id?: string }).card_id
      const cards = qc.getQueryData<Card[]>(['cards', boardId])
      if (cardId && cards?.some((c) => c.id === cardId)) invalidate(['comments', cardId])
    }

    const filter = `board_id=eq.${boardId}`
    const channel = supabase
      .channel(`board:${boardId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cards', filter }, () =>
        invalidate(['cards', boardId]),
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cards', filter }, () =>
        invalidate(['cards', boardId]),
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'columns', filter }, () =>
        invalidate(['columns', boardId]),
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'columns', filter }, () =>
        invalidate(['columns', boardId]),
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log', filter }, (payload) => {
        const action = String((payload.new as { action?: unknown }).action ?? '')
        const keys: (readonly unknown[])[] = [['activity', boardId]]
        if (action === 'cards.delete' || action === 'columns.delete') {
          keys.push(['cards', boardId], ['columns', boardId])
        }
        // log_activity stores no card_id for comments, so invalidate the whole prefix; only the
        // open card's comments query is active.
        if (action.startsWith('card_comments.')) keys.push(['comments'])
        invalidate(...keys)
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'card_comments' }, onComment)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'card_comments' }, onComment)
      .subscribe()

    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [boardId, qc])
}
