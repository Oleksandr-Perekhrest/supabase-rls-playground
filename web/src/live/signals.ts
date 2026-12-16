import type { LiveEntry } from '../boards/departures'
import {
  DENIED_LINGER_MS,
  EXPIRE_MS,
  VERB,
  type LiveActor,
  type LiveKind,
  type LiveMessage,
  type LiveTarget,
} from './protocol'

export type Me = { userId: string | null; clientId: string; tabId: string }
// startedAt: first message seen for the sid; at: last message
export type Signal = LiveMessage & { startedAt: number; at: number; deniedAt: number | null }
export type SignalState = ReadonlyMap<string, Signal>
export const EMPTY: SignalState = new Map()

export function applyMessage(s: SignalState, m: LiveMessage, now: number, me: Me): SignalState {
  if (m.actor.tabId === me.tabId) return s
  if (m.phase === 'end') {
    if (!s.has(m.sid)) return s
    const next = new Map(s)
    next.delete(m.sid)
    return next
  }
  const prev = s.get(m.sid)
  const next = new Map(s)
  next.set(m.sid, {
    ...m,
    startedAt: prev?.startedAt ?? now,
    at: now,
    deniedAt: m.phase === 'denied' ? now : (prev?.deniedAt ?? null),
  })
  return next
}

export function expire(s: SignalState, now: number): SignalState {
  let next: Map<string, Signal> | null = null
  for (const [sid, sig] of s) {
    const dead = sig.deniedAt !== null ? now - sig.deniedAt >= DENIED_LINGER_MS : now - sig.at >= EXPIRE_MS
    if (!dead) continue
    next ??= new Map(s)
    next.delete(sid)
  }
  return next ?? s
}

export function actorLabel(a: LiveActor, me: Me): string {
  if (me.userId !== null && a.userId === me.userId) {
    return a.clientId === me.clientId ? 'You · other tab' : `${a.name} (another visitor)`
  }
  return a.name
}

export type Tag = { text: string; denied: boolean; extra: number }

function byStart(a: Signal, b: Signal): number {
  return a.startedAt - b.startedAt
}

function tagFor(matches: Signal[], me: Me): Tag | null {
  if (matches.length === 0) return null
  const latest = matches.reduce((best, sig) => (sig.startedAt >= best.startedAt ? sig : best))
  const label = actorLabel(latest.actor, me)
  const denied = latest.deniedAt !== null
  return {
    text: denied ? `${label}: DENIED` : `${label} is ${VERB[latest.kind]}`,
    denied,
    extra: matches.length - 1,
  }
}

export function cardTag(s: SignalState, cardId: string, me: Me): Tag | null {
  const matches = [...s.values()].filter(
    (x) => x.kind.startsWith('card.') && x.kind !== 'card.add' && x.target.cardId === cardId,
  )
  return tagFor(matches, me)
}

export function columnTag(s: SignalState, columnId: string, me: Me): Tag | null {
  const matches = [...s.values()].filter(
    (x) => (x.kind === 'column.rename' || x.kind === 'column.move') && x.target.columnId === columnId,
  )
  return tagFor(matches, me)
}

function labels(s: SignalState, me: Me, pick: (x: Signal) => boolean): string[] {
  return [...s.values()]
    .filter((x) => x.deniedAt === null && pick(x))
    .sort(byStart)
    .map((x) => actorLabel(x.actor, me))
}

export function addingCards(s: SignalState, columnId: string, me: Me): string[] {
  return labels(s, me, (x) => x.kind === 'card.add' && x.target.columnId === columnId)
}

export function addingColumns(s: SignalState, me: Me): string[] {
  return labels(s, me, (x) => x.kind === 'column.add')
}

export function typingOn(s: SignalState, cardId: string, me: Me): string[] {
  return labels(s, me, (x) => x.kind === 'card.comment' && x.target.cardId === cardId)
}

export function uploadingOn(s: SignalState, cardId: string, me: Me): string[] {
  return labels(s, me, (x) => x.kind === 'card.upload' && x.target.cardId === cardId)
}

function entryText(kind: LiveKind, title: string | undefined): string {
  const q = title ? ` "${title}"` : ''
  switch (kind) {
    case 'card.add':
      return 'is adding a card'
    case 'card.edit':
      return `is editing${q}`
    case 'card.comment':
      return `is typing a comment${title ? ` on "${title}"` : ''}`
    case 'card.move':
      return `is moving${q}`
    case 'card.upload':
      return 'is uploading a file'
    case 'column.add':
      return 'is adding a column'
    case 'column.rename':
      return `is renaming column${q}`
    case 'column.move':
      return `is moving column${q}`
  }
}

export function liveEntries(s: SignalState, me: Me, exists: (t: LiveTarget) => boolean): LiveEntry[] {
  return [...s.values()]
    .filter((x) => x.deniedAt === null && exists(x.target))
    .sort(byStart)
    .map((x) => ({ id: x.sid, actorName: actorLabel(x.actor, me), text: entryText(x.kind, x.target.title) }))
}

export function deniedAnnouncements(prev: SignalState, next: SignalState, me: Me): string[] {
  const out: string[] = []
  for (const [sid, sig] of next) {
    if (sig.deniedAt === null || prev.get(sid)?.deniedAt != null) continue
    const what = sig.kind === 'card.move' || sig.kind === 'column.move' ? 'move' : 'edit'
    out.push(`${actorLabel(sig.actor, me)}'s ${what} was denied by RLS`)
  }
  return out
}
