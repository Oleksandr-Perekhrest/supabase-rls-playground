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
  it('shows the comment count with an accessible label', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} commentCount={3} />)
    expect(html).toContain('3 comments')
    expect(html).toContain('>3<')
  })
  it('uses the singular for one comment', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} commentCount={1} />)
    expect(html).toContain('1 comment')
    expect(html).not.toContain('1 comments')
  })
  it('shows no comment label for zero or undefined', () => {
    expect(renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} commentCount={0} />)).not.toContain('comment')
    expect(renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} />)).not.toContain('comment')
  })
})
