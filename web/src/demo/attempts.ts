// In-memory, single-slot store for the last attempt shown in the RLS panel.
import { useSyncExternalStore } from 'react'
import type { Attempt } from './explain'

let last: Attempt | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

export function recordAttempt(a: Attempt): void {
  last = a
  emit()
}

export function clearAttempts(): void {
  last = null
  emit()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useLastAttempt(): Attempt | null {
  return useSyncExternalStore(subscribe, () => last)
}
