import { afterEach, describe, expect, it, vi } from 'vitest'
import { authStorageOptions, DEMO_HANDOFF_KEY, DEMO_TAB_KEY, isDemoTab, leaveDemoTab } from './storage'

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map(Object.entries(initial))
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('authStorageOptions', () => {
  it('uses defaults without a tab id', () => {
    expect(authStorageOptions(fakeStorage())).toEqual({})
  })
  it('uses the session storage and a per-tab key in a demo tab', () => {
    const s = fakeStorage({ [DEMO_TAB_KEY]: 't1' })
    const opts = authStorageOptions(s)
    expect(opts.storageKey).toBe('sb-demo-t1')
    expect(opts.storage).toBe(s)
  })
  it('uses defaults with null storage', () => {
    expect(authStorageOptions(null)).toEqual({})
  })
})

describe('demo tab state', () => {
  it('leaveDemoTab removes both keys and isDemoTab follows', () => {
    const s = fakeStorage({
      [DEMO_TAB_KEY]: 't1',
      [DEMO_HANDOFF_KEY]: '{}',
      'sb-demo-t1': '{"access_token":"a"}',
      'sb-demo-t1-user': '{}',
      other: 'x',
    })
    vi.stubGlobal('sessionStorage', s)
    expect(isDemoTab()).toBe(true)
    leaveDemoTab()
    expect(s.getItem(DEMO_TAB_KEY)).toBeNull()
    expect(s.getItem(DEMO_HANDOFF_KEY)).toBeNull()
    expect(s.getItem('sb-demo-t1')).toBeNull()
    expect(s.getItem('sb-demo-t1-user')).toBeNull()
    expect(s.getItem('other')).toBe('x')
    expect(isDemoTab()).toBe(false)
  })
})
