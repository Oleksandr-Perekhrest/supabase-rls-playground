import { describe, expect, it } from 'vitest'
import { explainAttempt, type Attempt, type Outcome } from './explain'
import { attemptHeadline } from './headline'

const attempt = (outcome: Outcome): Attempt => ({
  ...explainAttempt('card.edit', null, 1),
  outcome,
})

describe('attemptHeadline', () => {
  it.each([
    ['allowed', 'ALLOWED', 'allowed'],
    ['filtered', 'FILTERED · 0 ROWS', 'filtered'],
    ['rejected', 'REJECTED · 42501', 'rejected'],
    ['guard', 'BLOCKED BY GUARD', 'guard'],
    ['error', 'FAILED', 'error'],
  ] as const)('%s -> %s', (outcome, word, tone) => {
    expect(attemptHeadline(attempt(outcome))).toEqual({ word, tone })
  })
})
