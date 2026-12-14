// Pure: turns a mutation result into an Attempt for the RLS panel. No supabase import.
import { likelyPolicies, type PolicyInfo } from '../lib/policies'
import type { Action } from '../lib/permissions'
import { RlsError } from '../lib/rls'

export type Outcome = 'allowed' | 'rejected' | 'filtered' | 'guard' | 'error'
export type GuardName = 'demo_guard' | 'last_owner' | 'board_visibility'
export interface GuardInfo {
  name: GuardName
  title: string
  description: string
}
export interface Attempt {
  action: Action
  outcome: Outcome
  code: string | null
  message: string
  guard: GuardInfo | null
  policies: PolicyInfo[]
  at: number
}

export const GUARDS: Record<GuardName, GuardInfo> = {
  demo_guard: {
    name: 'demo_guard',
    title: 'Demo guard (not RLS)',
    description:
      "A separate trigger locks the shared demo team's structure (team, boards, membership, invites) so visitors can't break it. It runs before RLS, so RLS never got to decide. On your own teams only RLS applies.",
  },
  last_owner: {
    name: 'last_owner',
    title: 'Last-owner rule (not RLS)',
    description: 'A trigger keeps at least one owner in every team.',
  },
  board_visibility: {
    name: 'board_visibility',
    title: 'Board visibility rule (not RLS)',
    description: 'A trigger lets only team owners make a board public or private. Members can still rename boards.',
  },
}

export const OUTCOME_TEXT: Record<Exclude<Outcome, 'guard'>, string> = {
  allowed: 'Allowed by RLS',
  rejected: 'Rejected by RLS (error 42501)',
  filtered: "Filtered out by RLS: 0 rows affected. You can't see or touch this row.",
  error: 'Failed (not an RLS decision)',
}

function guardOf(message: string): GuardInfo | null {
  for (const g of Object.values(GUARDS)) if (message.startsWith(`${g.name}:`)) return g
  return null
}

export function explainAttempt(action: Action, error: unknown | null, now: number = Date.now()): Attempt {
  const policies = likelyPolicies(action)
  const base = { action, policies, at: now }
  if (error === null || error === undefined) {
    return { ...base, outcome: 'allowed', code: null, message: '', guard: null }
  }
  const message = error instanceof Error ? error.message : String(error)
  if (error instanceof RlsError) {
    if (error.kind === 'guard') {
      return { ...base, outcome: 'guard', code: error.code, message, guard: guardOf(message) }
    }
    return { ...base, outcome: error.kind, code: error.code, message, guard: null }
  }
  return { ...base, outcome: 'error', code: null, message, guard: null }
}
