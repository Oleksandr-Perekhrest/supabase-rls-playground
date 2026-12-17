import { describe, expect, it } from 'vitest'
import { fitChips, othersCount, parsePresenceMeta, presenceAvatars, type PresenceMeta } from './presence'

const me = { userId: 'u1', clientId: 'c1', tabId: 't1' }
const meta = (userId: string, name: string, clientId: string): PresenceMeta => ({ userId, name, clientId })

describe('presenceAvatars', () => {
  it('groups metas by user and counts distinct clients', () => {
    const { shown } = presenceAvatars(
      { k1: [meta('u2', 'Bob', 'a')], k2: [meta('u2', 'Bob', 'b'), meta('u2', 'Bob', 'b')] },
      [],
      me,
    )
    expect(shown).toHaveLength(1)
    expect(shown[0]).toMatchObject({ name: 'Bob', count: 2 })
  })
  it('sorts self first', () => {
    const { shown } = presenceAvatars(
      { k1: [meta('u2', 'Bob', 'a')], k2: [meta('u1', 'Zed', 'c1')] },
      [],
      me,
    )
    expect(shown[0]).toMatchObject({ name: 'Zed', self: true })
    expect(shown[1]).toMatchObject({ name: 'Bob', self: false })
  })
  it('appends ghosts', () => {
    const { shown } = presenceAvatars({ k1: [meta('u2', 'Bob', 'a')] }, ['Dan', 'Olena'], me)
    expect(shown.map((a) => [a.name, a.ghost])).toEqual([
      ['Bob', false],
      ['Dan', true],
      ['Olena', true],
    ])
  })
  it('caps at five and reports the rest', () => {
    const state = Object.fromEntries(
      Array.from({ length: 7 }, (_, i) => [`k${i}`, [meta(`u${i + 2}`, `P${i}`, `c${i}`)]]),
    )
    const { shown, more } = presenceAvatars(state, [], me)
    expect(shown).toHaveLength(5)
    expect(more).toBe(2)
  })
})

describe('presenceAvatars with no cap', () => {
  it('shows everyone when the max is Infinity', () => {
    const state = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [`k${i}`, [meta(`u${i + 2}`, `P${i}`, `c${i}`)]]),
    )
    const { shown, more } = presenceAvatars(state, [], me, Infinity)
    expect(shown).toHaveLength(10)
    expect(more).toBe(0)
  })
})

describe('fitChips', () => {
  // 32px chips with a 4px gap: n chips take 36n - 4 px.
  it('fits everyone when the line is wide enough, exactly at the edge too', () => {
    expect(fitChips(5, 300, 32, 4)).toBe(5)
    expect(fitChips(5, 176, 32, 4)).toBe(5)
  })
  it('keeps one slot for the "…" button when not all fit', () => {
    // 175px: 5 chips need 176. With the button (32px), 3 chips fit: 3 * 36 + 32 = 140; 4 would need 176.
    expect(fitChips(5, 175, 32, 4)).toBe(3)
  })
  it('never goes below zero on a very narrow line', () => {
    expect(fitChips(5, 10, 32, 4)).toBe(0)
  })
  it('is zero for no one', () => {
    expect(fitChips(0, 300, 32, 4)).toBe(0)
  })
})

describe('othersCount', () => {
  it('excludes my own userId, even from another clientId', () => {
    expect(othersCount({ k1: [meta('u1', 'Me', 'c9')], k2: [meta('u2', 'Bob', 'a')] }, [], me)).toBe(1)
  })
  it('counts each other user once', () => {
    expect(othersCount({ k1: [meta('u2', 'Bob', 'a')], k2: [meta('u2', 'Bob', 'b')] }, [], me)).toBe(1)
  })
  it('adds the ghosts', () => {
    expect(othersCount({ k1: [meta('u2', 'Bob', 'a')] }, ['Dan', 'Olena'], me)).toBe(3)
  })
  it('ignores invalid entries', () => {
    const state = { bad: [{}, null, 'junk'], notArray: 'nope', ok: [meta('u2', 'Bob', 'a')] } as unknown as Record<string, unknown>
    expect(othersCount(state, [], me)).toBe(1)
  })
})

describe('presenceAvatars with untrusted presence', () => {
  it('drops entries that are not valid metas instead of crashing', () => {
    const state = {
      ok: [meta('u2', 'Bob', 'a')],
      bad: [{ userId: 'x', name: 123 }, {}, null, 'junk', { userId: 'u3', name: '', clientId: 'z' }],
      long: [meta('u4', 'x'.repeat(201), 'q')],
      notArray: 'nope',
    } as unknown as Record<string, unknown>
    const { shown } = presenceAvatars(state, [], me)
    expect(shown.map((a) => a.name)).toEqual(['Bob'])
  })
})

describe('parsePresenceMeta', () => {
  it('accepts a valid meta and keeps only the known keys', () => {
    expect(parsePresenceMeta({ userId: 'u2', name: 'Bob', clientId: 'a', presence_ref: 'r' })).toEqual({
      userId: 'u2',
      name: 'Bob',
      clientId: 'a',
    })
  })
  it('rejects wrong types, empty strings and over-long strings', () => {
    expect(parsePresenceMeta({ userId: 'u2', name: 1, clientId: 'a' })).toBeNull()
    expect(parsePresenceMeta({ userId: '', name: 'Bob', clientId: 'a' })).toBeNull()
    expect(parsePresenceMeta({ userId: 'u2', name: 'Bob', clientId: 'x'.repeat(201) })).toBeNull()
    expect(parsePresenceMeta(null)).toBeNull()
    expect(parsePresenceMeta([])).toBeNull()
  })
})
