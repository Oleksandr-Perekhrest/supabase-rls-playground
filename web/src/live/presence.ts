import { MAX_AVATARS } from './protocol'
import type { Me } from './signals'

export type PresenceMeta = { userId: string; name: string; clientId: string }
export type Avatar = { key: string; name: string; count: number; self: boolean; ghost: boolean }

export function presenceAvatars(
  state: Record<string, PresenceMeta[]>,
  ghosts: string[],
  me: Me,
): { shown: Avatar[]; more: number } {
  const byUser = new Map<string, { name: string; clients: Set<string> }>()
  for (const metas of Object.values(state)) {
    for (const m of metas) {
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
  return { shown: all.slice(0, MAX_AVATARS), more: Math.max(0, all.length - MAX_AVATARS) }
}
