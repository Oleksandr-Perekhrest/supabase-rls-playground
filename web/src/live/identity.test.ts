import { describe, expect, it } from 'vitest'
import { clientId, TAB_ID } from './identity'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  }
}

describe('identity', () => {
  it('creates the client id once and keeps it in storage', () => {
    const storage = memoryStorage()
    const id = clientId(storage)
    expect(storage.getItem('live.clientId')).toBe(id)
    expect(clientId(storage)).toBe(id)
    expect(id).not.toBe(TAB_ID)
  })

  it('falls back to one id per page load when storage is missing or throws', () => {
    const blocked = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error('blocked')
      },
    } as Storage
    const id = clientId(null)
    expect(clientId(null)).toBe(id)
    expect(clientId(blocked)).toBe(id)
  })
})
