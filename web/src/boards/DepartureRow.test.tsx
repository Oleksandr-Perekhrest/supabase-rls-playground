import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DepartureRow } from './DepartureRow'

describe('DepartureRow', () => {
  it('renders a LIVE row with its text', () => {
    const html = renderToStaticMarkup(<DepartureRow time="NOW" text="Bob moved a card" status="LIVE" />)
    expect(html).toContain('LIVE')
    expect(html).toContain('Bob moved a card')
  })
  it('renders a DENIED row', () => {
    const html = renderToStaticMarkup(<DepartureRow time="14:06" text="Eve tried" status="DENIED" />)
    expect(html).toContain('DENIED')
  })
})
