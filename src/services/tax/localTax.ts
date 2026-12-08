import { applyBrackets } from './progressive'
import { stateTaxableIncome } from './stateTax'
import type { Bracket, FilingStatus, StateCode } from './types'

/**
 * Local income taxes that a state-only take-home figure leaves out, keyed by the id a ZIP carries in the data:
 * a county FIPS code (five digits), a Census place FIPS code (seven digits) or a state FIPS code (two digits).
 * Maryland counties, New York City, Detroit and Philadelphia are modeled: the amount is large and one published
 * rule covers every resident. Other cities are flagged so the take-home can say a tax exists that it leaves out.
 */
interface LocalIncomeTaxRule {
  name: string
  state: StateCode
  source: string
  /** Where the amount is computed. Unmodeled rules only flag that the tax exists. */
  modeled: boolean
  /** Flat rate in percent of the base; absent where the locality taxes by bracket or is not modeled. */
  ratePct?: number
  /** Representative rate for counties that tax by bracket, so the estimate is flagged as approximate. */
  approximateRatePct?: number
  schedule?: Record<'single' | 'married' | 'head', readonly Bracket[]>
  /**
   * What the rate applies to: the state's taxable income (Maryland, New York City), wages after retirement
   * contributions less exemptions (Detroit), or gross wages (Philadelphia).
   */
  base?: 'state-taxable' | 'income-less-exemptions' | 'gross-wages'
  exemptionPerPerson?: number
  /** Replaces the generic flagged sentence when the rule covers many places. */
  flaggedNote?: string
}

const MARYLAND_SOURCE = 'https://dls.maryland.gov/pubs/prod/NoPblTabPDF/2026CountyLocalTaxRates.pdf'
const NYC_SOURCE = 'https://www.tax.ny.gov/pdf/2025/inc/it201i_2025.pdf'
const DETROIT_SOURCE = 'https://www.michigan.gov/taxes/-/media/Project/Websites/taxes/Forms/City-Withholding/TY2026/5469_ty2026.pdf'
const PHILADELPHIA_SOURCE = 'https://www.phila.gov/services/payments-assistance-taxes/business-taxes/wage-tax-employers/'
const MICHIGAN_CITIES_SOURCE = 'https://www.michigan.gov/taxes/citytax/what-cities-impose-an-income-tax'
const MISSOURI_SOURCE = 'https://dor.mo.gov/taxation/business/remote.html'
const OHIO_SOURCE = 'https://codes.ohio.gov/ohio-revised-code/chapter-718'

const maryland = (name: string, ratePct: number): LocalIncomeTaxRule => ({ name, state: 'MD', modeled: true, ratePct, base: 'state-taxable', source: MARYLAND_SOURCE })
const marylandByBracket = (name: string, approximateRatePct: number): LocalIncomeTaxRule => ({ name, state: 'MD', modeled: true, approximateRatePct, base: 'state-taxable', source: MARYLAND_SOURCE })

const nyc = (): LocalIncomeTaxRule => ({
  name: 'New York City',
  state: 'NY',
  modeled: true,
  base: 'state-taxable',
  schedule: {
    single: [{ from: 0, ratePct: 3.078 }, { from: 12_000, ratePct: 3.762 }, { from: 25_000, ratePct: 3.819 }, { from: 50_000, ratePct: 3.876 }],
    married: [{ from: 0, ratePct: 3.078 }, { from: 21_600, ratePct: 3.762 }, { from: 45_000, ratePct: 3.819 }, { from: 90_000, ratePct: 3.876 }],
    head: [{ from: 0, ratePct: 3.078 }, { from: 14_400, ratePct: 3.762 }, { from: 30_000, ratePct: 3.819 }, { from: 60_000, ratePct: 3.876 }],
  },
  source: NYC_SOURCE,
})

const flagged = (name: string, state: StateCode, source: string, flaggedNote?: string): LocalIncomeTaxRule => ({ name, state, modeled: false, source, flaggedNote })

/** The 23 Michigan cities other than Detroit that tax income, by Census place FIPS; Treasury lists them without rates. */
const MICHIGAN_OTHER_CITIES: ReadonlyArray<readonly [placeFips: string, name: string]> = [
  ['2600980', 'Albion'], ['2605920', 'Battle Creek'], ['2607520', 'Benton Harbor'], ['2608300', 'Big Rapids'],
  ['2624120', 'East Lansing'], ['2634000', 'Grand Rapids'], ['2629000', 'Flint'], ['2634640', 'Grayling'],
  ['2636280', 'Hamtramck'], ['2638180', 'Highland Park'], ['2639720', 'Hudson'], ['2640860', 'Ionia'],
  ['2641420', 'Jackson'], ['2646000', 'Lansing'], ['2646040', 'Lapeer'], ['2656320', 'Muskegon'],
  ['2656360', 'Muskegon Heights'], ['2665440', 'Pontiac'], ['2665820', 'Port Huron'], ['2665860', 'Portland'],
  ['2670520', 'Saginaw'], ['2675700', 'Springfield'], ['2682960', 'Walker'],
]

export const LOCAL_INCOME_TAX_RULES: Readonly<Record<string, LocalIncomeTaxRule>> = {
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
  '36005': nyc(),
  '36047': nyc(),
  '36061': nyc(),
  '36081': nyc(),
  '36085': nyc(),
  '2622000': { name: 'Detroit', state: 'MI', modeled: true, ratePct: 2.4, base: 'income-less-exemptions', exemptionPerPerson: 600, source: DETROIT_SOURCE },
  // Philadelphia city and county are the same area, so the county id covers every ZIP in it.
  '42101': { name: 'Philadelphia', state: 'PA', modeled: true, ratePct: 3.735, base: 'gross-wages', source: PHILADELPHIA_SOURCE },
  '2938000': flagged('Kansas City', 'MO', MISSOURI_SOURCE),
  '29510': flagged('St. Louis', 'MO', MISSOURI_SOURCE),
  '39': flagged('Ohio', 'OH', OHIO_SOURCE, 'Most Ohio cities and villages levy their own income tax on residents, which is not in your take-home.'),
  ...Object.fromEntries(MICHIGAN_OTHER_CITIES.map(([placeFips, name]) => [placeFips, flagged(name, 'MI', MICHIGAN_CITIES_SOURCE)])),
}

export function hasLocalIncomeTax(id: string | null | undefined): boolean {
  return id !== null && id !== undefined && Object.hasOwn(LOCAL_INCOME_TAX_RULES, id)
}

const stateFipsOf = (countyFips: string) => countyFips.slice(0, 2)

/** The tax locality of a ZIP from its main place and county: a city beats its county, which beats the state-wide flag. */
export function resolveLocalTaxId(where: { countyFips: string; placeFips?: string }): string | null {
  for (const id of [where.placeFips, where.countyFips, stateFipsOf(where.countyFips)]) {
    if (id !== undefined && hasLocalIncomeTax(id)) return id
  }
  return null
}

export function localTaxState(id: string | null | undefined): StateCode | null {
  return hasLocalIncomeTax(id) ? LOCAL_INCOME_TAX_RULES[id as string].state : null
}

export interface LocalIncomeTaxEstimate {
  name: string
  annual: number
  /** True where the locality taxes by bracket and a representative rate stands in. */
  approximate: boolean
  source: string
}

function peopleInReturn(filingStatus: FilingStatus): number {
  return filingStatus === 'married_joint' ? 2 : 1
}

/** `wages` is gross pay; `incomeTaxWages` is gross pay after retirement-style contributions. */
export function estimateLocalIncomeTax(id: string, wages: number, incomeTaxWages: number, filingStatus: FilingStatus): LocalIncomeTaxEstimate | null {
  if (!hasLocalIncomeTax(id)) return null
  const rule = LOCAL_INCOME_TAX_RULES[id]
  if (!rule.modeled) return null
  const base =
    rule.base === 'gross-wages'
      ? wages
      : rule.base === 'income-less-exemptions'
        ? Math.max(0, incomeTaxWages - (rule.exemptionPerPerson ?? 0) * peopleInReturn(filingStatus))
        : stateTaxableIncome(incomeTaxWages, filingStatus, rule.state)
  const group = filingStatus === 'married_joint' ? 'married' : filingStatus === 'head_of_household' ? 'head' : 'single'
  const annual = rule.schedule ? applyBrackets(base, rule.schedule[group]) : (base * (rule.ratePct ?? rule.approximateRatePct ?? 0)) / 100
  return { name: rule.name, annual: Math.round(annual), approximate: rule.ratePct === undefined && rule.schedule === undefined, source: rule.source }
}

const money = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`

const BASE_WORDS = {
  'state-taxable': (state: StateCode) => `${state === 'MD' ? 'Maryland' : 'New York'} taxable income`,
  'income-less-exemptions': () => 'income after exemptions',
  'gross-wages': () => 'gross wages',
} as const

/** One sentence for the take-home breakdown: what the locality charges, and whether the take-home already subtracts it. */
export function describeLocalIncomeTax(id: string, wages: number, incomeTaxWages: number, filingStatus: FilingStatus): string | null {
  if (!hasLocalIncomeTax(id)) return null
  const rule = LOCAL_INCOME_TAX_RULES[id]
  if (!rule.modeled) return rule.flaggedNote ?? `${rule.name} residents also pay a city income tax, which is not in your take-home.`
  const estimate = estimateLocalIncomeTax(id, wages, incomeTaxWages, filingStatus)!
  const base = BASE_WORDS[rule.base ?? 'state-taxable'](rule.state)
  const rate = rule.ratePct ?? rule.approximateRatePct
  const how = rule.schedule ? `a rate of 3.1% to 3.9% of ${base}` : `${rate}% of ${base}${estimate.approximate ? ' on average' : ''}`
  return `${estimate.name} residents also pay a local income tax of ${how}, about ${money(estimate.annual)} a year at this income, which is in your take-home.`
}

const STATE_NOTES: Partial<Record<StateCode, string>> = {
  MD: 'Maryland counties and Baltimore City add their own income tax of 2.25% to 3.3% of taxable income, which is not in your take-home until you choose where you live.',
  NY: 'New York City residents add a city income tax of 3.1% to 3.9% of taxable income, which is not in your take-home until you choose where you live.',
  MI: 'Detroit residents add a 2.4% city income tax, and 23 other Michigan cities, including Grand Rapids, Lansing and Flint, tax residents too. None of it is in your take-home until you choose where you live.',
  PA: 'Philadelphia residents add a wage tax of about 3.7%, which is not in your take-home until you choose where you live.',
  OH: 'Most Ohio cities and villages levy their own income tax on residents, which is not in your take-home.',
  MO: 'Kansas City and St. Louis residents pay a city earnings tax, which is not in your take-home.',
}

/** What a state's take-home leaves out when no home ZIP says which locality applies. */
export function describeLocalIncomeTaxNote(state: string | undefined): string | null {
  return (state && STATE_NOTES[state as StateCode]) || null
}
