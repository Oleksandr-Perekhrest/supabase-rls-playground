import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The unit env is plain node (no DOM, no testing library), so React's two hooks are replaced by a
// minimal harness: useState keeps one cell, useEffect records its callback for the test to run.
const h = vi.hoisted(() => ({
  state: undefined as unknown,
  effect: undefined as undefined | (() => void | (() => void)),
  deps: undefined as undefined | unknown[],
}))
vi.mock('react', () => ({
  useState: (init: () => unknown) => {
    if (h.state === undefined) h.state = init()
    return [h.state, (v: unknown) => (h.state = v)]
  },
  useEffect: (fn: () => void | (() => void), deps: unknown[]) => {
    h.effect = fn
    h.deps = deps
  },
}))

import { useNow } from './useNow'

describe('useNow', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'))
    h.state = undefined
    h.effect = undefined
  })
  afterEach(() => vi.useRealTimers())

  it('starts at the current time and moves on after 30 seconds', () => {
    const first = useNow()
    expect(first.toISOString()).toBe('2026-01-01T10:00:00.000Z')
    h.effect!()
    vi.advanceTimersByTime(29_999)
    expect(h.state).toBe(first)
    vi.advanceTimersByTime(1)
    expect((h.state as Date).toISOString()).toBe('2026-01-01T10:00:30.000Z')
  })

  it('respects a custom interval', () => {
    useNow(5_000)
    expect(h.deps).toEqual([5_000])
    h.effect!()
    vi.advanceTimersByTime(5_000)
    expect((h.state as Date).toISOString()).toBe('2026-01-01T10:00:05.000Z')
  })

  it('stops ticking on unmount', () => {
    useNow()
    const cleanup = h.effect!() as () => void
    cleanup()
    expect(vi.getTimerCount()).toBe(0)
    const before = h.state
    vi.advanceTimersByTime(60_000)
    expect(h.state).toBe(before)
  })
})
