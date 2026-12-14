// Pure: turns a mutation result into a recorded Attempt and, for RLS denials, a logged one.
// Never imports lib/supabase.ts (it throws without env in CI's checks job); real deps live in mutationCache.ts.
import type { Action } from '../lib/permissions'
import { explainAttempt, type Attempt } from './explain'

export type AttemptMeta = { action?: Action; boardId?: string; details?: Record<string, unknown> }

export interface AttemptDeps {
  record: (a: Attempt) => void
  logDenied: (boardId: string, action: Action, details: Record<string, unknown>) => Promise<void>
}

export function handleMutationResult(meta: AttemptMeta | undefined, error: unknown | null, deps: AttemptDeps): void {
  if (!meta?.action) return
  const attempt = explainAttempt(meta.action, error)
  deps.record(attempt)
  const denied = attempt.outcome === 'rejected' || attempt.outcome === 'filtered'
  if (denied && meta.boardId) {
    deps.logDenied(meta.boardId, meta.action, meta.details ?? {}).catch((e: unknown) => {
      console.warn('logging the denied attempt failed:', e)
    })
  }
}
