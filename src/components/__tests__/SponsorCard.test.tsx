import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import sponsorsJson from '../../data/sponsors.json'
import { TEST_SPONSOR } from '../../data/testSponsor'
import { findSponsor, safePhoto, safeUrl, type Sponsor } from '../../services/sponsors'
import SponsorCard from '../SponsorCard'

const statewide: Sponsor = { ...TEST_SPONSOR, id: 'a', states: ['CO'] }
const denverOnly: Sponsor = { ...TEST_SPONSOR, id: 'b', name: 'Denver Agent', states: ['CO'], zip3: ['802'] }

describe('shipped sponsor list', () => {
  it('is empty until a sponsorship is sold', () => {
    expect(sponsorsJson).toEqual([])
  })
})

describe('findSponsor', () => {
  it('matches by state and prefers a ZIP3 match over a statewide one', () => {
    expect(findSponsor([statewide, denverOnly], { state: 'CO', zip: '80202' })?.id).toBe('b')
    expect(findSponsor([statewide, denverOnly], { state: 'CO', zip: '81601' })?.id).toBe('a')
  })

  it('returns null for another state, a missing state or an empty list', () => {
    expect(findSponsor([statewide], { state: 'TX', zip: '78701' })).toBeNull()
    expect(findSponsor([statewide], { state: null })).toBeNull()
    expect(findSponsor([], { state: 'CO', zip: '80202' })).toBeNull()
    expect(findSponsor([denverOnly], { state: 'CO' })).toBeNull()
  })
})

describe('link and photo safety', () => {
  it('accepts only https urls and same-site photo paths', () => {
    expect(safeUrl('https://example.com/a')).toBe('https://example.com/a')
    expect(safeUrl('http://example.com')).toBeNull()
    expect(safeUrl('javascript:alert(1)')).toBeNull()
    expect(safeUrl('not a url')).toBeNull()
    expect(safePhoto('/sponsors/a.jpg')).toBe('/sponsors/a.jpg')
    expect(safePhoto('//evil.example/a.jpg')).toBeNull()
    expect(safePhoto('https://evil.example/a.jpg')).toBeNull()
  })
})

describe('SponsorCard', () => {
  it('renders nothing when the list is empty or no sponsor matches', () => {
    expect(renderToStaticMarkup(<SponsorCard state="CO" zip="80202" sponsors={[]} />)).toBe('')
    expect(renderToStaticMarkup(<SponsorCard state="TX" zip="78701" sponsors={[statewide]} />)).toBe('')
  })

  it('renders nothing from the shipped list', () => {
    expect(renderToStaticMarkup(<SponsorCard state="CO" zip="80202" />)).toBe('')
  })

  it('shows the label, license details and the equal housing statement', () => {
    const html = renderToStaticMarkup(<SponsorCard state="CO" zip="80202" sponsors={[statewide]} />)
    expect(html).toContain('Sponsored')
    expect(html).toContain('Test Agent')
    expect(html).toContain('Example Realty Test Brokerage')
    expect(html).toContain('License TEST-000000, CO')
    expect(html).toContain('Equal Housing Opportunity')
    expect(html).toContain('rel="sponsored noopener"')
    expect(html).not.toMatch(/<form|<input|<button/)
  })

  it('drops an unsafe url and an off-site photo', () => {
    const html = renderToStaticMarkup(
      <SponsorCard state="CO" zip="80202" sponsors={[{ ...statewide, url: 'http://x.example', photo: 'https://x.example/a.jpg' }]} />,
    )
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('<img')
  })
})
