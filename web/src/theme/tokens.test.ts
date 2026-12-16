import { describe, expect, it } from 'vitest'
import css from '../index.css?raw'
import { contrastRatio } from './contrast'
import { CONTRAST_PAIRS, SIGNBAR, TOKENS, type ThemeName } from './tokens'

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

function block(theme: ThemeName): Record<string, string> {
  const m = css.match(new RegExp(`\\[data-theme=['"]${theme}['"]\\]\\s*\\{([^}]*)\\}`))
  const body = m?.[1]
  if (body === undefined) throw new Error(`no ${theme} block in index.css`)
  const vars: Record<string, string> = {}
  for (const [, name = '', value = ''] of body.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6});/g)) vars[name] = value
  return vars
}

describe('tokens', () => {
  it('every listed pair meets its contrast minimum', () => {
    for (const p of CONTRAST_PAIRS) {
      const set: Record<string, string> = p.theme === 'signbar' ? SIGNBAR : TOKENS[p.theme]
      const fg = set[p.fg] ?? ''
      const bg = set[p.bg] ?? ''
      const ratio = contrastRatio(fg, bg)
      expect(ratio, `${p.theme} ${p.fg} on ${p.bg}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(p.min)
    }
  })

  it('pins the owner palette', () => {
    expect(TOKENS.dark.ground).toBe('#0B132B')
    expect(TOKENS.dark.surface).toBe('#1C2541')
    expect(TOKENS.dark.accent).toBe('#D97706')
    expect(TOKENS.dark.live).toBe('#5BC0DE')
    expect(TOKENS.light.ground).toBe('#F7F5F0')
    expect(TOKENS.light.accent).toBe('#B45309')
    expect(TOKENS.light.live).toBe('#0284C7')
    expect(TOKENS.light.liveText).toBe('#0369A1')
    expect(SIGNBAR.bg).toBe('#0B132B')
  })

  it('index.css defines the same values', () => {
    for (const theme of ['dark', 'light'] as const) {
      const vars = block(theme)
      for (const [name, value] of Object.entries(TOKENS[theme])) {
        expect(vars[kebab(name)]?.toUpperCase(), `${theme} --${kebab(name)}`).toBe(value.toUpperCase())
      }
      for (const [name, value] of Object.entries(SIGNBAR)) {
        expect(vars[`signbar-${kebab(name)}`]?.toUpperCase(), `${theme} --signbar-${kebab(name)}`).toBe(
          value.toUpperCase(),
        )
      }
    }
  })

  it('contrastRatio matches known values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrastRatio('#0284C7', '#FFFFFF').toFixed(1)).toBe('4.1')
  })
})
