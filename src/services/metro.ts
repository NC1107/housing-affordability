import type { AffordabilityInputs, AffordabilityTier } from '../types'
import type { StateCode } from './tax'
import { calculateFullMonthlyPayment, getAffordabilityTier, getRentTier } from './mortgage'
import { getHousingBudget } from './budget'
import { DEFAULT_AFFORDABILITY } from './defaults'
import { effectiveCosts, FALLBACK_LOCAL_COSTS, type LocalCosts } from './localCosts'
import { isAgeRestrictedZip, isReliable, isTopCoded } from '../shared/dataContract'
import type { FilingStatus } from './tax'

export const METRO_INCOMES = [50_000, 75_000, 100_000, 150_000] as const

/** The app defaults, so a metro page and the tool open on the same assumptions. */
export const METRO_DEFAULTS = {
  assumedDownPct: DEFAULT_AFFORDABILITY.assumedDownPct,
  interestRate: DEFAULT_AFFORDABILITY.interestRate,
  comfortPct: DEFAULT_AFFORDABILITY.comfortPct,
} as const

const MAX_SEARCH_INCOME = 2_000_000
const MIN_SEARCH_INCOME = 10_000
const INCOME_PRECISION = 1000

export interface MetroZip extends Partial<LocalCosts> {
  zip: string
  name?: string
  medianHomeValue: number | null
  medianRent: number | null
  /** QUALITY bits; flagged ZIPs count toward totals but are never named as picks. */
  quality?: number
}

/** The figures a metro page states and every payment on it uses. */
export interface MetroAssumptions extends LocalCosts {
  assumedDownPct: number
  closingCostPct: number
  interestRate: number
  loanTermYears: number
}

interface Candidate extends ZipPick {
  costs: Partial<LocalCosts> & { quality?: number }
  reliable: boolean
}

export interface ZipPick {
  zip: string
  name: string | null
  value: number
  /** True when the survey only reports the value as "or more". */
  topCoded?: boolean
}

export interface TierSide {
  total: number
  affordable: number
  stretch: number
  outOfReach: number
  /** Cheapest ZIPs within the comfortable budget. */
  affordablePicks: ZipPick[]
  /** Cheapest ZIPs above the comfortable budget but within the lender maximum. */
  stretchPicks: ZipPick[]
  cheapest: ZipPick | null
}

export interface IncomeSummary {
  income: number
  comfortableMonthly: number
  buy: TierSide
  rent: TierSide
}

export interface CheapestZip extends ZipPick {
  medianRent: number | null
  incomeToBuy: number | null
}

export type FindingKind = 'income-to-buy' | 'rent-vs-buy' | 'cheapest-zip'

export interface Finding {
  kind: FindingKind
  medianHomeValue: number | null
  /** Income needed to buy the metro's median-priced ZIP at the stated defaults, when reachable. */
  incomeToBuyMedian: number | null
  /** The same, for a married couple filing jointly on one household income. */
  incomeToBuyMedianMarried: number | null
  incomeToRentMedian: number | null
  monthlyCostOfMedianHome: number | null
  medianRent: number | null
  /** Monthly cost of owning the median home divided by the median rent. */
  ownVersusRent: number | null
  cheapest: CheapestZip | null
}

export interface MetroSummary {
  state: StateCode
  /** ZIPs in the metro with a home value or a rent. */
  zipCount: number
  /** ZIPs with a home value, the denominator of every buying figure. */
  buyZipCount: number
  /** ZIPs with a rent, the denominator of every renting figure. */
  rentZipCount: number
  medianHomeValue: number | null
  medianRent: number | null
  /** Single filer, the default view. */
  incomes: IncomeSummary[]
  /** The same incomes for a married couple filing jointly on one household income. */
  incomesMarried: IncomeSummary[]
  cheapestZips: CheapestZip[]
  finding: Finding
  assumptions: MetroAssumptions
}

const PICKS_AFFORDABLE = 5
const PICKS_STRETCH = 3
const CHEAPEST_COUNT = 5

export function makeMetroInputs(annualIncome: number, state: StateCode, costs?: Partial<LocalCosts>, filingStatus: FilingStatus = 'single'): AffordabilityInputs {
  return {
    ...DEFAULT_AFFORDABILITY,
    annualIncome,
    filingStatus,
    residenceState: state,
    ...METRO_DEFAULTS,
    ...(costs?.propertyTaxRate !== undefined ? { propertyTaxRate: costs.propertyTaxRate } : {}),
    ...(costs?.annualInsurance !== undefined ? { annualInsurance: costs.annualInsurance } : {}),
  }
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function byValueThenZip(a: ZipPick, b: ZipPick): number {
  return a.value - b.value || a.zip.localeCompare(b.zip)
}

const toPick = ({ zip, name, value, topCoded }: Candidate): ZipPick => ({ zip, name, value, ...(topCoded ? { topCoded } : {}) })

function summarizeSide(
  picks: Candidate[],
  tierOf: (pick: Candidate) => AffordabilityTier,
): TierSide {
  const sorted = [...picks].sort(byValueThenZip)
  const cheapest = sorted.find((pick) => pick.reliable)
  const affordable: ZipPick[] = []
  const stretch: ZipPick[] = []
  let outOfReach = 0
  let affordableCount = 0
  let stretchCount = 0
  for (const pick of sorted) {
    const tier = tierOf(pick)
    if (tier === 'affordable') {
      affordableCount++
      if (pick.reliable && affordable.length < PICKS_AFFORDABLE) affordable.push(toPick(pick))
    } else if (tier === 'stretch') {
      stretchCount++
      if (pick.reliable && stretch.length < PICKS_STRETCH) stretch.push(toPick(pick))
    } else {
      outOfReach++
    }
  }
  return {
    total: sorted.length,
    affordable: affordableCount,
    stretch: stretchCount,
    outOfReach,
    affordablePicks: affordable,
    stretchPicks: stretch,
    cheapest: cheapest ? toPick(cheapest) : null,
  }
}

function toPicks(zips: MetroZip[], field: 'medianHomeValue' | 'medianRent'): Candidate[] {
  const picks: Candidate[] = []
  const kind = field === 'medianHomeValue' ? 'value' : 'rent'
  for (const zip of zips) {
    const value = zip[field]
    if (value !== null) {
      picks.push({
        zip: zip.zip,
        name: zip.name ?? null,
        value,
        costs: { propertyTaxRate: zip.propertyTaxRate, annualInsurance: zip.annualInsurance, quality: zip.quality },
        topCoded: isTopCoded(zip.quality, kind),
        reliable: isReliable(zip.quality, kind) && !(kind === 'value' && isAgeRestrictedZip(zip.quality)),
      })
    }
  }
  return picks
}

/** Smallest income, to the nearest thousand, at which the cost lands in the comfortable tier. */
export function incomeNeeded(state: StateCode, isAffordable: (inputs: AffordabilityInputs) => boolean, costs?: Partial<LocalCosts>, filingStatus: FilingStatus = 'single'): number | null {
  const test = (income: number) => isAffordable(makeMetroInputs(income, state, costs, filingStatus))
  if (!test(MAX_SEARCH_INCOME)) return null
  if (test(MIN_SEARCH_INCOME)) return MIN_SEARCH_INCOME
  let low = MIN_SEARCH_INCOME
  let high = MAX_SEARCH_INCOME
  while (high - low > INCOME_PRECISION) {
    const mid = Math.floor((low + high) / 2 / INCOME_PRECISION) * INCOME_PRECISION
    if (mid <= low) break
    if (test(mid)) high = mid
    else low = mid
  }
  return high
}

function incomeToBuy(price: number, state: StateCode, costs: Partial<LocalCosts>, filingStatus: FilingStatus = 'single'): number | null {
  return incomeNeeded(state, (inputs) => getAffordabilityTier(price, inputs, costs) === 'affordable', costs, filingStatus)
}

function incomeToRent(rent: number, state: StateCode): number | null {
  return incomeNeeded(state, (inputs) => getRentTier(rent, inputs) === 'affordable')
}

const RENT_VS_BUY_GAP = 1.6
const CHEAPEST_SHARE_OF_MEDIAN = 0.5
const HIGH_INCOME_TO_BUY = 150_000

function chooseFindingKind(finding: Omit<Finding, 'kind'>, medianHomeValue: number | null): FindingKind {
  if (finding.incomeToBuyMedian === null || finding.incomeToBuyMedian > HIGH_INCOME_TO_BUY) return 'income-to-buy'
  if (finding.ownVersusRent !== null && finding.ownVersusRent >= RENT_VS_BUY_GAP) return 'rent-vs-buy'
  if (finding.cheapest && medianHomeValue !== null && finding.cheapest.value <= medianHomeValue * CHEAPEST_SHARE_OF_MEDIAN) {
    return 'cheapest-zip'
  }
  return 'income-to-buy'
}

/** One typical tax rate and premium for the metro, used for figures about the median home rather than a single ZIP. */
function metroCosts(zips: MetroZip[]): LocalCosts {
  const rate = median(zips.flatMap((zip) => (zip.propertyTaxRate === undefined ? [] : [zip.propertyTaxRate])))
  const insurance = median(zips.flatMap((zip) => (zip.annualInsurance === undefined ? [] : [zip.annualInsurance])))
  return {
    propertyTaxRate: rate ?? FALLBACK_LOCAL_COSTS.propertyTaxRate,
    annualInsurance: insurance ?? FALLBACK_LOCAL_COSTS.annualInsurance,
  }
}

export function summarizeMetro(zips: MetroZip[], state: StateCode): MetroSummary {
  const buyPicks = toPicks(zips, 'medianHomeValue')
  const rentPicks = toPicks(zips, 'medianRent')
  const rentByZip = new Map(zips.map((zip) => [zip.zip, zip.medianRent]))
  const costs = metroCosts(zips)

  const summarizeIncomes = (filingStatus: FilingStatus) => METRO_INCOMES.map((income): IncomeSummary => {
    const inputs = makeMetroInputs(income, state, undefined, filingStatus)
    return {
      income,
      comfortableMonthly: getHousingBudget(inputs)?.comfortableMonthly ?? 0,
      buy: summarizeSide(buyPicks, (pick) => getAffordabilityTier(pick.value, inputs, pick.costs)),
      rent: summarizeSide(rentPicks, (pick) => getRentTier(pick.value, inputs)),
    }
  })
  const incomes = summarizeIncomes('single')
  const incomesMarried = summarizeIncomes('married_joint')

  const cheapestZips = buyPicks
    .filter((pick) => pick.reliable)
    .sort(byValueThenZip)
    .slice(0, CHEAPEST_COUNT)
    .map((pick) => ({ ...toPick(pick), medianRent: rentByZip.get(pick.zip) ?? null, incomeToBuy: incomeToBuy(pick.value, state, pick.costs) }))

  const medianHomeValue = median(buyPicks.map((p) => p.value))
  const medianRent = median(rentPicks.map((p) => p.value))
  const reference = makeMetroInputs(METRO_INCOMES[0], state, costs)
  const monthlyCostOfMedianHome = medianHomeValue === null ? null : calculateFullMonthlyPayment(medianHomeValue, reference).total

  const finding = {
    medianHomeValue,
    incomeToBuyMedian: medianHomeValue === null ? null : incomeToBuy(medianHomeValue, state, costs),
    incomeToBuyMedianMarried: medianHomeValue === null ? null : incomeToBuy(medianHomeValue, state, costs, 'married_joint'),
    incomeToRentMedian: medianRent === null ? null : incomeToRent(medianRent, state),
    monthlyCostOfMedianHome,
    medianRent,
    ownVersusRent: monthlyCostOfMedianHome !== null && medianRent ? monthlyCostOfMedianHome / medianRent : null,
    cheapest: cheapestZips[0] ?? null,
  }

  return {
    state,
    zipCount: zips.length,
    buyZipCount: buyPicks.length,
    rentZipCount: rentPicks.length,
    medianHomeValue,
    medianRent,
    incomes,
    incomesMarried,
    cheapestZips,
    finding: { kind: chooseFindingKind(finding, medianHomeValue), ...finding },
    assumptions: {
      ...effectiveCosts(reference, costs),
      assumedDownPct: METRO_DEFAULTS.assumedDownPct,
      closingCostPct: reference.closingCostPct,
      interestRate: reference.interestRate,
      loanTermYears: reference.loanTermYears,
    },
  }
}

/** A flat-earth distance is accurate enough to rank which of 50 metros are closest. */
export function nearestMetros<T extends { slug: string; lat: number; lon: number }>(
  metros: T[],
  slug: string,
  count: number,
): T[] {
  const origin = metros.find((metro) => metro.slug === slug)
  if (!origin) return []
  const cosLat = Math.cos((origin.lat * Math.PI) / 180)
  const distance = (m: T) => Math.hypot(m.lat - origin.lat, (m.lon - origin.lon) * cosLat)
  return metros
    .filter((metro) => metro.slug !== slug)
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, count)
}
