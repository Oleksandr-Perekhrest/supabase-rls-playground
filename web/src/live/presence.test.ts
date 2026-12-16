import { describe, expect, it } from 'vitest'
import { presenceAvatars, type PresenceMeta } from './presence'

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
