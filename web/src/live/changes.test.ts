import { describe, expect, it } from 'vitest'
import type { Card, Column } from '../boards/moves'
import { remoteChanges, remoteColumnChanges } from './changes'

function card(id: string, over: Partial<Card> = {}): Card {
  return {
    id,
    column_id: 'c1',
    title: `Card ${id}`,
    description: '',
    position: 1,
    assignee_id: null,
    created_by: 'u1',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}
const column = (id: string, position: number): Column => ({ id, name: `Col ${id}`, position })
const none = new Set<string>()

describe('remoteChanges', () => {
  const prev = [card('a'), card('b', { position: 2 })]

  it('reports a card that changed column as moved', () => {
    expect(remoteChanges(prev, [card('a', { column_id: 'c2' }), prev[1]!], none)).toEqual([{ id: 'a', kind: 'moved' }])
  })
  it('reports a position change in the same column as moved', () => {
    expect(remoteChanges(prev, [card('a', { position: 3 }), prev[1]!], none)).toEqual([{ id: 'a', kind: 'moved' }])
  })
  it('reports a new id as created', () => {
    expect(remoteChanges(prev, [...prev, card('c', { position: 3 })], none)).toEqual([{ id: 'c', kind: 'created' }])
  })
  it('reports a missing id as deleted', () => {
    expect(remoteChanges(prev, [prev[0]!], none)).toEqual([{ id: 'b', kind: 'deleted' }])
  })
  it('reports a title change as retitled', () => {
    expect(remoteChanges(prev, [card('a', { title: 'New' }), prev[1]!], none)).toEqual([{ id: 'a', kind: 'retitled' }])
  })
  it('skips own ids', () => {
    const next = [card('a', { column_id: 'c2' }), card('c', { position: 3 })]
    expect(remoteChanges(prev, next, new Set(['a', 'b', 'c']))).toEqual([])
  })
  it('gives nothing for an unchanged list', () => {
    expect(remoteChanges(prev, [...prev], none)).toEqual([])
  })
  it('never animates the first load', () => {
    expect(remoteChanges([], prev, none)).toEqual([])
  })
})

describe('remoteColumnChanges', () => {
  const prev = [column('x', 1), column('y', 2)]

  it('reports a position change as moved', () => {
    expect(remoteColumnChanges(prev, [column('x', 3), prev[1]!], none)).toEqual([{ id: 'x', kind: 'moved' }])
  })
  it('reports a missing id as deleted', () => {
    expect(remoteColumnChanges(prev, [prev[0]!], none)).toEqual([{ id: 'y', kind: 'deleted' }])
  })
  it('skips own ids', () => {
    expect(remoteColumnChanges(prev, [column('x', 3)], new Set(['x', 'y']))).toEqual([])
  })
  it('never animates the first load', () => {
    expect(remoteColumnChanges([], prev, none)).toEqual([])
  })
})
