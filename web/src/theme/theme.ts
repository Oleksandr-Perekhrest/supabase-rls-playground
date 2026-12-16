// Light/dark theme: a stored choice beats the system preference. index.html runs the same
// resolution inline before React loads, so keep the two in sync.
import { useSyncExternalStore } from 'react'
import type { ThemeName } from './tokens'

export type { ThemeName }
export const THEME_KEY = 'theme' // localStorage

export function resolveTheme(stored: string | null, prefersDark: boolean): ThemeName {
  if (stored === 'light' || stored === 'dark') return stored
  return prefersDark ? 'dark' : 'light'
}

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

const read = (): ThemeName =>
  resolveTheme(localStorage.getItem(THEME_KEY), window.matchMedia('(prefers-color-scheme: dark)').matches)

export function useTheme(): [ThemeName, (t: ThemeName) => void] {
  const theme = useSyncExternalStore(subscribe, read)
  return [
    theme,
    (t) => {
      localStorage.setItem(THEME_KEY, t)
      document.documentElement.dataset.theme = t
      emit()
    },
  ]
}
