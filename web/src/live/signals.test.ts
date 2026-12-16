import { describe, expect, it } from 'vitest'
import type { LiveActor, LiveKind, LiveMessage, LivePhase, LiveTarget } from './protocol'
import {
  EMPTY,
  actorLabel,
  addingCards,
  addingColumns,
  applyMessage,
  cardTag,
  columnTag,
  deniedAnnouncements,
  expire,
  liveEntries,
  typingOn,
  uploadingOn,
  type Me,
} from './signals'

const me: Me = { userId: 'u1', clientId: 'c1', tabId: 't1' }
const actor = (over: Partial<LiveActor> = {}): LiveActor => ({
  userId: 'u2',
  name: 'Bob',
  clientId: 'cb',
  tabId: 'tb',
  ghost: false,
  ...over,
})
const msg = (
  sid: string,
  phase: LivePhase,
  kind: LiveKind,
  target: LiveTarget,
  a: Partial<LiveActor> = {},
): LiveMessage => ({ v: 1, sid, phase, kind, target, actor: actor(a) })

describe('lifecycle and expiry', () => {
  it('ignores signals from the same tab', () => {
    const s = applyMessage(EMPTY, msg('a', 'start', 'card.edit', { cardId: 'k' }, { userId: 'u1', clientId: 'c1', tabId: 't1' }), 0, me)
    expect(s).toBe(EMPTY)
  })
  it('labels actors', () => {
    expect(actorLabel(actor({ userId: 'u1', clientId: 'c1', tabId: 't2' }), me)).toBe('You · other tab')
    expect(actorLabel(actor({ userId: 'u1', clientId: 'c9', name: 'Alice' }), me)).toBe('Alice (another visitor)')
    expect(actorLabel(actor(), me)).toBe('Bob')
    expect(actorLabel(actor(), { ...me, userId: null })).toBe('Bob')
  })
  it('expires after EXPIRE_MS without a beat', () => {
    const s = applyMessage(EMPTY, msg('a', 'start', 'card.edit', { cardId: 'k' }), 1000, me)
    expect(expire(s, 1000 + 7999).size).toBe(1)
    expect(expire(s, 1000 + 8000).size).toBe(0)
  })
  it('a beat resets the expiry but not startedAt', () => {
    let s = applyMessage(EMPTY, msg('a', 'start', 'card.edit', { cardId: 'k' }), 0, me)
    s = applyMessage(s, msg('a', 'beat', 'card.edit', { cardId: 'k' }), 5000, me)
    expect(expire(s, 12000).size).toBe(1)
    expect(s.get('a')?.startedAt).toBe(0)
    expect(expire(s, 13000).size).toBe(0)
  })
  it('a beat for an unknown sid creates the signal', () => {
    const s = applyMessage(EMPTY, msg('a', 'beat', 'card.edit', { cardId: 'k' }), 10, me)
    expect(cardTag(s, 'k', me)?.text).toBe('Bob is editing')
  })
  it('end removes the signal', () => {
    let s = applyMessage(EMPTY, msg('a', 'start', 'card.edit', { cardId: 'k' }), 0, me)
    s = applyMessage(s, msg('a', 'end', 'card.edit', { cardId: 'k' }), 1, me)
    expect(s.size).toBe(0)
  })
  it('denied shows a DENIED tag that lingers 2 s', () => {
    let s = applyMessage(EMPTY, msg('a', 'start', 'card.edit', { cardId: 'k' }, { name: 'Olena' }), 0, me)
    s = applyMessage(s, msg('a', 'denied', 'card.edit', { cardId: 'k' }, { name: 'Olena' }), 100, me)
    expect(cardTag(s, 'k', me)).toEqual({ text: 'Olena: DENIED', denied: true, extra: 0 })
    expect(expire(s, 2099).size).toBe(1)
    expect(expire(s, 2100).size).toBe(0)
  })
})

describe('multi-actor', () => {
  const two = () => {
    let s = applyMessage(EMPTY, msg('a', 'start', 'card.move', { cardId: 'k' }, { name: 'Dan', userId: 'u3' }), 100, me)
    s = applyMessage(s, msg('b', 'start', 'card.edit', { cardId: 'k' }, { name: 'Olena', userId: 'u4' }), 200, me)
    return s
  }
  it('shows the latest started plus extra, stable across beats', () => {
    let s = two()
    expect(cardTag(s, 'k', me)).toEqual({ text: 'Olena is editing', denied: false, extra: 1 })
    s = applyMessage(s, msg('a', 'beat', 'card.move', { cardId: 'k' }, { name: 'Dan', userId: 'u3' }), 3000, me)
    expect(cardTag(s, 'k', me)?.text).toBe('Olena is editing')
  })
  it('keeps the other tag when the latest ends', () => {
    const s = applyMessage(two(), msg('b', 'end', 'card.edit', { cardId: 'k' }, { userId: 'u4' }), 300, me)
    expect(cardTag(s, 'k', me)).toEqual({ text: 'Dan is moving this', denied: false, extra: 0 })
  })
})

describe('feed and announcements', () => {
  const dan = { name: 'Dan', userId: 'u3' }
  const entry = (kind: LiveKind, target: LiveTarget) =>
    liveEntries(applyMessage(EMPTY, msg('s', 'start', kind, target, dan), 0, me), me, () => true)[0]?.text

  it('words each kind', () => {
    expect(entry('card.add', { columnId: 'c' })).toBe('is adding a card')
    expect(entry('card.edit', { cardId: 'k', title: 'T' })).toBe('is editing "T"')
    expect(entry('card.comment', { cardId: 'k', title: 'T' })).toBe('is typing a comment on "T"')
    expect(entry('card.move', { cardId: 'k', title: 'T' })).toBe('is moving "T"')
    expect(entry('card.upload', { cardId: 'k', title: 'T' })).toBe('is uploading a file')
    expect(entry('column.add', {})).toBe('is adding a column')
    expect(entry('column.rename', { columnId: 'c', title: 'T' })).toBe('is renaming column "T"')
    expect(entry('column.move', { columnId: 'c', title: 'T' })).toBe('is moving column "T"')
  })
  it('omits the quoted title when absent', () => {
    expect(entry('card.edit', { cardId: 'k' })).toBe('is editing')
    expect(entry('column.move', { columnId: 'c' })).toBe('is moving column')
  })
  it('lists live entries and drops vanished targets', () => {
    const s = applyMessage(EMPTY, msg('s', 'start', 'card.comment', { cardId: 'k', title: 'Fix login' }, dan), 0, me)
    expect(liveEntries(s, me, () => true)).toEqual([
      { id: 's', actorName: 'Dan', text: 'is typing a comment on "Fix login"' },
    ])
    expect(liveEntries(s, me, () => false)).toEqual([])
  })
  it('selects skeleton and dialog labels per target', () => {
    let s = applyMessage(EMPTY, msg('a', 'start', 'card.add', { columnId: 'col' }, dan), 0, me)
    s = applyMessage(s, msg('b', 'start', 'column.add', {}, dan), 1, me)
    s = applyMessage(s, msg('c', 'start', 'card.comment', { cardId: 'k' }, dan), 2, me)
    s = applyMessage(s, msg('d', 'start', 'card.upload', { cardId: 'k' }, dan), 3, me)
    expect(addingCards(s, 'col', me)).toEqual(['Dan'])
    expect(addingCards(s, 'other', me)).toEqual([])
    expect(addingColumns(s, me)).toEqual(['Dan'])
    expect(typingOn(s, 'k', me)).toEqual(['Dan'])
    expect(uploadingOn(s, 'k', me)).toEqual(['Dan'])
    expect(uploadingOn(s, 'x', me)).toEqual([])
  })
  it('tags renamed and moved columns', () => {
    const s = applyMessage(EMPTY, msg('a', 'start', 'column.rename', { columnId: 'col' }, dan), 0, me)
    expect(columnTag(s, 'col', me)?.text).toBe('Dan is renaming')
    expect(columnTag(s, 'x', me)).toBeNull()
  })
  it('announces a denial once, on the transition', () => {
    const olena = { name: 'Olena', userId: 'u4' }
    const started = applyMessage(EMPTY, msg('a', 'start', 'card.edit', { cardId: 'k' }, olena), 0, me)
    const denied = applyMessage(started, msg('a', 'denied', 'card.edit', { cardId: 'k' }, olena), 1, me)
    expect(deniedAnnouncements(started, denied, me)).toEqual(["Olena's edit was denied by RLS"])
    expect(deniedAnnouncements(denied, denied, me)).toEqual([])
    const moved = applyMessage(EMPTY, msg('m', 'denied', 'card.move', { cardId: 'k' }, olena), 0, me)
    expect(deniedAnnouncements(EMPTY, moved, me)).toEqual(["Olena's move was denied by RLS"])
  })
})
