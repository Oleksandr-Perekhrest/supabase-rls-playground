// DISPLAY ONLY. Maps UI actions to the RLS policies that decide them, using the JSON generated
// from pg_policy (`npm run gen:policies`). It never decides anything itself.
import type { Action } from './permissions'
import raw from './policies.generated.json'

export type PolicyCommand = 'select' | 'insert' | 'update' | 'delete'

export interface PolicyInfo {
  name: string
  schema: string
  table: string
  command: PolicyCommand | 'all'
  roles: string[]
  using: string | null
  check: string | null
  comment: string | null
}

export const POLICIES: PolicyInfo[] = raw as PolicyInfo[]

export const ACTION_TARGET: Record<
  Action,
  { schema: 'public' | 'storage'; table: string; command: PolicyCommand }
> = {
  'team.rename': { schema: 'public', table: 'teams', command: 'update' },
  'team.delete': { schema: 'public', table: 'teams', command: 'delete' },
  'members.manage': { schema: 'public', table: 'team_members', command: 'update' },
  'members.remove': { schema: 'public', table: 'team_members', command: 'delete' },
  'invites.manage': { schema: 'public', table: 'team_invites', command: 'insert' },
  'invites.revoke': { schema: 'public', table: 'team_invites', command: 'delete' },
  'board.create': { schema: 'public', table: 'boards', command: 'insert' },
  'board.rename': { schema: 'public', table: 'boards', command: 'update' },
  'board.delete': { schema: 'public', table: 'boards', command: 'delete' },
  'board.publish': { schema: 'public', table: 'boards', command: 'update' },
  'column.create': { schema: 'public', table: 'columns', command: 'insert' },
  'column.edit': { schema: 'public', table: 'columns', command: 'update' },
  'column.delete': { schema: 'public', table: 'columns', command: 'delete' },
  'card.create': { schema: 'public', table: 'cards', command: 'insert' },
  'card.edit': { schema: 'public', table: 'cards', command: 'update' },
  'card.move': { schema: 'public', table: 'cards', command: 'update' },
  'card.delete': { schema: 'public', table: 'cards', command: 'delete' },
  'comment.create': { schema: 'public', table: 'card_comments', command: 'insert' },
  'comment.edit': { schema: 'public', table: 'card_comments', command: 'update' },
  'comment.delete': { schema: 'public', table: 'card_comments', command: 'delete' },
  'attachment.read': { schema: 'storage', table: 'objects', command: 'select' },
  'attachment.upload': { schema: 'storage', table: 'objects', command: 'insert' },
  'attachment.delete': { schema: 'storage', table: 'objects', command: 'delete' },
}

export function likelyPolicies(action: Action): PolicyInfo[] {
  const t = ACTION_TARGET[action]
  return POLICIES.filter(
    (p) =>
      p.schema === t.schema && p.table === t.table && (p.command === t.command || p.command === 'all'),
  )
}
