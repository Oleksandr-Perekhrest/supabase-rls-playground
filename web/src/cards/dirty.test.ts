import { describe, expect, it } from 'vitest'
import { isCardDirty, type CardDraft } from './dirty'

const saved: CardDraft = { title: 'Task', description: 'Body', assigneeId: 'u1' }
const empty: CardDraft = { title: '', description: '', assigneeId: '' }

describe('isCardDirty, edit mode', () => {
  it('is clean when nothing changed', () => {
    expect(isCardDirty(saved, { ...saved })).toBe(false)
  })
  it('ignores trailing spaces added to the title', () => {
    expect(isCardDirty(saved, { ...saved, title: 'Task  ' })).toBe(false)
  })
  it('is dirty when the description changed', () => {
    expect(isCardDirty(saved, { ...saved, description: 'Body!' })).toBe(true)
  })
  it('is dirty when the assignee was cleared', () => {
    expect(isCardDirty(saved, { ...saved, assigneeId: '' })).toBe(true)
  })
})

describe('isCardDirty, create mode', () => {
  it('is clean when every field is empty', () => {
    expect(isCardDirty(null, empty)).toBe(false)
  })
  it('is clean for a whitespace-only title', () => {
    expect(isCardDirty(null, { ...empty, title: '   ' })).toBe(false)
  })
  it('is dirty with a description', () => {
    expect(isCardDirty(null, { ...empty, description: 'x' })).toBe(true)
  })
  it('is dirty with an assignee', () => {
    expect(isCardDirty(null, { ...empty, assigneeId: 'u1' })).toBe(true)
  })
})
