import type { AffordabilityInputs, Tenure } from '../types'
import { DEFAULT_COMMUTE_MINUTES, clampCommuteMinutes } from '../services/commute'
import type { FilingStatus } from '../services/tax'
import { STATE_ABBREVIATIONS } from './stateNames'

export type ShareView = 'nationwide' | 'state' | 'zip'

export interface ShareState {
  income: number | null
  filingState: string | null
  filingStatus: FilingStatus | null
  tenure: Tenure
  comfortPct: number
  downPaymentPct: number
  interestRate: number
  loanTermYears: 15 | 30
  monthlyDebts: number
  workZip: string | null
  commuteMinutes: number
  view: ShareView | null
  state: string | null
  zip: string | null
}

export const INCOME_STEP = 5000
export const DEBT_STEP = 50

const MAX_INCOME = 2_000_000
const MAX_DEBTS = 50_000

const FILING_TO_PARAM: Record<FilingStatus, string> = {
  single: 'single',
  married_joint: 'married',
  head_of_household: 'hoh',
}

const PARAM_TO_FILING = new Map<string, FilingStatus>([
  ['single', 'single'],
  ['married', 'married_joint'],
  ['hoh', 'head_of_household'],
])

const STATE_CODES = new Set(Object.keys(STATE_ABBREVIATIONS))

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
  return STATE_CODES.has(code) ? code : null
}

function parseZip(raw: string | null): string | null {
  return raw && /^\d{5}$/.test(raw) ? raw : null
}

export function decodeShareState(search: string, defaults: AffordabilityInputs): ShareState {
  const params = new URLSearchParams(search)

  const income = parseNumber(params.get('inc'))
  const down = parseNumber(params.get('dp'))
  const rate = parseNumber(params.get('rate'))
  const debts = parseNumber(params.get('debt'))
  const term = parseNumber(params.get('term'))
  const comfort = parseNumber(params.get('cp'))
  const minutes = parseNumber(params.get('mins'))

  const view = params.get('view')
  const filing = params.get('fil')

  return {
    income: income !== null && income > 0 ? clamp(roundTo(income, INCOME_STEP), INCOME_STEP, MAX_INCOME) : null,
    filingState: parseStateCode(params.get('fst')),
    filingStatus: filing ? PARAM_TO_FILING.get(filing) ?? null : null,
    tenure: params.get('ten') === 'rent' ? 'rent' : 'buy',
    comfortPct: comfort !== null ? clamp(Math.round(comfort), 10, 50) : defaults.comfortPct,
    downPaymentPct: down !== null ? clamp(Math.round(down), 3, 50) : defaults.downPaymentPct,
    interestRate: rate !== null ? clamp(Math.round(rate * 100) / 100, 0.1, 20) : defaults.interestRate,
    loanTermYears: term === 15 ? 15 : term === 30 ? 30 : defaults.loanTermYears,
    monthlyDebts: debts !== null ? clamp(roundTo(debts, DEBT_STEP), 0, MAX_DEBTS) : defaults.monthlyDebts,
    workZip: parseZip(params.get('work')),
    commuteMinutes: minutes !== null ? clampCommuteMinutes(minutes) : DEFAULT_COMMUTE_MINUTES,
    view: view === 'nationwide' || view === 'state' || view === 'zip' ? view : null,
    state: parseStateCode(params.get('state')),
    zip: parseZip(params.get('zip')),
  }
}

export function encodeShareState(state: ShareState): string {
  const params = new URLSearchParams()
  if (state.income !== null && state.income > 0) {
    params.set('inc', String(clamp(roundTo(state.income, INCOME_STEP), INCOME_STEP, MAX_INCOME)))
  }
  const filingState = parseStateCode(state.filingState)
  if (filingState) params.set('fst', filingState)
  if (state.filingStatus && Object.hasOwn(FILING_TO_PARAM, state.filingStatus)) {
    params.set('fil', FILING_TO_PARAM[state.filingStatus])
  }
  if (state.tenure === 'rent') params.set('ten', 'rent')
  params.set('cp', String(Math.round(state.comfortPct)))
  params.set('dp', String(Math.round(state.downPaymentPct)))
  params.set('rate', String(Math.round(state.interestRate * 100) / 100))
  params.set('term', String(state.loanTermYears))
  params.set('debt', String(clamp(roundTo(state.monthlyDebts, DEBT_STEP), 0, MAX_DEBTS)))
  const workZip = parseZip(state.workZip)
  if (workZip) {
    params.set('work', workZip)
    params.set('mins', String(clampCommuteMinutes(state.commuteMinutes)))
  }
  if (state.view === 'nationwide' || state.view === 'state' || state.view === 'zip') {
    params.set('view', state.view)
    const stateCode = parseStateCode(state.state)
    const zip = parseZip(state.zip)
    if (stateCode) params.set('state', stateCode)
    if (state.view === 'zip' && zip) params.set('zip', zip)
  }
  return params.toString()
}

export function applyShareState(base: AffordabilityInputs, shared: ShareState): AffordabilityInputs {
  return {
    ...base,
    annualIncome: shared.income ?? base.annualIncome,
    filingStatus: shared.filingStatus ?? base.filingStatus,
    residenceState: (shared.filingState as AffordabilityInputs['residenceState']) ?? base.residenceState,
    tenure: shared.tenure,
    comfortPct: shared.comfortPct,
    downPaymentPct: shared.downPaymentPct,
    interestRate: shared.interestRate,
    loanTermYears: shared.loanTermYears,
    monthlyDebts: shared.monthlyDebts,
  }
}

export function buildShareUrl(origin: string, pathname: string, state: ShareState): string {
  return `${origin}${pathname}?${encodeShareState(state)}`
}
