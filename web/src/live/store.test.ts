import { describe, expect, it } from 'vitest'
import { TAB_ID } from './identity'
import { EXPIRE_MS, type LiveMessage } from './protocol'
import { EMPTY } from './signals'
import { liveStore } from './store'

const msg = (sid: string, tabId: string): LiveMessage => ({
  v: 1,
  sid,
  phase: 'start',
  kind: 'card.edit',
  target: { cardId: 'k' },
  actor: { userId: 'u2', name: 'Bob', clientId: 'cb', tabId, ghost: false },
})

describe('liveStore', () => {
  it('is one store per board, shared by every caller', () => {
    expect(liveStore('b1')).toBe(liveStore('b1'))
    expect(liveStore('b1')).not.toBe(liveStore('b2'))
  })

  it('dispatches, expires and clears, notifying subscribers only on change', () => {
    const store = liveStore('b3')
    let calls = 0
    const off = store.subscribe(() => calls++)
    store.dispatch(msg('own', TAB_ID), 0)
    expect(store.get()).toBe(EMPTY)
    expect(calls).toBe(0)
    store.dispatch(msg('a', 'other-tab'), 0)
    expect([...store.get().keys()]).toEqual(['a'])
    store.tick(EXPIRE_MS - 1)
    expect(calls).toBe(1)
    store.tick(EXPIRE_MS)
    expect(store.get().size).toBe(0)
    store.dispatch(msg('b', 'other-tab'), 0)
    store.clear()
    expect(store.get()).toBe(EMPTY)
    expect(calls).toBe(4)
    off()
    store.dispatch(msg('c', 'other-tab'), 0)
    expect(calls).toBe(4)
  })
})
