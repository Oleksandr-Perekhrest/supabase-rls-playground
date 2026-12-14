// Turns Supabase results into either data or an RlsError, so the UI never reports a write
// that RLS silently filtered as a success. Unit-tested: imports only types (never supabase.ts).
import type { PostgrestError } from '@supabase/supabase-js'

export type RlsErrorKind = 'rejected' | 'filtered' | 'guard'

export class RlsError extends Error {
  kind: RlsErrorKind
  code: string | null

  constructor(kind: RlsErrorKind, code: string | null, message: string) {
    super(message)
    this.name = 'RlsError'
    this.kind = kind
    this.code = code
  }
}

const GUARD_PREFIXES = ['demo_guard:', 'last_owner:', 'board_visibility:']

function toError(error: PostgrestError): Error {
  // Guards are classified by message prefix, whatever the code: board_visibility raises 42501.
  if (GUARD_PREFIXES.some((p) => error.message.startsWith(p))) {
    return new RlsError('guard', error.code, error.message)
  }
  if (error.code === '42501') return new RlsError('rejected', error.code, error.message)
  return new Error(error.message)
}

/** Storage errors carry no code: an RLS denial is recognised by its message. */
export function fromStorageError(e: { message: string }): Error {
  return /row-level security/i.test(e.message)
    ? new RlsError('rejected', '42501', e.message)
    : new Error(e.message)
}

/** For writes chained with `.select()`: 0 rows back means RLS filtered the row out. */
export function expectRows<T>(res: { data: T[] | null; error: PostgrestError | null }): T[] {
  if (res.error) throw toError(res.error)
  if (!res.data || res.data.length === 0) throw new RlsError('filtered', null, 'No rows affected')
  return res.data
}

/** For RPC calls: same error mapping, but an empty result is a valid answer. */
export function expectRpc<T>(res: { data: T | null; error: PostgrestError | null }): T {
  if (res.error) throw toError(res.error)
  return res.data as T
}

export function describeError(e: unknown): string {
  if (e instanceof RlsError) {
    switch (e.kind) {
      case 'filtered':
        return "Filtered out by RLS: you can't see or change this row."
      case 'rejected':
        return `Rejected by RLS (42501): ${e.message}`
      case 'guard':
        return e.message.replace(/^[a-z_]+:\s*/, '')
    }
  }
  if (e instanceof Error) return e.message
  return String(e)
}
