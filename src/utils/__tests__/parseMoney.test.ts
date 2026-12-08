import { describe, expect, it } from 'vitest'
import { MAX_MONEY_INPUT, parseMoney, parseMoneyField } from '../parseMoney'

describe('parseMoney', () => {
  it.each([
    ['95000', 95_000],
    ['95,000', 95_000],
    ['$95,000', 95_000],
    [' $ 95 000 ', 95_000],
    ['95k', 95_000],
    ['95K', 95_000],
    ['1.5m', 1_500_000],
    ['1.5M', 1_500_000],
    ['450k', 450_000],
    ['.5k', 500],
    ['0', 0],
    ['1,234,567', 1_234_567],
  ])('reads %j as %d', (text, value) => {
    expect(parseMoney(text)).toEqual({ kind: 'value', value })
  })

  it.each([
    ['95,000.50', 95_001],
    ['95,000.49', 95_000],
    ['1234.5', 1_235],
    ['12.5k', 12_500],
  ])('rounds %j to whole dollars (%d)', (text, value) => {
    expect(parseMoney(text)).toEqual({ kind: 'value', value })
  })

  it.each(['', '   ', '$'])('treats %j as empty', (text) => {
    expect(parseMoney(text)).toEqual({ kind: 'empty' })
  })

  it.each(['abc', '1e6', '-5', '1,2,3', '12,34', '1,000,00', '95k5', 'k', '1.2.3', '95%', '9 5 k k'])('rejects %j as unreadable', (text) => {
    expect(parseMoney(text)).toEqual({ kind: 'error', reason: 'format' })
  })

  it('rejects amounts above the cap, including ones too long to be a finite number', () => {
    expect(parseMoney('10,000,000')).toEqual({ kind: 'value', value: MAX_MONEY_INPUT })
    expect(parseMoney('10,000,001')).toEqual({ kind: 'error', reason: 'too-big' })
    expect(parseMoney('11m')).toEqual({ kind: 'error', reason: 'too-big' })
    expect(parseMoney('9'.repeat(400))).toEqual({ kind: 'error', reason: 'too-big' })
  })
})

describe('parseMoneyField', () => {
  it('maps empty to null and a number to itself', () => {
    expect(parseMoneyField('')).toEqual({ value: null })
    expect(parseMoneyField('95k')).toEqual({ value: 95_000 })
  })

  it('explains a rejected entry and names the value still in use', () => {
    expect(parseMoneyField('abc', { keptValue: 95_000 })).toEqual({ error: 'Enter an amount like 95,000, 95k or 1.5m. Still using $95,000.' })
    expect(parseMoneyField('abc')).toEqual({ error: 'Enter an amount like 95,000, 95k or 1.5m.' })
  })

  it('uses the field-specific message for an amount over the cap', () => {
    expect(parseMoneyField('11m', { tooBigMessage: 'Too much.', keptValue: 1000 })).toEqual({ error: 'Too much. Still using $1,000.' })
    expect(parseMoneyField('2m', { max: 1_000_000 })).toEqual({ error: 'Enter $1,000,000 or less.' })
  })
})
