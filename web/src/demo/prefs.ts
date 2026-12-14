// One small external store behind every preference, so all subscribers update together.
import { useSyncExternalStore } from 'react'
import { can, type Action, type PermissionContext } from '../lib/permissions'
import type { Role } from '../lib/types'

const FORBIDDEN_KEY = 'try-forbidden' // sessionStorage: per tab
const PINNED_KEY = 'rls-panel' // localStorage

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

const readForbidden = () => sessionStorage.getItem(FORBIDDEN_KEY) === '1'
const readPinned = () => localStorage.getItem(PINNED_KEY) === '1'

function write(store: Storage, key: string, on: boolean) {
  if (on) store.setItem(key, '1')
  else store.removeItem(key)
  emit()
}

export function useForbiddenMode(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readForbidden)
  return [on, (v) => write(sessionStorage, FORBIDDEN_KEY, v)]
}

export function usePanelPinned(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readPinned)
  return [on, (v) => write(localStorage, PINNED_KEY, v)]
}

export function useShowAction(): (role: Role | null, action: Action, ctx?: PermissionContext) => boolean {
  const [forbidden] = useForbiddenMode()
  return (role, action, ctx) => forbidden || can(role, action, ctx)
}
