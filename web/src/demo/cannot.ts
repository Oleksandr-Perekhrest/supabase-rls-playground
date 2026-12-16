// Pure: the one-line "you cannot" summary for the RLS panel. Display only; RLS decides for real.
import type { Action } from '../lib/permissions'
import type { Role } from '../lib/types'
import { capabilityRows } from './capabilities'

export const CANNOT_GROUPS: { id: string; actions: Action[]; phrase: string; ownPhrase?: string }[] = [
  {
    id: 'team',
    actions: ['team.rename', 'team.delete', 'members.manage', 'members.remove', 'invites.manage', 'invites.revoke'],
    phrase: 'manage the team',
  },
  { id: 'boards', actions: ['board.create', 'board.rename'], phrase: 'create or rename boards' },
  { id: 'board-admin', actions: ['board.delete', 'board.publish'], phrase: 'delete boards or make them public' },
  { id: 'columns', actions: ['column.create', 'column.edit'], phrase: 'add, rename or move columns' },
  { id: 'column-delete', actions: ['column.delete'], phrase: 'delete columns' },
  { id: 'cards', actions: ['card.create', 'card.edit', 'card.move'], phrase: 'create, edit or move cards' },
  { id: 'card-delete', actions: ['card.delete'], phrase: 'delete cards', ownPhrase: "delete others' cards" },
  { id: 'comment', actions: ['comment.create'], phrase: 'comment' },
  { id: 'comment-edit', actions: ['comment.edit'], phrase: 'edit comments', ownPhrase: "edit others' comments" },
  { id: 'comment-delete', actions: ['comment.delete'], phrase: 'delete comments', ownPhrase: "delete others' comments" },
  { id: 'upload', actions: ['attachment.upload'], phrase: 'upload files' },
  { id: 'file-delete', actions: ['attachment.delete'], phrase: 'delete files', ownPhrase: "delete others' files" },
]

// Groups that cover the content of a board; collapsed into one phrase when nothing in them is allowed.
export const BOARD_CONTENT_GROUP_IDS = [
  'boards', 'board-admin', 'columns', 'column-delete', 'cards', 'card-delete', 'comment-edit', 'comment-delete', 'file-delete',
]
export const COLLAPSED_PHRASE = 'change anything on the board'

const DEMO_GUARD_LOCKS = [
  'delete the team',
  'change team membership',
  'manage invites',
  'delete boards',
  'change board visibility',
]

// Neighbouring "others'" phrases read better as one line each. Merged at the position of the first part.
export const MERGED_PHRASES: { parts: [string, string]; merged: string }[] = [
  { parts: ["delete others' cards", "delete others' files"], merged: "delete others' cards and files" },
  { parts: ["edit others' comments", "delete others' comments"], merged: "edit or delete others' comments" },
]

function mergePhrases(phrases: string[]): string[] {
  let out = phrases
  for (const { parts, merged } of MERGED_PHRASES) {
    if (!parts.every((p) => out.includes(p))) continue
    const at = out.indexOf(parts[0])
    out = out.filter((p) => !parts.includes(p))
    out.splice(at, 0, merged)
  }
  return out
}

export function cannotPhrases(role: Role | null, opts: { demoTeam: boolean }): string[] {
  if (role === null) return ["You're not in this team: you see only its public boards."]
  const verdict = new Map(capabilityRows(role).map((r) => [r.action, r.allowed]))
  const state = (actions: Action[]) => {
    const all = actions.map((a) => verdict.get(a)!)
    if (all.every((v) => v === 'no')) return 'no' as const
    if (all.every((v) => v !== 'yes')) return 'own' as const
    return 'yes' as const
  }
  // "Own only" actions need an existing row of someone else's to matter, so they do not defeat the collapse.
  const collapse = CANNOT_GROUPS.filter((g) => BOARD_CONTENT_GROUP_IDS.includes(g.id)).every(
    (g) => state(g.actions) !== 'yes',
  )
  const out: string[] = []
  let collapsed = false
  for (const g of CANNOT_GROUPS) {
    if (collapse && BOARD_CONTENT_GROUP_IDS.includes(g.id)) {
      if (!collapsed) out.push(COLLAPSED_PHRASE)
      collapsed = true
      continue
    }
    const s = state(g.actions)
    if (s === 'no') out.push(g.phrase)
    else if (s === 'own' && g.ownPhrase) out.push(g.ownPhrase)
  }
  if (opts.demoTeam && role === 'owner') out.push(...DEMO_GUARD_LOCKS)
  return mergePhrases(out)
}
