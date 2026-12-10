import { describe, expect, it } from 'vitest'
import { formatMoneyLive } from '../liveMoney'

describe('formatMoneyLive', () => {
  it('adds thousands separators while typing and keeps the caret at the end', () => {
    expect(formatMoneyLive('1234', 4)).toEqual({ text: '1,234', caret: 5 })
    expect(formatMoneyLive('1,2345', 6)).toEqual({ text: '12,345', caret: 6 })
    expect(formatMoneyLive('1234567', 7)).toEqual({ text: '1,234,567', caret: 9 })
  })

  it('keeps the caret beside the same figure when typing in the middle', () => {
    expect(formatMoneyLive('129,345', 3)).toEqual({ text: '129,345', caret: 3 })
    expect(formatMoneyLive('1,2345', 3)).toEqual({ text: '12,345', caret: 2 })
    expect(formatMoneyLive('99,999', 0)).toEqual({ text: '99,999', caret: 0 })
  })

  it('keeps a decimal part and a trailing point as typed', () => {
    expect(formatMoneyLive('1234.', 5)).toEqual({ text: '1,234.', caret: 6 })
    expect(formatMoneyLive('1234.50', 7)).toEqual({ text: '1,234.50', caret: 8 })
    expect(formatMoneyLive('.5', 2)).toEqual({ text: '.5', caret: 2 })
  })

  it('drops leading zeros and strips a dollar sign and spaces', () => {
    expect(formatMoneyLive('0012', 4)).toEqual({ text: '12', caret: 2 })
    expect(formatMoneyLive('$ 95000', 7)).toEqual({ text: '95,000', caret: 6 })
    expect(formatMoneyLive('0', 1)).toEqual({ text: '0', caret: 1 })
  })

  it('leaves suffixes and unreadable text for the parser', () => {
    expect(formatMoneyLive('95k', 3)).toEqual({ text: '95k', caret: 3 })
    expect(formatMoneyLive('1.5m', 4)).toEqual({ text: '1.5m', caret: 4 })
    expect(formatMoneyLive('12a', 3)).toEqual({ text: '12a', caret: 3 })
    expect(formatMoneyLive('1.2.3', 5)).toEqual({ text: '1.2.3', caret: 5 })
  })

  it('returns empty text for an emptied field', () => {
    expect(formatMoneyLive('', 0)).toEqual({ text: '', caret: 0 })
    expect(formatMoneyLive('$', 1)).toEqual({ text: '', caret: 0 })
  })
})
