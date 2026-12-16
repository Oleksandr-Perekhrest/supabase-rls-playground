import { describe, expect, it } from 'vitest'
import { boardTopic, parseLiveMessage } from './protocol'

const actor = { userId: 'u1', name: 'Dan', clientId: 'c1', tabId: 't1', ghost: false }
const valid = {
  v: 1,
  sid: 's1',
  phase: 'start',
  kind: 'card.comment',
  target: { cardId: 'k1', title: 'Fix login' },
  actor,
}

describe('parseLiveMessage', () => {
  it('accepts a valid card.comment start', () => {
    expect(parseLiveMessage(valid)).toEqual(valid)
  })
  it('rejects a wrong version', () => {
    expect(parseLiveMessage({ ...valid, v: 2 })).toBeNull()
  })
  it('rejects an unknown kind or phase', () => {
    expect(parseLiveMessage({ ...valid, kind: 'card.delete' })).toBeNull()
    expect(parseLiveMessage({ ...valid, phase: 'pause' })).toBeNull()
  })
  it('rejects a card.move without cardId', () => {
    expect(parseLiveMessage({ ...valid, kind: 'card.move', target: {} })).toBeNull()
  })
  it('requires columnId for card.add, column.rename and column.move', () => {
    expect(parseLiveMessage({ ...valid, kind: 'card.add', target: {} })).toBeNull()
    expect(parseLiveMessage({ ...valid, kind: 'card.add', target: { columnId: 'c' } })).not.toBeNull()
    expect(parseLiveMessage({ ...valid, kind: 'column.rename', target: {} })).toBeNull()
    expect(parseLiveMessage({ ...valid, kind: 'column.move', target: {} })).toBeNull()
    expect(parseLiveMessage({ ...valid, kind: 'column.add', target: {} })).not.toBeNull()
  })
  it('rejects a 201-character name', () => {
    expect(parseLiveMessage({ ...valid, actor: { ...actor, name: 'x'.repeat(201) } })).toBeNull()
    expect(parseLiveMessage({ ...valid, actor: { ...actor, name: 'x'.repeat(200) } })).not.toBeNull()
  })
  it('rejects null, arrays and malformed actors', () => {
    expect(parseLiveMessage(null)).toBeNull()
    expect(parseLiveMessage([])).toBeNull()
    expect(parseLiveMessage({ ...valid, actor: null })).toBeNull()
    expect(parseLiveMessage({ ...valid, actor: { ...actor, ghost: 'no' } })).toBeNull()
  })
})

describe('boardTopic', () => {
  it('prefixes the board id', () => {
    expect(boardTopic('x')).toBe('board:x')
  })
})
