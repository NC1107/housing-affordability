import { applyBrackets } from './progressive'
import { stateTaxableIncome } from './stateTax'
import type { Bracket, FilingStatus, StateCode } from './types'

/**
 * Local income taxes that a state-only take-home figure leaves out. Maryland counties and New York City
 * are modeled; they are the places where the amount is large and a published schedule covers every resident.
 * Philadelphia, Ohio, Pennsylvania, Indiana and Michigan cities and school districts are not modeled.
 */
interface LocalIncomeTaxRule {
  name: string
  state: StateCode
  /** Flat rate in percent of the state's taxable income; absent where the county taxes by bracket. */
  ratePct?: number
  /** Representative rate for counties that tax by bracket, so the estimate is flagged as approximate. */
  approximateRatePct?: number
  schedule?: Record<'single' | 'married' | 'head', readonly Bracket[]>
  source: string
}

const MARYLAND_SOURCE = 'Maryland Department of Legislative Services, Local Income Tax Rates in Maryland, calendar year 2026 (https://dls.maryland.gov/pubs/prod/NoPblTabPDF/2026CountyLocalTaxRates.pdf)'
const NYC_SOURCE = 'New York State Department of Taxation and Finance, IT-201-I instructions for 2025, New York City resident tax rate schedules (https://www.tax.ny.gov/pdf/2025/inc/it201i_2025.pdf)'

const maryland = (name: string, ratePct: number): LocalIncomeTaxRule => ({ name, state: 'MD', ratePct, source: MARYLAND_SOURCE })
const marylandByBracket = (name: string, approximateRatePct: number): LocalIncomeTaxRule => ({ name, state: 'MD', approximateRatePct, source: MARYLAND_SOURCE })

const nyc = (name: string): LocalIncomeTaxRule => ({
  name,
  state: 'NY',
  schedule: {
    single: [{ from: 0, ratePct: 3.078 }, { from: 12_000, ratePct: 3.762 }, { from: 25_000, ratePct: 3.819 }, { from: 50_000, ratePct: 3.876 }],
    married: [{ from: 0, ratePct: 3.078 }, { from: 21_600, ratePct: 3.762 }, { from: 45_000, ratePct: 3.819 }, { from: 90_000, ratePct: 3.876 }],
    head: [{ from: 0, ratePct: 3.078 }, { from: 14_400, ratePct: 3.762 }, { from: 30_000, ratePct: 3.819 }, { from: 60_000, ratePct: 3.876 }],
  },
  source: NYC_SOURCE,
})

/** County FIPS to the local income tax its residents pay, calendar year 2026 for Maryland. */
export const LOCAL_INCOME_TAX_COUNTIES: Readonly<Record<string, LocalIncomeTaxRule>> = {
  '24001': maryland('Allegany County', 3.2),
  '24003': marylandByBracket('Anne Arundel County', 2.94),
  '24005': maryland('Baltimore County', 3.2),
  '24009': maryland('Calvert County', 3.2),
  '24011': maryland('Caroline County', 3.2),
  '24013': maryland('Carroll County', 3.03),
  '24015': maryland('Cecil County', 2.74),
  '24017': maryland('Charles County', 3.03),
  '24019': maryland('Dorchester County', 3.3),
  '24021': marylandByBracket('Frederick County', 2.96),
  '24023': maryland('Garrett County', 2.65),
  '24025': maryland('Harford County', 3.06),
  '24027': maryland('Howard County', 3.2),
  '24029': maryland('Kent County', 3.3),
  '24031': maryland('Montgomery County', 3.2),
  '24033': maryland("Prince George's County", 3.2),
  '24035': maryland("Queen Anne's County", 3.2),
  '24037': maryland("St. Mary's County", 3.2),
  '24039': maryland('Somerset County', 3.2),
  '24041': maryland('Talbot County', 2.4),
  '24043': maryland('Washington County', 2.95),
  '24045': maryland('Wicomico County', 3.2),
  '24047': maryland('Worcester County', 2.25),
  '24510': maryland('Baltimore City', 3.2),
  '36005': nyc('New York City'),
  '36047': nyc('New York City'),
  '36061': nyc('New York City'),
  '36081': nyc('New York City'),
  '36085': nyc('New York City'),
}

export function hasLocalIncomeTax(countyFips: string | null | undefined): boolean {
  return countyFips !== null && countyFips !== undefined && Object.hasOwn(LOCAL_INCOME_TAX_COUNTIES, countyFips)
}

export interface LocalIncomeTaxEstimate {
  name: string
  annual: number
  /** True where the county taxes by bracket and a representative rate stands in. */
  approximate: boolean
  source: string
}

export function estimateLocalIncomeTax(countyFips: string, wages: number, filingStatus: FilingStatus): LocalIncomeTaxEstimate | null {
  if (!hasLocalIncomeTax(countyFips)) return null
  const rule = LOCAL_INCOME_TAX_COUNTIES[countyFips]
  const taxable = stateTaxableIncome(wages, filingStatus, rule.state)
  const group = filingStatus === 'married_joint' ? 'married' : filingStatus === 'head_of_household' ? 'head' : 'single'
  const annual = rule.schedule
    ? applyBrackets(taxable, rule.schedule[group])
    : (taxable * (rule.ratePct ?? rule.approximateRatePct ?? 0)) / 100
  return { name: rule.name, annual: Math.round(annual), approximate: rule.ratePct === undefined && rule.schedule === undefined, source: rule.source }
}

const money = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`

/** One sentence for the take-home breakdown when the home ZIP's county levies a local income tax. */
export function describeLocalIncomeTax(countyFips: string, wages: number, filingStatus: FilingStatus): string | null {
  const estimate = estimateLocalIncomeTax(countyFips, wages, filingStatus)
  if (!estimate) return null
  const rule = LOCAL_INCOME_TAX_COUNTIES[countyFips]
  const rate = rule.ratePct ?? rule.approximateRatePct
  const how = rule.schedule ? "a rate of 3.1% to 3.9% of New York taxable income" : `${rate}% of Maryland taxable income${estimate.approximate ? ' on average' : ''}`
  return `${estimate.name} residents also pay a local income tax of ${how}, about ${money(estimate.annual)} a year at this income, which is not in your take-home.`
}

/**
 * The note for a ZIP flagged as being in a county with a local income tax, when only its state is known:
 * the county is not in the ZIP data, so the note gives the range rather than one county's figure.
 */
export function describeLocalIncomeTaxNote(state: string | undefined): string | null {
  if (state === 'MD') return 'Maryland counties and Baltimore City add their own income tax of 2.25% to 3.3% of taxable income, which is not in your take-home.'
  if (state === 'NY') return 'New York City residents add a city income tax of 3.1% to 3.9% of taxable income, which is not in your take-home.'
  return null
}
