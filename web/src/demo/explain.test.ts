import { describe, expect, it } from 'vitest'
import { RlsError } from '../lib/rls'
import { explainAttempt } from './explain'

describe('explainAttempt', () => {
  it('allowed', () => {
    expect(explainAttempt('card.edit', null, 1)).toMatchObject({ outcome: 'allowed', code: null, guard: null, at: 1, message: '' })
  })
  it('filtered', () => {
    expect(explainAttempt('card.edit', new RlsError('filtered', null, 'No rows affected')).outcome).toBe('filtered')
  })
  it('rejected', () => {
    expect(explainAttempt('card.create', new RlsError('rejected', '42501', 'new row violates row-level security policy')).outcome).toBe('rejected')
  })
  it('demo guard still lists the RLS policy', () => {
    const g = explainAttempt('invites.manage', new RlsError('guard', 'P0001', 'demo_guard: invites is locked in the shared demo'))
    expect(g.outcome).toBe('guard')
    expect(g.guard?.title).toBe('Demo guard (not RLS)')
    expect(g.policies.map((p) => p.name)).toEqual(['team_invites_insert'])
  })
  it('board_visibility guard', () => {
    expect(
      explainAttempt('board.publish', new RlsError('guard', '42501', 'board_visibility: only team owners can change board visibility')).guard?.name,
    ).toBe('board_visibility')
  })
  it('plain errors', () => {
    expect(explainAttempt('card.edit', new Error('Failed to fetch')).outcome).toBe('error')
  })
})
