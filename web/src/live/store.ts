import { useMemo, useSyncExternalStore } from 'react'
import { useAuth } from '../auth/useAuth'
import { browserStorage, clientId, TAB_ID } from './identity'
import type { LiveMessage } from './protocol'
import { applyMessage, EMPTY, expire, type Me, type SignalState } from './signals'

export type LiveStore = {
  get(): SignalState
  dispatch(m: LiveMessage, now: number): void
  tick(now: number): void
  clear(): void
  getPresence(): Record<string, unknown>
  setPresence(p: Record<string, unknown>): void
  subscribe(fn: () => void): () => void
}

// applyMessage filters on tabId only; labels are resolved by readers with useLiveMe().
const THIS_TAB: Me = { userId: null, clientId: '', tabId: TAB_ID }

const NO_PRESENCE: Record<string, unknown> = {}

function createStore(): LiveStore {
  let state: SignalState = EMPTY
  // Raw presence state from other clients: unchecked until presenceAvatars parses each entry.
  let presence: Record<string, unknown> = NO_PRESENCE
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const fn of listeners) fn()
  }
  const set = (next: SignalState) => {
    if (next === state) return
    state = next
    notify()
  }
  return {
    get: () => state,
    dispatch: (m, now) => set(applyMessage(state, m, now, THIS_TAB)),
    tick: (now) => set(expire(state, now)),
    clear: () => set(EMPTY),
    getPresence: () => presence,
    setPresence(p) {
      if (p === presence) return
      presence = p
      notify()
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}

// Module-level so the Rail, which renders outside BoardLiveProvider, reads the same state.
const stores = new Map<string, LiveStore>()

export function liveStore(boardId: string): LiveStore {
  let store = stores.get(boardId)
  if (!store) {
    store = createStore()
    stores.set(boardId, store)
  }
  return store
}

const noSubscribe = () => () => undefined
const empty = () => EMPTY
const noPresence = () => NO_PRESENCE

export function useLiveSignals(boardId: string | null): SignalState {
  const store = boardId ? liveStore(boardId) : null
  return useSyncExternalStore(store?.subscribe ?? noSubscribe, store?.get ?? empty)
}

export function usePresenceState(boardId: string | null): Record<string, unknown> {
  const store = boardId ? liveStore(boardId) : null
  return useSyncExternalStore(store?.subscribe ?? noSubscribe, store?.getPresence ?? noPresence)
}

export function useLiveMe(): Me {
  const userId = useAuth().user?.id ?? null
  return useMemo(() => ({ userId, clientId: clientId(browserStorage()), tabId: TAB_ID }), [userId])
}
