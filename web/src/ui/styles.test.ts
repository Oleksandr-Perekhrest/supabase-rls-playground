import { describe, expect, it } from 'vitest'
import { buttonClass } from './styles'

describe('buttonClass', () => {
  it('primary uses accent fill with on-accent text', () => {
    const c = buttonClass('primary')
    expect(c).toContain('bg-accent')
    expect(c).toContain('text-on-accent')
  })
  it('danger uses the rejected colour', () => {
    expect(buttonClass('danger')).toMatch(/bg-rejected|text-rejected/)
  })
  it('sizes differ', () => {
    expect(buttonClass('ghost', 'sm')).not.toBe(buttonClass('ghost', 'md'))
  })
})
