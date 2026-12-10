// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DownPaymentField from '../DownPaymentField'

afterEach(cleanup)

const percentInputs = { cashForDownPayment: null, assumedDownPct: 20 }

describe('DownPaymentField', () => {
  it('starts on 20 percent and reports slider changes, down to zero', () => {
    const onChange = vi.fn()
    render(<DownPaymentField inputs={percentInputs} onChange={onChange} />)
    const slider = screen.getByRole('slider', { name: 'Down payment percent' })
    expect(slider).toHaveValue('20')
    expect(slider).toHaveAttribute('min', '0')
    expect(screen.getByTestId('down-payment-percent')).toHaveTextContent('20%')
    fireEvent.change(slider, { target: { value: '0' } })
    expect(onChange).toHaveBeenCalledWith({ assumedDownPct: 0 })
  })

  it('warns about mortgage insurance only under 20 percent', () => {
    const { rerender } = render(<DownPaymentField inputs={{ ...percentInputs, assumedDownPct: 5 }} onChange={vi.fn()} />)
    expect(screen.getByText('Under 20% adds mortgage insurance.')).toBeInTheDocument()
    rerender(<DownPaymentField inputs={percentInputs} onChange={vi.fn()} />)
    expect(screen.queryByText(/mortgage insurance/)).toBeNull()
  })

  it('switches to cash on hand and back, clearing the cash when it returns to percent', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(<DownPaymentField inputs={percentInputs} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Cash' }))
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.getByLabelText('Cash for down payment and closing costs')).toHaveValue('')
    expect(screen.getByText('Leave empty to assume 20% down.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Cash for down payment and closing costs'), '40000')
    await user.tab()
    expect(onChange).toHaveBeenCalledWith({ cashForDownPayment: 40000 })

    rerender(<DownPaymentField inputs={{ cashForDownPayment: 40000, assumedDownPct: 20 }} onChange={onChange} />)
    await user.click(screen.getByRole('button', { name: 'Percent' }))
    expect(onChange).toHaveBeenLastCalledWith({ cashForDownPayment: null })
    expect(screen.getByRole('slider')).toBeInTheDocument()
  })

  it('opens on cash when cash is already set, as after a share link', () => {
    render(<DownPaymentField inputs={{ cashForDownPayment: 25000, assumedDownPct: 20 }} onChange={vi.fn()} />)
    expect(screen.getByLabelText('Cash for down payment and closing costs')).toHaveValue('25,000')
    expect(screen.getByRole('button', { name: 'Cash' })).toHaveAttribute('aria-pressed', 'true')
  })
})
