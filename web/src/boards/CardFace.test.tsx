import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CardFace } from './CardFace'

describe('CardFace', () => {
  it('renders the live tag', () => {
    const html = renderToStaticMarkup(
      <CardFace title="Ship it" assigneeName={null} live={{ actor: 'Dan', verb: 'moving this' }} />,
    )
    expect(html).toContain('Dan is moving this')
  })
  it('has no live tag without live', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName={null} />)
    expect(html).not.toContain(' is ')
  })
  it('shows the assignee name', () => {
    const html = renderToStaticMarkup(<CardFace title="Ship it" assigneeName="Bob" />)
    expect(html).toContain('Bob')
  })
})
