import { MutationCache, type QueryClient } from '@tanstack/react-query'
import type { Json } from '../lib/database.types'
import { supabase } from '../lib/supabase'
import { recordAttempt } from './attempts'
import { handleMutationResult, type AttemptDeps, type AttemptMeta } from './attemptResult'

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: AttemptMeta
  }
}

function realDeps(getClient: () => QueryClient | undefined): AttemptDeps {
  return {
  record: recordAttempt,
  async logDenied(boardId, action, details) {
    const { error } = await supabase.rpc('log_denied_attempt', {
      p_board_id: boardId,
      p_action: action,
      p_details: details as Json,
    })
    // A non-member's attempt can't be logged; that is expected.
    if (error) console.warn('log_denied_attempt failed:', error.message)
    await getClient()?.invalidateQueries({ queryKey: ['activity', boardId] })
  },
  }
}

// getClient is lazy: the QueryClient is built from this cache, so it doesn't exist yet here.
export function createMutationCache(getClient: () => QueryClient | undefined = () => undefined): MutationCache {
  const deps = realDeps(getClient)
  return new MutationCache({
    onSuccess: (_data, _vars, _ctx, mutation) => handleMutationResult(mutation.meta, null, deps),
    onError: (error, _vars, _ctx, mutation) => handleMutationResult(mutation.meta, error, deps),
  })
}
