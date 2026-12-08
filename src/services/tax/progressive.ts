import type { Bracket } from './types'

export function applyBrackets(taxableIncome: number, brackets: readonly Bracket[]): number {
  let tax = 0
  for (let i = 0; i < brackets.length; i++) {
    const { from, ratePct } = brackets[i]
    if (taxableIncome <= from) break
    const upper = i + 1 < brackets.length ? brackets[i + 1].from : Infinity
    tax += (Math.min(taxableIncome, upper) - from) * (ratePct / 100)
  }
  return tax
}

export function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}
