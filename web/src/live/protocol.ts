export const LIVE_EVENT = 'live'
export const HEARTBEAT_MS = 3000
export const EXPIRE_MS = 8000
export const COMMENT_IDLE_MS = 5000
export const DENIED_LINGER_MS = 2000
export const MAX_AVATARS = 5

const KINDS = [
  'card.add',
  'card.edit',
  'card.comment',
  'card.move',
  'card.upload',
  'column.add',
  'column.rename',
  'column.move',
] as const
const PHASES = ['start', 'beat', 'end', 'denied'] as const

export type LiveKind = (typeof KINDS)[number]
export type LivePhase = (typeof PHASES)[number]
export type LiveActor = { userId: string; name: string; clientId: string; tabId: string; ghost: boolean }
export type LiveTarget = { cardId?: string; columnId?: string; title?: string }
export type LiveMessage = {
  v: 1
  sid: string
  phase: LivePhase
  kind: LiveKind
  target: LiveTarget
  actor: LiveActor
}

export const VERB: Record<LiveKind, string> = {
  'card.add': 'adding a card',
  'card.edit': 'editing',
  'card.comment': 'typing a comment',
  'card.move': 'moving this',
  'card.upload': 'uploading a file',
  'column.add': 'adding a column',
  'column.rename': 'renaming',
  'column.move': 'moving this column',
}

export function boardTopic(boardId: string): string {
  return `board:${boardId}`
}

const MAX_LEN = 200

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function shortString(v: unknown): v is string {
  return typeof v === 'string' && v.length <= MAX_LEN
}

function optionalString(v: unknown): boolean {
  return v === undefined || shortString(v)
}

export function parseLiveMessage(raw: unknown): LiveMessage | null {
  if (!isObject(raw) || raw.v !== 1) return null
  const { sid, phase, kind, target, actor } = raw
  if (!shortString(sid)) return null
  if (!PHASES.includes(phase as LivePhase)) return null
  if (!KINDS.includes(kind as LiveKind)) return null
  if (!isObject(target) || !isObject(actor)) return null
  if (!optionalString(target.cardId) || !optionalString(target.columnId) || !optionalString(target.title)) return null
  if (
    !shortString(actor.userId) ||
    !shortString(actor.name) ||
    !shortString(actor.clientId) ||
    !shortString(actor.tabId) ||
    typeof actor.ghost !== 'boolean'
  ) {
    return null
  }
  const k = kind as LiveKind
  if (k.startsWith('card.') && k !== 'card.add' && !target.cardId) return null
  if ((k === 'column.rename' || k === 'column.move' || k === 'card.add') && !target.columnId) return null
  return {
    v: 1,
    sid,
    phase: phase as LivePhase,
    kind: k,
    target: target as LiveTarget,
    actor: actor as LiveActor,
  }
}
