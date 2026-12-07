import type { AffordabilityInputs } from '../types'
import { STATE_ABBREVIATIONS } from './stateNames'

export type ShareView = 'nationwide' | 'state' | 'zip'
export type FilingStatus = 'single' | 'married'

export interface ShareState {
  income: number | null
  filingState: string | null
  filingStatus: FilingStatus | null
  downPaymentPct: number
  interestRate: number
  loanTermYears: 15 | 30
  monthlyDebts: number
  view: ShareView | null
  state: string | null
  zip: string | null
}

export const INCOME_STEP = 5000
export const DEBT_STEP = 50

const MAX_INCOME = 2_000_000
const MAX_DEBTS = 50_000

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step
}

function parseNumber(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function parseStateCode(raw: string | null): string | null {
  const code = raw?.toUpperCase() ?? ''
  return code in STATE_ABBREVIATIONS ? code : null
}

export function decodeShareState(search: string, defaults: AffordabilityInputs): ShareState {
  const params = new URLSearchParams(search)

  const income = parseNumber(params.get('inc'))
  const down = parseNumber(params.get('dp'))
  const rate = parseNumber(params.get('rate'))
  const debts = parseNumber(params.get('debt'))
  const term = parseNumber(params.get('term'))

  const view = params.get('view')
  const zip = params.get('zip')
  const filing = params.get('fil')

  return {
    income: income !== null && income > 0 ? clamp(roundTo(income, INCOME_STEP), INCOME_STEP, MAX_INCOME) : null,
    filingState: parseStateCode(params.get('fst')),
    filingStatus: filing === 'single' || filing === 'married' ? filing : null,
    downPaymentPct: down !== null ? clamp(Math.round(down), 3, 50) : defaults.downPaymentPct,
    interestRate: rate !== null ? clamp(Math.round(rate * 100) / 100, 0.1, 20) : defaults.interestRate,
    loanTermYears: term === 15 ? 15 : term === 30 ? 30 : defaults.loanTermYears,
    monthlyDebts: debts !== null ? clamp(roundTo(debts, DEBT_STEP), 0, MAX_DEBTS) : defaults.monthlyDebts,
    view: view === 'nationwide' || view === 'state' || view === 'zip' ? view : null,
    state: parseStateCode(params.get('state')),
    zip: zip && /^\d{5}$/.test(zip) ? zip : null,
  }
}

export function encodeShareState(state: ShareState): string {
  const params = new URLSearchParams()
  if (state.income !== null && state.income > 0) {
    params.set('inc', String(clamp(roundTo(state.income, INCOME_STEP), INCOME_STEP, MAX_INCOME)))
  }
  if (state.filingState) params.set('fst', state.filingState)
  if (state.filingStatus) params.set('fil', state.filingStatus)
  params.set('dp', String(Math.round(state.downPaymentPct)))
  params.set('rate', String(Math.round(state.interestRate * 100) / 100))
  params.set('term', String(state.loanTermYears))
  params.set('debt', String(clamp(roundTo(state.monthlyDebts, DEBT_STEP), 0, MAX_DEBTS)))
  if (state.view) {
    params.set('view', state.view)
    if (state.state) params.set('state', state.state)
    if (state.view === 'zip' && state.zip) params.set('zip', state.zip)
  }
  return params.toString()
}

export function applyShareState(base: AffordabilityInputs, shared: ShareState): AffordabilityInputs {
  return {
    ...base,
    annualIncome: shared.income ?? base.annualIncome,
    downPaymentPct: shared.downPaymentPct,
    interestRate: shared.interestRate,
    loanTermYears: shared.loanTermYears,
    monthlyDebts: shared.monthlyDebts,
  }
}

export function buildShareUrl(origin: string, pathname: string, state: ShareState): string {
  return `${origin}${pathname}?${encodeShareState(state)}`
}
