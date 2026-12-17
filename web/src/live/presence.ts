import { MAX_AVATARS } from './protocol'
import type { Me } from './signals'

export type PresenceMeta = { userId: string; name: string; clientId: string }
export type Avatar = { key: string; name: string; count: number; self: boolean; ghost: boolean }

const MAX_LEN = 200

function shortString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= MAX_LEN
}

// Presence comes from other clients: any team member can track arbitrary JSON, so check it.
export function parsePresenceMeta(raw: unknown): PresenceMeta | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const { userId, name, clientId } = raw as Record<string, unknown>
  if (!shortString(userId) || !shortString(name) || !shortString(clientId)) return null
  return { userId, name, clientId }
}

/**
 * How many presence chips fit on one line `width` px wide, with `gap` px between them. When not all fit,
 * one slot goes to the "…" button that shows the rest, so the answer leaves room for it.
 */
export function fitChips(total: number, width: number, chip: number, gap: number): number {
  const step = chip + gap
  if (total * step - gap <= width) return total
  return Math.max(0, Math.floor((width - chip) / step))
}

// Distinct valid users other than me, plus the ghosts.
export function othersCount(state: Record<string, unknown>, ghosts: string[], me: Me): number {
  const users = new Set<string>()
  for (const metas of Object.values(state)) {
    if (!Array.isArray(metas)) continue
    for (const raw of metas) {
      const m = parsePresenceMeta(raw)
      if (m && m.userId !== me.userId) users.add(m.userId)
    }
  }
  return users.size + ghosts.length
}

export function presenceAvatars(
  state: Record<string, unknown>,
  ghosts: string[],
  me: Me,
  max: number = MAX_AVATARS,
): { shown: Avatar[]; more: number } {
  const byUser = new Map<string, { name: string; clients: Set<string> }>()
  for (const metas of Object.values(state)) {
    if (!Array.isArray(metas)) continue
    for (const raw of metas) {
      const m = parsePresenceMeta(raw)
      if (!m) continue
      const entry = byUser.get(m.userId) ?? { name: m.name, clients: new Set<string>() }
      entry.clients.add(m.clientId)
      byUser.set(m.userId, entry)
    }
  }
  const people: Avatar[] = [...byUser].map(([userId, e]) => ({
    key: userId,
    name: e.name,
    count: e.clients.size,
    self: me.userId !== null && userId === me.userId,
    ghost: false,
  }))
  people.sort((a, b) => Number(b.self) - Number(a.self) || a.name.localeCompare(b.name))
  const ghostAvatars: Avatar[] = ghosts.map((name) => ({
    key: `ghost:${name}`,
    name,
    count: 1,
    self: false,
    ghost: true,
  }))
  const all = [...people, ...ghostAvatars]
  return { shown: all.slice(0, max), more: Math.max(0, all.length - max) }
}

// Row and chip name, shared by the rail list and the public header row.
export const avatarLabel = (a: Avatar) =>
  a.self ? 'You' : a.ghost ? `${a.name} (ghost)` : a.count > 1 ? `${a.name} ×${a.count}` : a.name

export const CHIP_PX = 32 // PresenceChip is size-8

export const chipBorder = (a: { self: boolean; ghost: boolean }) =>
  a.self ? 'border-live' : a.ghost ? 'border-dashed border-line' : 'border-line'
