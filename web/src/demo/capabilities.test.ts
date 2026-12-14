import { describe, expect, it } from 'vitest'
import type { Action } from '../lib/permissions'
import type { Role } from '../lib/types'
import { capabilityRows } from './capabilities'

const row = (r: Role | null, a: Action) => capabilityRows(r).find((x) => x.action === a)!.allowed

describe('capabilityRows', () => {
  it('computes yes / own / no', () => {
    expect(row('owner', 'card.delete')).toBe('yes')
    expect(row('member', 'card.delete')).toBe('own')
    expect(row('viewer', 'comment.create')).toBe('no')
    expect(row('viewer', 'comment.delete')).toBe('own')
    expect(row(null, 'card.edit')).toBe('no')
  })
  it('omits attachment.read', () => {
    expect(capabilityRows('member').some((x) => x.action === 'attachment.read')).toBe(false)
  })
})
