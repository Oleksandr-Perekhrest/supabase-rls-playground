// Pure: the "What you can do here" table. Display only; RLS decides for real.
import { ACTIONS, can, type Action } from '../lib/permissions'
import type { Role } from '../lib/types'

export const ACTION_LABELS: Record<Action, string> = {
  'team.rename': 'Rename team',
  'team.delete': 'Delete team',
  'members.manage': 'Change member roles',
  'members.remove': 'Remove members',
  'invites.manage': 'Create invites',
  'invites.revoke': 'Revoke invites',
  'board.create': 'Create boards',
  'board.rename': 'Rename boards',
  'board.delete': 'Delete boards',
  'board.publish': 'Make boards public',
  'column.create': 'Create columns',
  'column.edit': 'Edit columns',
  'column.delete': 'Delete columns',
  'card.create': 'Create cards',
  'card.edit': 'Edit cards',
  'card.move': 'Move cards',
  'card.delete': 'Delete cards',
  'comment.create': 'Comment',
  'comment.edit': 'Edit comments',
  'comment.delete': 'Delete comments',
  'attachment.read': 'View attachments',
  'attachment.upload': 'Upload attachments',
  'attachment.delete': 'Delete attachments',
}

export function capabilityRows(role: Role | null): { action: Action; label: string; allowed: 'yes' | 'own' | 'no' }[] {
  return ACTIONS.filter((a) => a !== 'attachment.read').map((action) => ({
    action,
    label: ACTION_LABELS[action],
    allowed: can(role, action)
      ? 'yes'
      : can(role, action, { isAuthor: true, isCreator: true, isUploader: true })
        ? 'own'
        : 'no',
  }))
}
