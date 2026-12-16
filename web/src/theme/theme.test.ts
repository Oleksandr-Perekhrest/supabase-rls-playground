import { describe, expect, it } from 'vitest'
import { resolveTheme } from './theme'

describe('resolveTheme', () => {
  it('stored choice beats the system preference', () => {
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', true)).toBe('light')
  })
  it('follows the system preference without a stored choice', () => {
    expect(resolveTheme(null, true)).toBe('dark')
    expect(resolveTheme(null, false)).toBe('light')
  })
  it('ignores an invalid stored value', () => {
    expect(resolveTheme('purple', true)).toBe('dark')
    expect(resolveTheme('purple', false)).toBe('light')
  })
})
