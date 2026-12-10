import type { AffordabilityInputs, Tenure } from '../types'
import { DEFAULT_COMMUTE_MINUTES, clampCommuteMinutes } from '../services/commute'
import { STATE_CODES, type FilingStatus } from '../services/tax'
import { MAX_DOWN_PCT, MIN_DOWN_PCT_INPUT } from '../services/defaults'
import { formatCurrency } from './format'

export type ShareView = 'nationwide' | 'state' | 'zip'

export interface ShareState {
  income: number | null
  filingState: string | null
  filingStatus: FilingStatus | null
  tenure: Tenure
  comfortPct: number
  cash: number | null
  /** Assumed down payment share, used only while no cash is given. */
  assumedDownPct: number
  closingCostPct: number
  interestRate: number
  loanTermYears: 15 | 30
  monthlyDebts: number
  currentRent: number | null
  frontDtiPct: number | null
  backDtiPct: number
  currentZip: string | null
  workZip: string | null
  commuteMinutes: number
  /** Drive times are the rush hour estimate, not the off-peak one. Links made before off-peak existed have no rush=0 and open on rush hour, the new default; only an off-peak choice is written. */
  rushHour: boolean
  /** Own property tax rate in percent and insurance in dollars a year; null uses the local figures. */
  propertyTaxRate: number | null
  annualInsurance: number | null
  hoaMonthly: number
  manualMaxPrice: number | null
  monthlySpending: number
  includeSpending: boolean
  view: ShareView | null
  state: string | null
  zip: string | null
  /** ZIPs picked for the compare tab, in the order picked. */
  compare?: string[]
}

/** The compare tab holds at most this many ZIPs, so a link cannot carry more. */
export const MAX_COMPARED_ZIPS = 4

export const INCOME_STEP = 1000
export const CASH_STEP = 1000
export const RENT_STEP = 50
export const DEBT_STEP = 50

const MAX_INCOME = 2_000_000
const MAX_DEBTS = 50_000
const MAX_CASH = 50_000_000
const MAX_RENT = 50_000
const MAX_INSURANCE = 100_000
const MAX_HOA = 10_000
const MAX_SPENDING = 50_000
const MAX_PRICE = 100_000_000
export const HOA_STEP = 10
export const SPENDING_STEP = 50
export const PRICE_STEP = 1000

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

/** Residence tax is modeled only for states in the tax rules, so anything else (Puerto Rico included) is ignored. */
const TAXED_STATES = new Set<string>(STATE_CODES)
const MAP_STATES = new Set<string>([...STATE_CODES, 'PR'])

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

function parseStateCode(raw: string | null, allowed: ReadonlySet<string> = TAXED_STATES): string | null {
  const code = raw?.toUpperCase() ?? ''
  return allowed.has(code) ? code : null
}

function parseZip(raw: string | null): string | null {
  return raw && /^\d{5}$/.test(raw) ? raw : null
}

function parseZipList(raw: string | null): string[] {
  const zips = (raw ?? '').split(',').flatMap((zip) => parseZip(zip) ?? [])
  return [...new Set(zips)].slice(0, MAX_COMPARED_ZIPS)
}

/** Accepts the fragment form ("inc=1&...") and the older query form ("?inc=1&..."). */
export function decodeShareState(search: string, defaults: AffordabilityInputs): ShareState {
  const params = new URLSearchParams(search)

  const income = parseNumber(params.get('inc'))
  const down = parseNumber(params.get('dp'))
  const cash = parseNumber(params.get('cash'))
  const closing = parseNumber(params.get('cc'))
  const rent = parseNumber(params.get('rent'))
  const front = parseNumber(params.get('fdti'))
  const back = parseNumber(params.get('dti'))
  const rate = parseNumber(params.get('rate'))
  const debts = parseNumber(params.get('debt'))
  const term = parseNumber(params.get('term'))
  const comfort = parseNumber(params.get('cp'))
  const minutes = parseNumber(params.get('mins'))
  const taxRate = parseNumber(params.get('ptr'))
  const insurance = parseNumber(params.get('ins'))
  const hoa = parseNumber(params.get('hoa'))
  const maxPrice = parseNumber(params.get('max'))
  const spending = parseNumber(params.get('spend'))

  const compare = parseZipList(params.get('cmp'))
  const view = params.get('view')
  const filing = params.get('fil')

  return {
    income: income !== null && income > 0 ? clamp(roundTo(income, INCOME_STEP), INCOME_STEP, MAX_INCOME) : null,
    filingState: parseStateCode(params.get('fst')),
    filingStatus: filing ? PARAM_TO_FILING.get(filing) ?? null : null,
    tenure: params.get('ten') === 'rent' ? 'rent' : 'buy',
    comfortPct: comfort !== null ? clamp(Math.round(comfort), 10, 50) : defaults.comfortPct,
    cash: cash !== null && cash > 0 ? clamp(roundTo(cash, CASH_STEP), CASH_STEP, MAX_CASH) : null,
    assumedDownPct: down !== null ? clamp(Math.round(down), MIN_DOWN_PCT_INPUT, MAX_DOWN_PCT) : defaults.assumedDownPct,
    closingCostPct: closing !== null ? clamp(Math.round(closing * 10) / 10, 0, 10) : defaults.closingCostPct,
    interestRate: rate !== null ? clamp(Math.round(rate * 100) / 100, 0.1, 20) : defaults.interestRate,
    loanTermYears: term === 15 ? 15 : term === 30 ? 30 : defaults.loanTermYears,
    monthlyDebts: debts !== null ? clamp(roundTo(debts, DEBT_STEP), 0, MAX_DEBTS) : defaults.monthlyDebts,
    currentRent: rent !== null && rent > 0 ? clamp(roundTo(rent, RENT_STEP), RENT_STEP, MAX_RENT) : null,
    frontDtiPct: front !== null && front > 0 ? clamp(Math.round(front), 10, 50) : defaults.frontDtiPct,
    backDtiPct: back !== null ? clamp(Math.round(back), 10, 60) : defaults.backDtiPct,
    currentZip: parseZip(params.get('cur')),
    workZip: parseZip(params.get('work')),
    commuteMinutes: minutes !== null ? clampCommuteMinutes(minutes) : DEFAULT_COMMUTE_MINUTES,
    rushHour: params.get('rush') !== '0',
    propertyTaxRate: taxRate !== null && taxRate >= 0 ? clamp(Math.round(taxRate * 100) / 100, 0, 10) : null,
    annualInsurance: insurance !== null && insurance >= 0 ? clamp(Math.round(insurance), 0, MAX_INSURANCE) : null,
    hoaMonthly: hoa !== null ? clamp(roundTo(hoa, HOA_STEP), 0, MAX_HOA) : defaults.hoaMonthly,
    manualMaxPrice: maxPrice !== null && maxPrice > 0 ? clamp(roundTo(maxPrice, PRICE_STEP), PRICE_STEP, MAX_PRICE) : null,
    monthlySpending: spending !== null ? clamp(roundTo(spending, SPENDING_STEP), 0, MAX_SPENDING) : defaults.monthlySpending,
    includeSpending: params.get('sp') === '1',
    view: view === 'nationwide' || view === 'state' || view === 'zip' ? view : null,
    state: parseStateCode(params.get('state'), MAP_STATES),
    zip: parseZip(params.get('zip')),
    ...(compare.length > 0 ? { compare } : {}),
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
  if (state.cash !== null && state.cash > 0) params.set('cash', String(clamp(roundTo(state.cash, CASH_STEP), CASH_STEP, MAX_CASH)))
  params.set('dp', String(Math.round(state.assumedDownPct)))
  params.set('cc', String(Math.round(state.closingCostPct * 10) / 10))
  if (state.currentRent !== null && state.currentRent > 0) params.set('rent', String(clamp(roundTo(state.currentRent, RENT_STEP), RENT_STEP, MAX_RENT)))
  if (state.frontDtiPct !== null) params.set('fdti', String(Math.round(state.frontDtiPct)))
  params.set('dti', String(Math.round(state.backDtiPct)))
  const currentZip = parseZip(state.currentZip)
  if (currentZip) params.set('cur', currentZip)
  params.set('rate', String(Math.round(state.interestRate * 100) / 100))
  params.set('term', String(state.loanTermYears))
  params.set('debt', String(clamp(roundTo(state.monthlyDebts, DEBT_STEP), 0, MAX_DEBTS)))
  const workZip = parseZip(state.workZip)
  if (workZip) {
    params.set('work', workZip)
    params.set('mins', String(clampCommuteMinutes(state.commuteMinutes)))
    if (!state.rushHour) params.set('rush', '0')
  }
  if (state.propertyTaxRate !== null) params.set('ptr', String(clamp(Math.round(state.propertyTaxRate * 100) / 100, 0, 10)))
  if (state.annualInsurance !== null) params.set('ins', String(clamp(Math.round(state.annualInsurance), 0, MAX_INSURANCE)))
  if (state.hoaMonthly > 0) params.set('hoa', String(clamp(roundTo(state.hoaMonthly, HOA_STEP), 0, MAX_HOA)))
  if (state.manualMaxPrice !== null && state.manualMaxPrice > 0) params.set('max', String(clamp(roundTo(state.manualMaxPrice, PRICE_STEP), PRICE_STEP, MAX_PRICE)))
  if (state.monthlySpending > 0) params.set('spend', String(clamp(roundTo(state.monthlySpending, SPENDING_STEP), 0, MAX_SPENDING)))
  if (state.includeSpending) params.set('sp', '1')
  if (state.view === 'nationwide' || state.view === 'state' || state.view === 'zip') {
    params.set('view', state.view)
    const stateCode = parseStateCode(state.state, MAP_STATES)
    const zip = parseZip(state.zip)
    if (stateCode) params.set('state', stateCode)
    if (state.view === 'zip' && zip) params.set('zip', zip)
  }
  const compare = parseZipList((state.compare ?? []).join(','))
  if (compare.length > 0) params.set('cmp', compare.join(','))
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
    cashForDownPayment: shared.cash,
    assumedDownPct: shared.assumedDownPct,
    closingCostPct: shared.closingCostPct,
    interestRate: shared.interestRate,
    loanTermYears: shared.loanTermYears,
    monthlyDebts: shared.monthlyDebts,
    currentRent: shared.currentRent,
    frontDtiPct: shared.frontDtiPct,
    backDtiPct: shared.backDtiPct,
    propertyTaxRate: shared.propertyTaxRate,
    annualInsurance: shared.annualInsurance,
    hoaMonthly: shared.hoaMonthly,
    manualMaxPrice: shared.manualMaxPrice,
    monthlySpending: shared.monthlySpending,
    includeSpending: shared.includeSpending,
  }
}

/** The sentence the copy confirmation shows, listing every field the link holds and how it was rounded. */
export function describeShareContents(state: ShareState): string {
  const parts: string[] = []
  const rounded = (value: number, step: number, unit = '') => `${formatCurrency(roundTo(value, step))}${unit}${roundTo(value, step) === value ? '' : ` (rounded to ${formatCurrency(step)})`}`
  if (state.income !== null && state.income > 0) parts.push(`income ${rounded(state.income, INCOME_STEP)}`)
  if (state.cash !== null && state.cash > 0) parts.push(`cash ${rounded(state.cash, CASH_STEP)}`)
  if (state.currentRent !== null && state.currentRent > 0) parts.push(`current rent ${rounded(state.currentRent, RENT_STEP)}`)
  parts.push(`debts ${rounded(state.monthlyDebts, DEBT_STEP, ' a month')}`)
  parts.push('loan, filing and state settings')
  if (state.propertyTaxRate !== null || state.annualInsurance !== null) parts.push('your property tax and insurance figures')
  if (state.hoaMonthly > 0) parts.push('HOA dues')
  if (state.manualMaxPrice !== null) parts.push('your own price limit')
  if (state.monthlySpending > 0 || state.includeSpending) parts.push('monthly spending')
  if (state.workZip) parts.push(`work ZIP ${state.workZip} with a ${clampCommuteMinutes(state.commuteMinutes)} minute drive filter${state.rushHour ? ' at rush hour' : ' off-peak'}`)
  if (state.currentZip) parts.push(`current ZIP ${state.currentZip}`)
  if (state.view === 'zip' && state.zip) parts.push(`the open ZIP ${state.zip}`)
  const compared = parseZipList((state.compare ?? []).join(',')).length
  if (compared > 0) parts.push(`${compared} ZIPs to compare`)
  parts.push('the map view')
  return `Link copied. It holds ${parts.join(', ')}. No address or name.`
}

/** The state travels in the fragment, which browsers never send to a server. */
export function buildShareUrl(origin: string, pathname: string, state: ShareState): string {
  return `${origin}${pathname}#${encodeShareState(state)}`
}
