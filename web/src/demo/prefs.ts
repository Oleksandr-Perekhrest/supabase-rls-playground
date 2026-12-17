// One small external store behind every preference, so all subscribers update together.
import { useSyncExternalStore } from 'react'
import { can, type Action, type PermissionContext } from '../lib/permissions'
import { useAuth } from '../auth/useAuth'
import type { Role } from '../lib/types'
import { isDemoUser } from './session'
import { FORBIDDEN_KEY } from './storage'
import { useMediaQuery } from '../shell/useMediaQuery'

const PINNED_KEY = 'rls-panel' // localStorage
const HIDDEN_KEY = 'side-panel-hidden' // localStorage
const EXPANDED_KEY = 'card-expanded' // localStorage

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

const readForbidden = () => sessionStorage.getItem(FORBIDDEN_KEY) === '1'
const readPinned = () => localStorage.getItem(PINNED_KEY) === '1'
const readHidden = () => localStorage.getItem(HIDDEN_KEY) === '1'
const readExpanded = () => localStorage.getItem(EXPANDED_KEY) === '1'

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
  return [
    on,
    (v) => {
      // Unpinning hides the panel, which holds the toggle: switch the mode off with it.
      if (!v) sessionStorage.removeItem(FORBIDDEN_KEY)
      // Showing the RLS panel must make it appear, even if the wide-screen rail was closed.
      else localStorage.removeItem(HIDDEN_KEY)
      write(localStorage, PINNED_KEY, v)
    },
  ]
}

export function useRailHidden(): [boolean, (hidden: boolean) => void] {
  const hidden = useSyncExternalStore(subscribe, readHidden)
  return [hidden, (v) => write(localStorage, HIDDEN_KEY, v)]
}

export function useCardExpanded(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readExpanded)
  return [on, (v) => write(localStorage, EXPANDED_KEY, v)]
}

export function useShowAction(): (role: Role | null, action: Action, ctx?: PermissionContext) => boolean {
  const [forbidden] = useForbiddenMode()
  const [pinned] = usePanelPinned()
  const [railHidden] = useRailHidden()
  const wide = useMediaQuery('(min-width: 1024px)')
  const { user } = useAuth()
  // The mode only counts while the panel (and its toggle) is visible. Below 1024px the drawer
  // still holds the toggle, so the hidden preference only applies on wide screens.
  const panelVisible = (isDemoUser(user) || pinned) && !(railHidden && wide)
  return (role, action, ctx) => (forbidden && panelVisible) || can(role, action, ctx)
}
