import { describe, expect, it } from 'vitest'
import { can, type Action } from './permissions'
import type { Role } from './types'

// Mirrors spec §8.2. Display-only: the database enforces the real rules.
const table: [Action, Record<Role, boolean>][] = [
  ['team.rename', { owner: true, member: false, viewer: false }],
  ['team.delete', { owner: true, member: false, viewer: false }],
  ['members.manage', { owner: true, member: false, viewer: false }],
  ['invites.manage', { owner: true, member: false, viewer: false }],
  ['invites.revoke', { owner: true, member: false, viewer: false }],
  ['card.move', { owner: true, member: true, viewer: false }],
  ['board.create', { owner: true, member: true, viewer: false }],
  ['board.rename', { owner: true, member: true, viewer: false }],
  ['board.delete', { owner: true, member: false, viewer: false }],
  ['board.publish', { owner: true, member: false, viewer: false }],
  ['column.create', { owner: true, member: true, viewer: false }],
  ['column.edit', { owner: true, member: true, viewer: false }],
  ['column.delete', { owner: true, member: false, viewer: false }],
  ['card.create', { owner: true, member: true, viewer: false }],
  ['card.edit', { owner: true, member: true, viewer: false }],
  ['comment.create', { owner: true, member: true, viewer: false }],
  ['attachment.read', { owner: true, member: true, viewer: true }],
  ['attachment.upload', { owner: true, member: true, viewer: false }],
]

describe('members.remove', () => {
  it('is owner-only unless removing yourself', () => {
    expect(can('owner', 'members.remove')).toBe(true)
    expect(can('member', 'members.remove')).toBe(false)
    expect(can('viewer', 'members.remove', { isSelf: true })).toBe(true)
  })
})

describe('can', () => {
  it.each(table)('%s', (action, expected) => {
    for (const role of ['owner', 'member', 'viewer'] as Role[]) {
      expect(can(role, action), `${role} ${action}`).toBe(expected[role])
    }
  })
  it('handles context-dependent rules', () => {
    expect(can('viewer', 'card.edit')).toBe(false)
    expect(can('member', 'card.delete', { isCreator: false })).toBe(false)
    expect(can('member', 'card.delete', { isCreator: true })).toBe(true)
    expect(can('owner', 'card.delete')).toBe(true)
    expect(can('viewer', 'card.delete', { isCreator: true })).toBe(false)
    expect(can('member', 'board.publish')).toBe(false)
    expect(can('owner', 'board.publish')).toBe(true)
    expect(can('member', 'comment.edit', { isAuthor: true })).toBe(true)
    expect(can('owner', 'comment.edit', { isAuthor: false })).toBe(false)
    expect(can('owner', 'comment.delete', { isAuthor: false })).toBe(true)
    expect(can('member', 'comment.delete', { isAuthor: true })).toBe(true)
    expect(can('member', 'comment.delete', { isAuthor: false })).toBe(false)
    expect(can('member', 'attachment.delete', { isUploader: true })).toBe(true)
    expect(can('member', 'attachment.delete', { isUploader: false })).toBe(false)
    expect(can('owner', 'attachment.delete')).toBe(true)
    expect(can('viewer', 'attachment.read')).toBe(true)
    expect(can(null, 'card.create')).toBe(false)
    expect(can(null, 'attachment.read')).toBe(false)
  })
})
