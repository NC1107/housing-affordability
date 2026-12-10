// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import IncomeField from '../IncomeField'
import { MoneyField } from '../fields'

afterEach(cleanup)

describe('live money formatting', () => {
  it('adds thousands separators while typing, before the field is left', async () => {
    const user = userEvent.setup()
    render(<IncomeField value={null} onCommit={vi.fn()} />)
    const input = screen.getByLabelText(/annual income/i)
    await user.type(input, '1234567')
    expect(input).toHaveValue('1,234,567')
    expect(input).toHaveFocus()
  })

  it('keeps the caret beside the figure typed when editing in the middle', async () => {
    const user = userEvent.setup()
    render(<MoneyField label="Cash" value={null} onCommit={vi.fn()} />)
    const input = screen.getByLabelText('Cash') as HTMLInputElement
    await user.type(input, '1234')
    expect(input).toHaveValue('1,234')
    await user.type(input, '9', { initialSelectionStart: 1, initialSelectionEnd: 1 })
    expect(input).toHaveValue('19,234')
    expect(input.selectionStart).toBe(2)
    await user.keyboard('8')
    expect(input).toHaveValue('198,234')
    expect(input.selectionStart).toBe(3)
  })

  it('still commits the typed amount and leaves suffixes alone', async () => {
    const user = userEvent.setup()
    const onCommit = vi.fn()
    render(<MoneyField label="Cash" value={null} onCommit={onCommit} />)
    const input = screen.getByLabelText('Cash')
    await user.type(input, '95k')
    expect(input).toHaveValue('95k')
    await user.tab()
    expect(onCommit).toHaveBeenCalledWith(95000)
    expect(input).toHaveValue('95,000')
  })
})
