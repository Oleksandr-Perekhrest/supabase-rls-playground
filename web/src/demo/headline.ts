// Pure: the departures-board word for an attempt. No supabase import.
import type { Attempt } from './explain'

export type HeadlineTone = 'allowed' | 'filtered' | 'rejected' | 'guard' | 'error'

const HEADLINES: Record<Attempt['outcome'], { word: string; tone: HeadlineTone }> = {
  allowed: { word: 'ALLOWED', tone: 'allowed' },
  filtered: { word: 'FILTERED · 0 ROWS', tone: 'filtered' },
  rejected: { word: 'REJECTED · 42501', tone: 'rejected' },
  guard: { word: 'BLOCKED BY GUARD', tone: 'guard' },
  error: { word: 'FAILED', tone: 'error' },
}

export function attemptHeadline(a: Attempt): { word: string; tone: HeadlineTone } {
  return HEADLINES[a.outcome]
}

// Before any attempt the departures line reads as an idle sign.
export const EMPTY_ATTEMPT = {
  word: 'NO ATTEMPT YET',
  action: "Try: delete someone else's card",
  help: "Turn on Try forbidden actions, then try something your role can't do, like deleting someone else's card.",
}
