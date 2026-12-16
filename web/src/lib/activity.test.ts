import { describe, expect, it } from 'vitest'
import { describeActivity } from './activity'

const names: Record<string, string> = { c1: 'To do', c2: 'Done' }
const col = (id: string) => names[id]

describe('describeActivity', () => {
  it('describes card events', () => {
    expect(describeActivity({ action: 'cards.insert', details: { title: 'Ship it' }, succeeded: true }, 'Alice', col)).toBe(
      'Alice created card "Ship it"',
    )
    expect(
      describeActivity(
        { action: 'cards.move', details: { title: 'Ship it', from_column: 'c1', to_column: 'c2' }, succeeded: true },
        'Bob',
        col,
      ),
    ).toBe('Bob moved "Ship it" from To do to Done')
    expect(describeActivity({ action: 'cards.update', details: { title: 'Ship it' }, succeeded: true }, 'Bob', col)).toBe(
      'Bob edited card "Ship it"',
    )
    expect(describeActivity({ action: 'cards.delete', details: { title: 'Ship it' }, succeeded: true }, 'Bob', col)).toBe(
      'Bob deleted card "Ship it"',
    )
  })

  it('describes column, comment and membership events', () => {
    expect(describeActivity({ action: 'columns.insert', details: { name: 'QA' }, succeeded: true }, 'Bob', col)).toBe(
      'Bob added column "QA"',
    )
    expect(describeActivity({ action: 'columns.update', details: { name: 'Doing' }, succeeded: true }, 'Alice', col)).toBe(
      'Alice updated column "Doing"',
    )
    expect(describeActivity({ action: 'card_comments.insert', details: { body: 'Nice' }, succeeded: true }, 'Bob', col)).toBe(
      'Bob commented: "Nice"',
    )
    expect(describeActivity({ action: 'team_members.insert', details: { role: 'viewer' }, succeeded: true }, 'Olena', col)).toBe(
      'Olena joined the team as viewer',
    )
  })

  it('words denied attempts by action', () => {
    expect(describeActivity({ action: 'card.move', details: {}, succeeded: false }, 'Olena', col)).toBe(
      'Olena tried to move a card — denied by RLS',
    )
    expect(describeActivity({ action: 'card.edit', details: {}, succeeded: false }, 'Victor', col)).toBe(
      'Victor tried to edit a card — denied by RLS',
    )
    expect(describeActivity({ action: 'column.edit', details: {}, succeeded: false }, 'Victor', col)).toBe(
      'Victor tried to edit a column — denied by RLS',
    )
  })

  it('never resolves a denied action through the prototype chain', () => {
    expect(describeActivity({ action: 'constructor', details: {}, succeeded: false }, 'Bob', col)).toBe(
      'Bob tried to constructor — denied by RLS',
    )
    expect(describeActivity({ action: '__proto__', details: {}, succeeded: false }, 'Bob', col)).toBe(
      'Bob tried to __proto__ — denied by RLS',
    )
  })

  it('handles denied, unknown and orphaned entries', () => {
    expect(describeActivity({ action: 'cards.move', details: {}, succeeded: false }, 'Olena', col)).toBe(
      'Olena tried to cards.move — denied by RLS',
    )
    expect(describeActivity({ action: 'something.new', details: {}, succeeded: true }, 'Bob', col)).toBe('Bob: something.new')
    expect(
      describeActivity({ action: 'cards.move', details: { title: 'X', from_column: 'gone', to_column: 'c2' }, succeeded: true }, 'Bob', col),
    ).toBe('Bob moved "X" from a deleted column to Done')
  })
})
