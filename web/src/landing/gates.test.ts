import { describe, expect, it } from 'vitest'
import { DEMO_USERS } from '../demo/users'
import { GATES } from './gates'

describe('GATES', () => {
  it('has one gate per demo user', () => {
    expect(Object.keys(GATES)).toEqual(DEMO_USERS.map((u) => u.key))
  })

  it('numbers gates A to D in demo user order', () => {
    expect(DEMO_USERS.map((u) => GATES[u.key].gate)).toEqual(['A', 'B', 'C', 'D'])
  })
})
