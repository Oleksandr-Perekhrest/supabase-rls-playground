// Pure diff of two board snapshots into the changes worth animating. Must not import React,
// lib/supabase.ts or demo/*: unit tests run in node.
import type { Card, Column } from '../boards/moves'

export type CardChange = { id: string; kind: 'moved' | 'created' | 'retitled' | 'deleted' }
export type ColumnChange = { id: string; kind: 'moved' | 'deleted' }

/**
 * What changed between two card lists, leaving out ids in `own` (this tab's own actions).
 * An empty `prev` is the first load, which never animates.
 */
export function remoteChanges(prev: Card[], next: Card[], own: ReadonlySet<string>): CardChange[] {
  if (prev.length === 0) return []
  const before = new Map(prev.map((c) => [c.id, c]))
  const out: CardChange[] = []
  for (const c of next) {
    if (own.has(c.id)) continue
    const old = before.get(c.id)
    if (!old) out.push({ id: c.id, kind: 'created' })
    else if (old.column_id !== c.column_id || old.position !== c.position) out.push({ id: c.id, kind: 'moved' })
    else if (old.title !== c.title) out.push({ id: c.id, kind: 'retitled' })
  }
  const after = new Set(next.map((c) => c.id))
  for (const c of prev) if (!after.has(c.id) && !own.has(c.id)) out.push({ id: c.id, kind: 'deleted' })
  return out
}

/** Same for columns: a position change is moved, a missing id is deleted. */
export function remoteColumnChanges(prev: Column[], next: Column[], own: ReadonlySet<string>): ColumnChange[] {
  if (prev.length === 0) return []
  const before = new Map(prev.map((c) => [c.id, c]))
  const out: ColumnChange[] = []
  for (const c of next) {
    if (own.has(c.id)) continue
    const old = before.get(c.id)
    if (old && old.position !== c.position) out.push({ id: c.id, kind: 'moved' })
  }
  const after = new Set(next.map((c) => c.id))
  for (const c of prev) if (!after.has(c.id) && !own.has(c.id)) out.push({ id: c.id, kind: 'deleted' })
  return out
}
