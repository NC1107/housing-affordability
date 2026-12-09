import { DEFAULT_AFFORDABILITY } from '../services/defaults'
import { STATE_CODES, type FilingStatus } from '../services/tax'
import { decodeShareState, type ShareState } from '../utils/urlState'
import { parseMoney } from '../utils/parseMoney'
import type { Tenure } from '../types'

export const AFFORD_PATH = '/afford'

export type FilingParam = 'single' | 'married' | 'hoh'

export interface AffordParamSpec {
  name: string
  required: boolean
  /** What the value means, with its unit. */
  summary: string
  /** Accepted values and the range they are clamped to. */
  limits: string
  example: string
}

/** The one list of accepted query parameters; llms.txt and the 400 page both describe exactly these. */
export const AFFORD_PARAMS: readonly AffordParamSpec[] = [
  { name: 'income', required: true, summary: 'Household gross annual income in US dollars, before tax', limits: 'More than 0 and at most 10,000,000; used rounded to the nearest 1,000 and capped at 2,000,000. Accepts 95000, 95,000, $95k or 1.2m', example: '95000' },
  { name: 'state', required: false, summary: 'Two-letter code of the state you live in: its income tax is applied and only its ZIP codes are counted', limits: 'A US state code or DC; Puerto Rico is not supported. Without it only federal and payroll tax are applied', example: 'MD' },
  { name: 'filing', required: false, summary: 'Tax filing status', limits: 'single, married (married filing jointly) or hoh (head of household); default single', example: 'single' },
  { name: 'mode', required: false, summary: 'Whether ZIP codes are judged on buying a home or on renting', limits: 'buy or rent; default buy', example: 'buy' },
  { name: 'cash', required: false, summary: 'Cash on hand for the down payment plus closing costs, in US dollars (buy only)', limits: 'Up to 10,000,000, rounded to the nearest 1,000. Without it a 20% down payment is assumed', example: '40000' },
  { name: 'rate', required: false, summary: 'Mortgage interest rate in percent a year', limits: '0.1 to 20, rounded to 0.01; default 6.5', example: '6.5' },
  { name: 'debts', required: false, summary: 'Monthly debt payments (car, student loan, cards) in US dollars', limits: '0 to 50,000, rounded to the nearest 50; default 0', example: '400' },
  { name: 'rent', required: false, summary: 'Your current monthly rent in US dollars, compared with take-home pay', limits: '50 to 50,000, rounded to the nearest 50', example: '1800' },
  { name: 'zip', required: false, summary: 'Your current five-digit ZIP code: sets the state tax when state is missing and applies its local income tax', limits: 'Five digits that exist in the housing data', example: '21201' },
  { name: 'metro', required: false, summary: 'Slug of one of the 50 metro guides: counts only that metro and links its page', limits: 'A slug listed at /metro, such as denver-co; it wins over state for the counted area', example: 'denver-co' },
]

export const PARAM_NAMES: readonly string[] = AFFORD_PARAMS.map((spec) => spec.name)

export interface AffordParams {
  income: number
  state: string | null
  filing: FilingParam
  mode: Tenure
  cash: number | null
  rate: number
  debts: number
  rent: number | null
  zip: string | null
  metro: string | null
}

export type ParamParse =
  | { ok: true; params: AffordParams; share: ShareState; notes: string[] }
  | { ok: false; errors: string[] }

const FILING_PARAMS = new Set<string>(['single', 'married', 'hoh'])
const STATUS_TO_FILING: Record<FilingStatus, FilingParam> = { single: 'single', married_joint: 'married', head_of_household: 'hoh' }
const STATES = new Set<string>(STATE_CODES)
const NUMBER_PATTERN = /^\d+(?:\.\d+)?$/
const SLUG_PATTERN = /^[a-z0-9-]{1,60}$/

function readMoney(name: string, raw: string, errors: string[]): number | null {
  const parsed = parseMoney(raw)
  if (parsed.kind === 'value') return parsed.value
  errors.push(
    parsed.kind === 'error' && parsed.reason === 'too-big'
      ? `${name} is too large: use 10,000,000 or less.`
      : `${name} must be a dollar amount such as 95000, 95,000 or 95k.`,
  )
  return null
}

function readNumber(name: string, raw: string, errors: string[]): number | null {
  const cleaned = raw.replace(/\s|%$/g, '')
  if (NUMBER_PATTERN.test(cleaned)) return Number(cleaned)
  errors.push(`${name} must be a number such as 6.5.`)
  return null
}

function present(query: URLSearchParams, name: string): string | null {
  const value = query.get(name)?.trim()
  return value ? value : null
}

/**
 * Checks each query value the way the app's own fields do, then lets the app's share-link decoder clamp
 * and round it, so a link and the map agree on every number. Unknown parameters are ignored.
 */
export function parseAffordParams(query: URLSearchParams, knownMetros?: ReadonlySet<string>): ParamParse {
  const errors: string[] = []
  const share = new URLSearchParams()
  const entered: Record<string, number> = {}

  const incomeRaw = present(query, 'income')
  if (incomeRaw === null) errors.push('income is required: your gross annual income in dollars, for example income=95000.')
  else {
    const income = readMoney('income', incomeRaw, errors)
    if (income !== null && income <= 0) errors.push('income must be more than 0.')
    else if (income !== null) {
      share.set('inc', String(income))
      entered.income = income
    }
  }

  const stateRaw = present(query, 'state')
  if (stateRaw !== null) {
    if (STATES.has(stateRaw.toUpperCase())) share.set('fst', stateRaw.toUpperCase())
    else errors.push('state must be a two-letter US state code or DC, for example MD. Puerto Rico is not supported.')
  }

  const filingRaw = present(query, 'filing')?.toLowerCase() ?? null
  if (filingRaw !== null) {
    if (FILING_PARAMS.has(filingRaw)) share.set('fil', filingRaw)
    else errors.push('filing must be single, married or hoh.')
  }

  const modeRaw = present(query, 'mode')?.toLowerCase() ?? null
  if (modeRaw !== null) {
    if (modeRaw === 'buy' || modeRaw === 'rent') share.set('ten', modeRaw)
    else errors.push('mode must be buy or rent.')
  }

  const cashRaw = present(query, 'cash')
  if (cashRaw !== null) {
    const cash = readMoney('cash', cashRaw, errors)
    if (cash !== null && cash > 0) {
      share.set('cash', String(cash))
      entered.cash = cash
    }
  }

  const rateRaw = present(query, 'rate')
  if (rateRaw !== null) {
    const rate = readNumber('rate', rateRaw, errors)
    if (rate !== null) {
      share.set('rate', String(rate))
      entered.rate = rate
    }
  }

  const debtsRaw = present(query, 'debts')
  if (debtsRaw !== null) {
    const debts = readMoney('debts', debtsRaw, errors)
    if (debts !== null) {
      share.set('debt', String(debts))
      entered.debts = debts
    }
  }

  const rentRaw = present(query, 'rent')
  if (rentRaw !== null) {
    const rent = readMoney('rent', rentRaw, errors)
    if (rent !== null && rent > 0) {
      share.set('rent', String(rent))
      entered.rent = rent
    }
  }

  const zipRaw = present(query, 'zip')
  if (zipRaw !== null) {
    if (/^\d{5}$/.test(zipRaw)) share.set('cur', zipRaw)
    else errors.push('zip must be a five-digit ZIP code, for example 21201.')
  }

  const metro = present(query, 'metro')?.toLowerCase() ?? null
  if (metro !== null && !(SLUG_PATTERN.test(metro) && (!knownMetros || knownMetros.has(metro)))) {
    errors.push('metro must be the slug of a metro guide listed at /metro, for example denver-co.')
  }

  if (errors.length > 0) return { ok: false, errors }

  const decoded = decodeShareState(share.toString(), DEFAULT_AFFORDABILITY)
  if (decoded.income === null) return { ok: false, errors: ['income is required: your gross annual income in dollars, for example income=95000.'] }

  const params: AffordParams = {
    income: decoded.income,
    state: decoded.filingState,
    filing: decoded.filingStatus ? STATUS_TO_FILING[decoded.filingStatus] : 'single',
    mode: decoded.tenure,
    cash: decoded.tenure === 'buy' ? decoded.cash : null,
    rate: decoded.interestRate,
    debts: decoded.monthlyDebts,
    rent: decoded.currentRent,
    zip: decoded.currentZip,
    metro,
  }

  const notes: string[] = []
  const adjusted = (name: string, used: number | null) => {
    const given = entered[name]
    if (given !== undefined && used !== null && given !== used) {
      notes.push(`${name} ${given.toLocaleString('en-US')} was adjusted to ${used.toLocaleString('en-US')}, the nearest value the app accepts.`)
    }
  }
  adjusted('income', params.income)
  adjusted('cash', params.cash)
  adjusted('rate', params.rate)
  adjusted('debts', params.debts)
  adjusted('rent', params.rent)
  if (entered.cash !== undefined && params.mode === 'rent') notes.push('cash is ignored when mode is rent.')

  // The link must state the filing status even when it was left to the default, so equal inputs give equal links.
  const filingStatus = decoded.filingStatus ?? 'single'
  return { ok: true, params, share: { ...decoded, filingStatus }, notes }
}

/** The one spelling of a parameter set, so equal inputs always share a URL and a cache entry. */
export function canonicalQuery(params: AffordParams): string {
  const query = new URLSearchParams({ income: String(params.income) })
  if (params.state) query.set('state', params.state)
  query.set('filing', params.filing)
  query.set('mode', params.mode)
  if (params.cash !== null) query.set('cash', String(params.cash))
  if (params.rate !== DEFAULT_AFFORDABILITY.interestRate) query.set('rate', String(params.rate))
  if (params.debts > 0) query.set('debts', String(params.debts))
  if (params.rent !== null) query.set('rent', String(params.rent))
  if (params.zip) query.set('zip', params.zip)
  if (params.metro) query.set('metro', params.metro)
  return query.toString()
}
