// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUNDLED_MORTGAGE_RATE, formatRateDate, marketRateFor, resetMortgageRateStoreForTests } from '../../../services/mortgageRate'
import MortgageRateField from '../MortgageRateField'

vi.stubGlobal('fetch', async () => new Response('down', { status: 503 }))

afterEach(() => {
  cleanup()
  resetMortgageRateStoreForTests()
})

const THIRTY = marketRateFor(BUNDLED_MORTGAGE_RATE, 30)
const FIFTEEN = marketRateFor(BUNDLED_MORTGAGE_RATE, 15)

describe('MortgageRateField', () => {
  it('names the source and its as-of date, with no reset while the rate matches', () => {
    render(<MortgageRateField rate={THIRTY} termYears={30} onChange={vi.fn()} />)
    expect(screen.getByLabelText('Mortgage interest rate')).toHaveValue(THIRTY)
    expect(screen.getByText(new RegExp(`Freddie Mac 30-year average, ${formatRateDate(BUNDLED_MORTGAGE_RATE.asOf)}`))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Use/ })).toBeNull()
  })

  it('stays editable and offers a way back to the survey rate once it differs', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<MortgageRateField rate={THIRTY + 1} termYears={30} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: `Use ${THIRTY}%` }))
    expect(onChange).toHaveBeenCalledWith(THIRTY)
  })

  it('commits a typed rate', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<MortgageRateField rate={THIRTY} termYears={30} onChange={onChange} />)
    const input = screen.getByLabelText('Mortgage interest rate')
    await user.clear(input)
    await user.type(input, '5.75')
    await user.tab()
    expect(onChange).toHaveBeenCalledWith(5.75)
  })

  it('compares against the 15-year average for a 15-year loan', () => {
    render(<MortgageRateField rate={FIFTEEN} termYears={15} onChange={vi.fn()} />)
    expect(screen.getByText(/Freddie Mac 15-year average/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Use/ })).toBeNull()
  })
})
