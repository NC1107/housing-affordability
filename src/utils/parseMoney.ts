import type { ParseResult } from '../hooks/useCommittedInput'
import { MAX_ANNUAL_INCOME } from '../services/defaults'
import { formatCurrency } from './format'

/** The largest amount any dollar field takes; beyond it a typo is far likelier than a real figure. */
export const MAX_MONEY_INPUT = 10_000_000

export const MONEY_FORMAT_MESSAGE = 'Enter an amount like 95,000, 95k or 1.5m.'

export type MoneyParse = { kind: 'empty' } | { kind: 'value'; value: number } | { kind: 'error'; reason: 'format' | 'too-big' }

// Commas must group thousands, so "1,2,3" is rejected instead of read as 123.
const MONEY_PATTERN = /^(?=\.?\d)(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d*))?([km])?$/i
const MULTIPLIER = { k: 1_000, m: 1_000_000 } as const

/** Reads what a person types into a dollar field: digits with optional commas, `$`, spaces, a decimal part and a k or m suffix. Cents round to whole dollars. */
export function parseMoney(text: string, max = MAX_MONEY_INPUT): MoneyParse {
  const cleaned = text.replace(/[$\s]/g, '')
  if (cleaned === '') return { kind: 'empty' }
  const match = MONEY_PATTERN.exec(cleaned)
  if (!match) return { kind: 'error', reason: 'format' }
  const [, whole, fraction = '', suffix] = match
  const amount = Number(`${whole.replace(/,/g, '') || '0'}.${fraction || '0'}`)
  const value = Math.round(amount * (suffix ? MULTIPLIER[suffix.toLowerCase() as 'k' | 'm'] : 1))
  return value > max ? { kind: 'error', reason: 'too-big' } : { kind: 'value', value }
}

interface FieldOptions {
  max?: number
  /** Replaces the default over-the-limit message. */
  tooBigMessage?: string
  /** The value still in use, named in the error so the results beside it are not mistaken for the rejected text. */
  keptValue?: number | null
}

/** A parser for useCommittedInput: empty is null, and a rejected entry says which value stays in effect. */
export function parseMoneyField(text: string, { max = MAX_MONEY_INPUT, tooBigMessage, keptValue = null }: FieldOptions = {}): ParseResult<number | null> {
  const parsed = parseMoney(text, max)
  if (parsed.kind === 'empty') return { value: null }
  if (parsed.kind === 'value') return { value: parsed.value }
  const message = parsed.reason === 'too-big' ? (tooBigMessage ?? `Enter ${formatCurrency(max)} or less.`) : MONEY_FORMAT_MESSAGE
  return { error: keptValue ? `${message} Still using ${formatCurrency(keptValue)}.` : message }
}

/** Annual income: empty and zero both mean not entered. */
export function parseIncome(text: string, keptValue: number | null): ParseResult<number | null> {
  const parsed = parseMoneyField(text, {
    max: MAX_ANNUAL_INCOME,
    tooBigMessage: `Enter an income of ${formatCurrency(MAX_ANNUAL_INCOME)} or less.`,
    keptValue,
  })
  return 'value' in parsed && parsed.value === 0 ? { value: null } : parsed
}
