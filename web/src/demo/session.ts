import type { User } from '@supabase/supabase-js'
import { supabase, supabaseAnonKey, supabaseUrl } from '../lib/supabase'
import type { DemoUserKey } from './users'
import { DEMO_HANDOFF_KEY, DEMO_TAB_KEY, leaveDemoTab } from './storage'

const UNAVAILABLE = 'Demo login is unavailable right now.'

/** Fetches demo tokens and hands them to a reloaded page: the storageKey is fixed when the client is created. */
export async function startDemoSession(user: DemoUserKey): Promise<void> {
  let tokens: { access_token: string; refresh_token: string }
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/demo-login`, {
      method: 'POST',
      headers: { apikey: supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ user }),
    })
    if (res.status !== 200) throw new Error(UNAVAILABLE)
    const body = (await res.json()) as { access_token?: string; refresh_token?: string }
    if (!body.access_token || !body.refresh_token) throw new Error(UNAVAILABLE)
    tokens = { access_token: body.access_token, refresh_token: body.refresh_token }
  } catch {
    throw new Error(UNAVAILABLE)
  }
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith('sb-demo-')) sessionStorage.removeItem(key)
  }
  sessionStorage.setItem(DEMO_TAB_KEY, crypto.randomUUID())
  sessionStorage.setItem(DEMO_HANDOFF_KEY, JSON.stringify(tokens))
  window.location.assign('/teams')
}

/** Returns false when the handoff failed and the page is navigating away: the caller must not render. */
export async function consumeDemoHandoff(): Promise<boolean> {
  const raw = sessionStorage.getItem(DEMO_HANDOFF_KEY)
  if (raw === null) return true
  try {
    const { error } = await supabase.auth.setSession(JSON.parse(raw) as { access_token: string; refresh_token: string })
    if (error) throw error
    sessionStorage.removeItem(DEMO_HANDOFF_KEY)
    return true
  } catch {
    // The demo-keyed client must not stay in memory: reload without the tab id.
    leaveDemoTab()
    window.location.assign('/')
    return false
  }
}

export function isDemoUser(user: User | null): boolean {
  return user?.app_metadata?.kind === 'demo'
}
