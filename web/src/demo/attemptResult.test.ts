import { describe, expect, it, vi } from 'vitest'
import { RlsError } from '../lib/rls'
import { handleMutationResult } from './attemptResult'

function deps() {
  return { record: vi.fn(), logDenied: vi.fn(() => Promise.resolve()) }
}
const meta = { action: 'card.edit', boardId: 'b1', details: { title: 'T' } } as const

describe('handleMutationResult', () => {
  it('ignores mutations without an action', () => {
    const d = deps()
    handleMutationResult(undefined, new Error('x'), d)
    handleMutationResult({ boardId: 'b1' }, null, d)
    expect(d.record).not.toHaveBeenCalled()
    expect(d.logDenied).not.toHaveBeenCalled()
  })

  it('records and logs a filtered edit', () => {
    const d = deps()
    handleMutationResult(meta, new RlsError('filtered', null, 'No rows affected'), d)
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'card.edit', outcome: 'filtered' }))
    expect(d.logDenied).toHaveBeenCalledWith('b1', 'card.edit', { title: 'T' })
  })

  it('records but does not log a guard', () => {
    const d = deps()
    handleMutationResult(meta, new RlsError('guard', 'P0001', 'demo_guard: locked'), d)
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'guard' }))
    expect(d.logDenied).not.toHaveBeenCalled()
  })

  it('records success as allowed without logging', () => {
    const d = deps()
    handleMutationResult(meta, null, d)
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'allowed' }))
    expect(d.logDenied).not.toHaveBeenCalled()
  })

  it('swallows a rejected logDenied', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const d = { record: vi.fn(), logDenied: vi.fn(() => Promise.reject(new Error('boom'))) }
    handleMutationResult(meta, new RlsError('filtered', null, 'x'), d)
    await new Promise((r) => setTimeout(r, 0))
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('does not log a rejection without a board', () => {
    const d = deps()
    handleMutationResult({ action: 'invites.manage' as never }, new RlsError('rejected', '42501', 'denied'), d)
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'rejected' }))
    expect(d.logDenied).not.toHaveBeenCalled()
  })
})
