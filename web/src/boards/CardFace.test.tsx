import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CardFace } from './CardFace'

describe('CardFace', () => {
  it('outlines a live card without any tag text', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} live="live" />)
    expect(html).toContain('outline-live')
    expect(html).not.toContain(' is ')
  })
  it('outlines a denied card with the rejected token', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} live="denied" />)
    expect(html).toContain('outline-rejected')
    expect(html).not.toContain(' is ')
  })
  it('has no outline without live', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} />)
    expect(html).not.toContain('outline')
  })
  it('shows the assignee name', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName="Bob" />)
    expect(html).toContain('Bob')
  })
})
