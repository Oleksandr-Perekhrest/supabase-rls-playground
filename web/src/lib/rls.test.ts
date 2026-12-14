import type { PostgrestError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { describeError, expectRows, expectRpc, fromStorageError, RlsError } from './rls'

function pgErr(code: string, message: string): PostgrestError {
  return { code, message, details: '', hint: '', name: 'PostgrestError' } as PostgrestError
}

describe('expectRows', () => {
  it('maps 42501 to rejected', () => {
    expect(() => expectRows({ data: null, error: pgErr('42501', 'new row violates row-level security policy') }))
      .toThrowError(expect.objectContaining({ kind: 'rejected', code: '42501' }))
  })
  it('maps a board_visibility 42501 to guard', () => {
    expect(() => expectRows({ data: null, error: pgErr('42501', 'board_visibility: only team owners can change board visibility') }))
      .toThrowError(expect.objectContaining({ kind: 'guard', code: '42501' }))
  })
  it('maps an empty result to filtered', () => {
    expect(() => expectRows({ data: [], error: null })).toThrowError(expect.objectContaining({ kind: 'filtered', code: null }))
  })
  it('maps demo_guard and last_owner to guard', () => {
    expect(() => expectRows({ data: null, error: pgErr('P0001', 'demo_guard: boards is locked in the shared demo') }))
      .toThrowError(expect.objectContaining({ kind: 'guard', code: 'P0001' }))
    expect(() => expectRows({ data: null, error: pgErr('P0001', 'last_owner: a team must keep at least one owner') }))
      .toThrowError(expect.objectContaining({ kind: 'guard', code: 'P0001' }))
  })
  it('rethrows other errors as plain errors', () => {
    let caught: unknown
    try {
      expectRows({ data: null, error: pgErr('23514', 'new row violates check constraint') })
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(Error)
    expect(caught).not.toBeInstanceOf(RlsError)
    expect((caught as Error).message).toBe('new row violates check constraint')
  })
  it('returns rows when present', () => {
    expect(expectRows({ data: [{ id: 1 }], error: null })).toEqual([{ id: 1 }])
  })
})

describe('expectRpc', () => {
  it('returns data, including empty arrays', () => {
    expect(expectRpc({ data: 'abc', error: null })).toBe('abc')
    expect(expectRpc({ data: [], error: null })).toEqual([])
  })
  it('maps 42501 to rejected and guards to guard', () => {
    expect(() => expectRpc({ data: null, error: pgErr('42501', 'permission denied') }))
      .toThrowError(expect.objectContaining({ kind: 'rejected' }))
    expect(() => expectRpc({ data: null, error: pgErr('P0001', 'demo_guard: x') }))
      .toThrowError(expect.objectContaining({ kind: 'guard' }))
  })
})

describe('describeError', () => {
  it('describes errors', () => {
    expect(describeError(new RlsError('filtered', null, ''))).toBe("Filtered out by RLS: you can't see or change this row.")
    expect(describeError(new RlsError('guard', 'P0001', 'demo_guard: boards is locked in the shared demo')))
      .toBe('boards is locked in the shared demo')
    expect(describeError(new RlsError('guard', 'P0001', 'last_owner: a team must keep at least one owner')))
      .toBe('a team must keep at least one owner')
    expect(describeError(new RlsError('rejected', '42501', 'permission denied for table teams')))
      .toBe('Rejected by RLS (42501): permission denied for table teams')
    expect(describeError(new Error('boom'))).toBe('boom')
    expect(describeError('weird')).toBe('weird')
  })
})

describe('fromStorageError', () => {
  it('maps row-level security messages to rejected', () => {
    expect(fromStorageError({ message: 'new row violates row-level security policy' })).toMatchObject({ kind: 'rejected', code: '42501' })
  })
  it('keeps other messages as plain errors', () => {
    expect(fromStorageError({ message: 'Payload too large' })).not.toBeInstanceOf(RlsError)
    expect(fromStorageError({ message: 'Payload too large' }).message).toBe('Payload too large')
  })
})
