import { describe, expect, it } from 'vitest'
import { ACTION_TARGET, likelyPolicies } from './policies'
import type { Action } from './permissions'

describe('likelyPolicies', () => {
  it('names the deciding policy', () => {
    expect(likelyPolicies('card.edit').map((p) => p.name)).toEqual(['cards_update'])
    expect(likelyPolicies('invites.manage').map((p) => p.name)).toEqual(['team_invites_insert'])
    expect(likelyPolicies('attachment.upload').map((p) => p.name)).toEqual(['card_attachments_insert'])
    expect(likelyPolicies('members.remove').map((p) => p.name)).toEqual(['team_members_delete'])
    expect(likelyPolicies('board.delete')[0]!.comment).toBe('Only team owners can delete boards.')
  })

  it('every action resolves to at least one policy', () => {
    for (const a of Object.keys(ACTION_TARGET) as Action[]) {
      expect(likelyPolicies(a).length, a).toBeGreaterThan(0)
    }
  })
})
