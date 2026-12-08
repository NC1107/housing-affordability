// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetSearchStoreForTests } from '../../state/homeSearchStore'
import SearchHomes from '../SearchHomes'

const link = (site: string) => document.querySelector<HTMLAnchorElement>(`a[data-site="${site}"]`)!.href

beforeEach(resetSearchStoreForTests)
afterEach(cleanup)

describe('SearchHomes', () => {
  it('defaults the max price to the affordable price and keeps edited filters across ZIPs', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<SearchHomes key="20722" zip="20722" comfortablePrice={412_000} />)
    expect(screen.getByLabelText(/^Max price/)).toHaveValue('410,000')

    await user.click(screen.getByRole('checkbox', { name: 'Townhouse' }))
    await user.selectOptions(screen.getByLabelText('Min beds'), '2')
    expect(link('redfin')).toBe('https://www.redfin.com/zipcode/20722/filter/property-type=townhouse,max-price=410k,min-beds=2')

    rerender(<SearchHomes key="20707" zip="20707" comfortablePrice={300_000} />)
    expect(screen.getByRole('checkbox', { name: 'Townhouse' })).toBeChecked()
    expect(screen.getByLabelText('Min beds')).toHaveValue('2')
    expect(screen.getByLabelText(/^Max price/)).toHaveValue('300,000')
    expect(link('redfin')).toBe('https://www.redfin.com/zipcode/20707/filter/property-type=townhouse,max-price=300k,min-beds=2')
  })

  it('keeps an edited max price across ZIPs and flags a min above the max', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<SearchHomes key="20722" zip="20722" comfortablePrice={412_000} />)
    await user.clear(screen.getByLabelText(/^Max price/))
    await user.type(screen.getByLabelText(/^Max price/), '250000')
    await user.type(screen.getByLabelText(/^Min price/), '300000')
    expect(screen.getByRole('alert')).toHaveTextContent('Min price is above max price.')
    expect(screen.getByLabelText(/^Max price/)).toBeInvalid()
    expect(link('realtor')).toBe('https://www.realtor.com/realestateandhomes-search/20722/price-300000-na')

    rerender(<SearchHomes key="20707" zip="20707" comfortablePrice={500_000} />)
    expect(screen.getByLabelText(/^Max price/)).toHaveValue('250000')
  })

  it('reads k suffixes in price filters', async () => {
    const user = userEvent.setup()
    render(<SearchHomes zip="20722" />)
    await user.type(screen.getByLabelText(/^Max price/), '450k')
    await user.type(screen.getByLabelText(/^Min price/), '100k')
    expect(link('redfin')).toContain('max-price=450k')
    expect(link('redfin')).toContain('min-price=100k')
  })

  it('flags unreadable price text, names the figure still in use and keeps the last good filter', async () => {
    const user = userEvent.setup()
    render(<SearchHomes zip="20722" />)
    const max = screen.getByLabelText(/^Max price/)
    await user.type(max, '450000')
    await user.type(max, 'x')
    expect(screen.getByRole('alert')).toHaveTextContent('Max price must be an amount like 450,000 or 450k. Still using $450,000.')
    expect(max).toBeInvalid()
    expect(max).toHaveAttribute('aria-describedby', screen.getByRole('alert').id)
    expect(max).toHaveValue('450000x')
    expect(link('redfin')).toContain('max-price=450k')
    await user.type(max, '{Backspace}')
    expect(screen.queryByText(/must be an amount/)).toBeNull()
  })

  it('shows no arrow glyph on the buttons', () => {
    render(<SearchHomes zip="20722" />)
    expect(document.body.textContent).not.toContain('↗')
    expect(screen.getByRole('link', { name: /^Redfin\s*\(opens in a new tab\)/ })).toBeInTheDocument()
  })
})
