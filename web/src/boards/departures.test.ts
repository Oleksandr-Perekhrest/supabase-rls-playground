import { describe, expect, it } from 'vitest'
import { departureTime, entryStatus } from './departures'

const now = new Date(2026, 11, 16, 14, 30, 0)

describe('departureTime', () => {
  it('says NOW under a minute', () => {
    expect(departureTime(new Date(2026, 11, 16, 14, 29, 30).toISOString(), now)).toBe('NOW')
  })
  it('uses HH:MM on the same local day', () => {
    expect(departureTime(new Date(2026, 11, 16, 14, 6, 0).toISOString(), now)).toBe('14:06')
  })
  it('uses D Mon on another day', () => {
    expect(departureTime(new Date(2026, 11, 14, 10, 0, 0).toISOString(), now)).toBe('14 Dec')
  })
})

describe('entryStatus', () => {
  it('maps success to DONE and failure to DENIED', () => {
    expect(entryStatus({ succeeded: false })).toBe('DENIED')
    expect(entryStatus({ succeeded: true })).toBe('DONE')
  })
})
