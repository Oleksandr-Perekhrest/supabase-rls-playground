import { describe, expect, it } from 'vitest'
import { safeNext } from './safe-next'

describe('safeNext', () => {
  it('keeps same-origin paths', () => {
    expect(safeNext('/invite/abc')).toBe('/invite/abc')
    expect(safeNext('/boards/1?card=2')).toBe('/boards/1?card=2')
  })

  it.each([null, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/\t/evil.example', '/\n/evil.example'])(
    'rejects %j',
    (input) => {
      expect(safeNext(input)).toBe('/teams')
    },
  )
})
