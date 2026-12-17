import { QueryObserver } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { FreshQueryClient } from './queryClient'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => (resolve = r))
  return { promise, resolve }
}

describe('FreshQueryClient', () => {
  it('a write that lands during the first load is not lost', async () => {
    const qc = new FreshQueryClient()
    const first = deferred<string[]>()
    let calls = 0
    // The first load started before the write, so its answer is stale; the next one sees the write.
    const queryFn = () => (++calls === 1 ? first.promise : Promise.resolve(['new team']))
    const observer = new QueryObserver(qc, { queryKey: ['teams'], queryFn, retry: false })
    const unsubscribe = observer.subscribe(() => undefined)
    await Promise.resolve()

    const invalidated = qc.invalidateQueries({ queryKey: ['teams'] })
    first.resolve([])
    await invalidated

    expect(qc.getQueryData(['teams'])).toEqual(['new team'])
    expect(calls).toBe(2)
    unsubscribe()
  })

  it('leaves queries that already have data to the normal refetch', async () => {
    const qc = new FreshQueryClient()
    let calls = 0
    const observer = new QueryObserver(qc, { queryKey: ['k'], queryFn: () => Promise.resolve(++calls), retry: false })
    const unsubscribe = observer.subscribe(() => undefined)
    await qc.refetchQueries({ queryKey: ['k'] })
    await qc.invalidateQueries({ queryKey: ['k'] })
    expect(qc.getQueryData(['k'])).toBe(calls)
    unsubscribe()
  })
})
