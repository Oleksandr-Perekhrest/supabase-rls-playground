// DISPLAY ONLY. This map decides which buttons the UI shows; it carries no security logic.
// Every rule is enforced by Postgres RLS policies (spec §8.2). If this map is wrong, the
// database still says no, and the UI reports it as "rejected" or "filtered by RLS".
import type { Role } from './types'

export type Action =
  | 'team.rename' | 'team.delete' | 'members.manage' | 'invites.manage'
  | 'board.create' | 'board.rename' | 'board.delete' | 'board.publish'
  | 'column.create' | 'column.edit' | 'column.delete'
  | 'card.create' | 'card.edit' | 'card.delete'
  | 'comment.create' | 'comment.edit' | 'comment.delete'
  | 'attachment.read' | 'attachment.upload' | 'attachment.delete'

export interface PermissionContext {
  isAuthor?: boolean
  isCreator?: boolean
  isUploader?: boolean
}

const rank: Record<Role, number> = { viewer: 1, member: 2, owner: 3 }

export function can(role: Role | null, action: Action, ctx: PermissionContext = {}): boolean {
  if (role === null) return false
  const atLeast = (min: Role) => rank[role] >= rank[min]
  switch (action) {
    case 'team.rename':
    case 'team.delete':
    case 'members.manage':
    case 'invites.manage':
    case 'board.delete':
    case 'board.publish':
    case 'column.delete':
      return atLeast('owner')
    case 'board.create':
    case 'board.rename':
    case 'column.create':
    case 'column.edit':
    case 'card.create':
    case 'card.edit':
    case 'comment.create':
    case 'attachment.upload':
      return atLeast('member')
    case 'card.delete':
      return atLeast('owner') || (atLeast('member') && ctx.isCreator === true)
    case 'comment.edit':
      return atLeast('member') && ctx.isAuthor === true
    case 'comment.delete':
      return atLeast('owner') || ctx.isAuthor === true
    case 'attachment.delete':
      return atLeast('owner') || (atLeast('member') && ctx.isUploader === true)
    case 'attachment.read':
      return true
  }
}
