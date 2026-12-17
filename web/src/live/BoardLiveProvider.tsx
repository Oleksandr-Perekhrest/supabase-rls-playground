import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import { useProfile } from '../auth/useProfile'
import type { Card } from '../boards/moves'
import { supabase } from '../lib/supabase'
import { browserStorage, clientId, TAB_ID } from './identity'
import { boardTopic, LIVE_EVENT, parseLiveMessage, type LiveActor, type LiveMessage } from './protocol'
import type { PresenceMeta } from './presence'
import { deniedAnnouncements } from './signals'
import { liveStore, useLiveMe } from './store'

type Send = (m: Omit<LiveMessage, 'v' | 'actor'>) => void
// Raw presence state from other clients: unchecked until presenceAvatars parses each entry.
type LiveContext = { send: Send; presence: Record<string, unknown> }

const noSend: Send = () => undefined
const Context = createContext<LiveContext>({ send: noSend, presence: {} })

// One private Realtime channel per board (topic board:<uuid>), authorized by the board_live_receive
// and board_live_send policies on realtime.messages. It carries the Postgres Changes invalidations,
// the cosmetic `live` broadcast signals and presence.
export function BoardLiveProvider({
  boardId,
  receiveOnly = false,
  children,
}: {
  boardId: string
  receiveOnly?: boolean
  children: ReactNode
}) {
  const qc = useQueryClient()
  const userId = useAuth().user?.id ?? null
  const name = useProfile().data?.display_name ?? null
  const myClientId = useMemo(() => clientId(browserStorage()), [])
  const [channel, setChannel] = useState<RealtimeChannel | null>(null)
  const [presence, setPresence] = useState<Record<string, unknown>>({})
  const channelRef = useRef<RealtimeChannel | null>(null)
  const me = useLiveMe()
  const meRef = useRef(me)
  const [announcement, setAnnouncement] = useState('')
  const actorRef = useRef<LiveActor | null>(null)

  const actor = useMemo<LiveActor | null>(
    () =>
      receiveOnly || userId === null || name === null
        ? null
        : { userId, name, clientId: myClientId, tabId: TAB_ID, ghost: false },
    [receiveOnly, userId, name, myClientId],
  )

  useEffect(() => {
    actorRef.current = actor
    meRef.current = me
  }, [actor, me])

  // The single screen-reader announcer: only a DENIED flash is announced, once per signal.
  useEffect(() => {
    const store = liveStore(boardId)
    let prev = store.get()
    let clearTimer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = store.subscribe(() => {
      const next = store.get()
      const said = deniedAnnouncements(prev, next, meRef.current)
      prev = next
      if (said.length === 0) return
      setAnnouncement(said.join('. '))
      clearTimeout(clearTimer)
      clearTimer = setTimeout(() => setAnnouncement(''), 4000)
    })
    return () => {
      unsubscribe()
      clearTimeout(clearTimer)
    }
  }, [boardId])

  // Deletes are deliberately not subscribed: Realtime cannot filter or RLS-check DELETE events,
  // so subscribing would leak row ids across tenants. They arrive as activity_log inserts whose
  // action ends in ".delete" instead.
  useEffect(() => {
    const store = liveStore(boardId)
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
    const ch = supabase
      .channel(boardTopic(boardId), {
        config: { private: true, broadcast: { self: false }, presence: { key: myClientId } },
      })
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
      .on('broadcast', { event: LIVE_EVENT }, ({ payload }) => {
        const m = parseLiveMessage(payload)
        if (m) store.dispatch(m, Date.now())
      })
      .on('presence', { event: 'sync' }, () => {
        setPresence(ch.presenceState())
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          store.clear()
          channelRef.current = ch
          setChannel(ch)
        } else if (channelRef.current === ch) {
          // Also fires for this channel after cleanup; never clear a newer channel.
          channelRef.current = null
          setChannel((c) => (c === ch ? null : c))
        }
      })

    const ticker = setInterval(() => store.tick(Date.now()), 1000)

    return () => {
      clearTimeout(timer)
      clearInterval(ticker)
      if (channelRef.current === ch) channelRef.current = null
      setChannel((c) => (c === ch ? null : c))
      setPresence({})
      store.clear()
      void supabase.removeChannel(ch)
    }
    // userId: rejoin with the new session's token when the user signs in or out on the page.
  }, [boardId, qc, myClientId, userId])

  // Track after SUBSCRIBED, and again when the display name loads or changes.
  useEffect(() => {
    if (!channel || !actor) return
    const meta: PresenceMeta = { userId: actor.userId, name: actor.name, clientId: actor.clientId }
    void Promise.resolve()
      .then(() => channel.track(meta))
      .catch(() => undefined)
  }, [channel, actor])

  // Signals are cosmetic: never throw into the caller, never block the user's action.
  const send = useCallback<Send>((m) => {
    const ch = channelRef.current
    const from = actorRef.current
    if (!ch || !from) return
    try {
      void Promise.resolve(ch.send({ type: 'broadcast', event: LIVE_EVENT, payload: { ...m, v: 1, actor: from } })).catch(
        () => undefined,
      )
    } catch {
      // swallowed on purpose
    }
  }, [])

  const value = useMemo(() => ({ send, presence }), [send, presence])
  return (
    <Context.Provider value={value}>
      {children}
      <div role="status" className="sr-only">
        {announcement}
      </div>
    </Context.Provider>
  )
}

// No-op when signed out, before the profile loads, while not SUBSCRIBED, or receive-only.
// oxlint-disable-next-line react/only-export-components
export function useLiveSend(): Send {
  return useContext(Context).send
}

// oxlint-disable-next-line react/only-export-components
export function usePresence(): Record<string, unknown> {
  return useContext(Context).presence
}
