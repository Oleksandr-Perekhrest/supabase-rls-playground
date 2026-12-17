import { QueryClient, type InvalidateOptions, type InvalidateQueryFilters, type QueryKey } from '@tanstack/react-query'

/**
 * TanStack Query only cancels an in-flight fetch on invalidation when the query already has data.
 * A first load that started before a write (e.g. the team list right after sign-up, then Create
 * team) is reused as is, so its stale answer wins and the new row never shows. This client cancels
 * such data-less in-flight fetches first, so the refetch that follows sees the write.
 */
export class FreshQueryClient extends QueryClient {
  override async invalidateQueries<TTaggedQueryKey extends QueryKey = QueryKey>(
    filters?: InvalidateQueryFilters<TTaggedQueryKey>,
    options?: InvalidateOptions,
  ): Promise<void> {
    await this.cancelQueries({
      ...filters,
      predicate: (query) =>
        query.state.data === undefined &&
        query.state.fetchStatus === 'fetching' &&
        (filters?.predicate?.(query) ?? true),
    } as InvalidateQueryFilters<TTaggedQueryKey>)
    return super.invalidateQueries(filters, options)
  }
}
