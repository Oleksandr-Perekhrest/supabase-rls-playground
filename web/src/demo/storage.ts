// Pure helpers for per-tab demo sessions. Must not import lib/supabase.ts: this module is
// unit-tested without env and is used while the client is being created.
export const DEMO_TAB_KEY = 'demo-tab-id'
export const DEMO_HANDOFF_KEY = 'demo-handoff'
export const FORBIDDEN_KEY = 'try-forbidden' // sessionStorage: per tab

/** Auth options for createClient: a demo tab uses sessionStorage under its own storageKey
 *  (auth-js syncs tabs over BroadcastChannel(storageKey), so a shared key would leak sessions across tabs). */
export function authStorageOptions(session: Storage | null): { storage?: Storage; storageKey?: string } {
  const id = session?.getItem(DEMO_TAB_KEY)
  if (!session || !id) return {}
  return { storage: session, storageKey: `sb-demo-${id}` }
}

export function isDemoTab(): boolean {
  return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(DEMO_TAB_KEY) !== null
}

export function leaveDemoTab(): void {
  if (typeof sessionStorage === 'undefined') return
  sessionStorage.removeItem(DEMO_TAB_KEY)
  sessionStorage.removeItem(DEMO_HANDOFF_KEY)
  sessionStorage.removeItem(FORBIDDEN_KEY)
  // The demo session itself (auth-js keys under the sb-demo-<tab id> storageKey): don't leave tokens behind.
  const stale: string[] = []
  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i)
    if (key?.startsWith('sb-demo-')) stale.push(key)
  }
  for (const key of stale) sessionStorage.removeItem(key)
}
