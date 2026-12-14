import { describe, expect, it } from 'vitest'
import { positionBetween, positionForDrop } from './position'

describe('positionBetween', () => {
  it('handles open ends and midpoints', () => {
    expect(positionBetween(null, null)).toBe(1)
    expect(positionBetween(3, null)).toBe(4)
    expect(positionBetween(null, 1)).toBe(0)
    expect(positionBetween(1, 2)).toBe(1.5)
  })
})

describe('positionForDrop', () => {
  it('handles empty columns, top, bottom and between', () => {
    expect(positionForDrop([], 0)).toBe(1)
    expect(positionForDrop([1, 2, 3], 0)).toBe(0)
    expect(positionForDrop([1, 2, 3], 3)).toBe(4)
    expect(positionForDrop([1, 2, 3], 1)).toBe(1.5)
  })
  it('stays strictly between very close neighbours and is never NaN', () => {
    const p = positionForDrop([1, 1 + 1e-9], 1)
    expect(p).toBeGreaterThan(1)
    expect(p).toBeLessThan(1 + 1e-9)
    for (const i of [-1, 0, 1, 2, 5]) expect(Number.isNaN(positionForDrop([1, 2], i))).toBe(false)
  })
})
