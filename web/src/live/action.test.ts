import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLiveAction } from './action'

let n = 0
let visible = true
const send = vi.fn()
const make = (opts?: { idleMs?: number }) =>
  createLiveAction({ send, newId: () => `sid${++n}`, isVisible: () => visible }, 'card.comment', opts)
const phases = () => send.mock.calls.map((c) => [c[0].sid, c[0].phase])

beforeEach(() => {
  vi.useFakeTimers()
  send.mockClear()
  n = 0
  visible = true
})
afterEach(() => vi.useRealTimers())

describe('createLiveAction', () => {
  it('sends start once, even when started again with the same target', () => {
    const a = make()
    a.start({ cardId: 'k' })
    a.start({ cardId: 'k' })
    expect(phases()).toEqual([['sid1', 'start']])
    expect(a.active).toBe(true)
  })
  it('beats every 3000 ms while visible and not while hidden', () => {
    const a = make()
    a.start({ cardId: 'k' })
    vi.advanceTimersByTime(3000)
    expect(phases()).toEqual([['sid1', 'start'], ['sid1', 'beat']])
    visible = false
    vi.advanceTimersByTime(6000)
    expect(send).toHaveBeenCalledTimes(2)
    visible = true
    vi.advanceTimersByTime(3000)
    expect(send).toHaveBeenCalledTimes(3)
  })
  it('ends once and stops beating', () => {
    const a = make()
    a.start({ cardId: 'k' })
    a.end()
    a.end()
    expect(phases()).toEqual([['sid1', 'start'], ['sid1', 'end']])
    vi.advanceTimersByTime(10000)
    expect(send).toHaveBeenCalledTimes(2)
    expect(a.active).toBe(false)
  })
  it('touch starts, and idleMs without a touch ends', () => {
    const a = make({ idleMs: 5000 })
    a.start({ cardId: 'k' })
    a.end()
    send.mockClear()
    a.touch()
    expect(phases()).toEqual([['sid2', 'start']])
    vi.advanceTimersByTime(4000)
    a.touch()
    vi.advanceTimersByTime(4999)
    expect(a.active).toBe(true)
    vi.advanceTimersByTime(1)
    expect(a.active).toBe(false)
    expect(phases().at(-1)).toEqual(['sid2', 'end'])
  })
  it('touch before any start does nothing', () => {
    const a = make({ idleMs: 5000 })
    a.touch()
    expect(send).not.toHaveBeenCalled()
  })
  it('a new target ends the old sid first', () => {
    const a = make()
    a.start({ cardId: 'k1' })
    a.start({ cardId: 'k2' })
    expect(phases()).toEqual([['sid1', 'start'], ['sid1', 'end'], ['sid2', 'start']])
  })
  it('dispose while active sends end; inactive is silent', () => {
    const a = make()
    a.start({ cardId: 'k' })
    a.dispose()
    expect(phases().at(-1)).toEqual(['sid1', 'end'])
    send.mockClear()
    a.dispose()
    expect(send).not.toHaveBeenCalled()
  })
})
