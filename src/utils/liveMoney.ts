import { formatNumber } from './format'

export interface LiveText {
  text: string
  caret: number
}

// Only plain numbers are regrouped; anything else (a k or m suffix, a typo) is left for the parser to judge.
const PLAIN_NUMBER = /^[\d,\s$]*(\.\d*)?$/

const isSignificant = (char: string) => /[\d.]/.test(char)

/**
 * Regroups what is being typed into a dollar field with thousands separators and says where the caret
 * belongs afterwards, so it stays next to the same digit instead of jumping to the end.
 */
export function formatMoneyLive(raw: string, caret: number): LiveText {
  if (!PLAIN_NUMBER.test(raw)) return { text: raw, caret }
  const significant = raw.replace(/[^\d.]/g, '')
  if (significant === '') return { text: '', caret: 0 }

  const [whole, ...rest] = significant.split('.')
  const trimmedWhole = whole.length > 1 ? whole.replace(/^0+(?=\d)/, '') : whole
  const strippedZeros = whole.length - trimmedWhole.length
  const grouped = trimmedWhole === '' ? '' : formatNumber(Number(trimmedWhole))
  const text = rest.length > 0 ? `${grouped}.${rest[0]}` : grouped

  const before = [...raw.slice(0, caret)].filter(isSignificant).length
  let remaining = Math.max(0, before - strippedZeros)
  if (remaining === 0) return { text, caret: 0 }
  for (let i = 0; i < text.length; i++) {
    if (isSignificant(text[i]) && --remaining === 0) return { text, caret: i + 1 }
  }
  return { text, caret: text.length }
}
