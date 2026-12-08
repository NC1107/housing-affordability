import type { AffordabilityInputs, AffordabilityTier, TierEntry } from '../types'
import { isAgeRestrictedZip, isReliable, isTopCoded } from '../shared/dataContract'
import { getHousingBudget } from './budget'
import { reachableZips } from './commute'
import type { LocalCosts } from './localCosts'
import { calculateComfortablePrice, calculateMaxHomePrice, financePurchase } from './mortgage'
import { resolveTaxState, toStateCode } from './taxState'
import { addToCounts, createTierClassifier, emptyCounts, type TierCounts } from './tiers'
import { formatCurrency } from '../utils/format'

export const ONBOARDING_STORAGE_KEY = 'affordzip:onboarding-done'

/** Every share parameter, in the fragment or the older query string, a share link can carry, so any one of them marks the visit as a returning view. */
const SHARE_PARAMS = [
  'inc', 'fst', 'fil', 'ten', 'cp', 'cash', 'dp', 'cc', 'rent', 'fdti', 'dti',
  'cur', 'rate', 'term', 'debt', 'work', 'mins', 'view', 'state', 'zip',
  'ptr', 'ins', 'hoa', 'max', 'spend', 'sp', 'cmp',
] as const

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem'>

/**
 * True only for a first visit without a share link. Unreadable storage counts as already shown, because a
 * dialog that cannot remember being dismissed would return on every visit.
 */
export function shouldShowOnboarding(location: Pick<Location, 'search'>, storage: ReadableStorage | null): boolean {
  const params = new URLSearchParams(location.search)
  if (SHARE_PARAMS.some((key) => params.has(key))) return false
  if (!storage) return false
  try {
    return storage.getItem(ONBOARDING_STORAGE_KEY) === null
  } catch {
    return false
  }
}

/** True once the visitor finished or skipped the guided setup on this device. Unreadable storage counts as done, since the full button would have nothing to offer a visitor who cannot be remembered. */
export function isOnboardingDone(storage: ReadableStorage | null): boolean {
  if (!storage) return true
  try {
    return storage.getItem(ONBOARDING_STORAGE_KEY) !== null
  } catch {
    return true
  }
}

/** Records that onboarding was finished or skipped. Nothing else about the visitor is stored. */
export function markOnboardingDone(storage: WritableStorage | null): void {
  try {
    storage?.setItem(ONBOARDING_STORAGE_KEY, '1')
  } catch {
    // Storage can be blocked or full; the dialog then simply shows again next visit.
  }
}

export type WhatChangesLever = 'income' | 'cash'

export interface WhatChanges {
  lever: WhatChangesLever
  amount: number
  /** ZIPs that move into the Affordable tier. */
  extraZips: number
  text: string
}

export interface StandingArea {
  zip: string
  name: string
  state: string
  /** Median home value when buying, median rent when renting. */
  value: number
  tier: AffordabilityTier
  driveMinutes: number | null
}

export interface TierShares {
  affordable: number
  stretch: number
  unaffordable: number
}

export interface Standing {
  tenure: AffordabilityInputs['tenure']
  takeHomeMonthly: number
  stateTaxIncluded: boolean
  /** Set when a local income tax applies in the chosen state but no current ZIP says which locality, so the take-home leaves it out. */
  localTaxNote: string | null
  /** Set when the state income tax came from the work ZIP because the visitor named no state, so the summary can say so. */
  workZipTaxState: string | null
  /** Price when buying, monthly rent when renting. */
  comfortable: number
  lenderMax: number
  /** Down payment at the chosen percent plus closing costs, at the comfortable price; null when renting. */
  cashNeeded: number | null
  counts: TierCounts
  /** Whole percentages of ZIPs with reliable data that add up to 100, or null when no ZIP has data. */
  shares: TierShares | null
  /** What the top areas are ranked by. */
  areasBasis: 'commute' | 'fit'
  /** The state the top areas are limited to when there is no commute and the visitor chose a state; otherwise null. */
  areasState: string | null
  areas: StandingArea[]
  scopedToCommute: boolean
  whatChanges: WhatChanges | null
}

export interface StandingScope {
  /** Drive minutes from the work ZIP; null shows every ZIP. */
  commuteTimes: Readonly<Record<string, number>> | null
  maxMinutes: number
  /** The work ZIP behind the commute, whose state is taxed when the visitor named none, exactly as the map does. */
  workZip?: string | null
  /** The tool's own local tax and insurance for the visitor's place, so this summary quotes the same prices as the panel behind it. */
  local?: Partial<LocalCosts>
}

const EVERYWHERE: StandingScope = { commuteTimes: null, maxMinutes: 0 }
const TOP_AREA_COUNT = 3
const LEVER_STEPS = [10_000, 25_000, 50_000] as const

function median(values: number[]): number | undefined {
  if (!values.length) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** The area's own typical tax and insurance, so the headline price matches how its ZIPs are scored. */
function typicalLocalCosts(entries: readonly TierEntry[]): Partial<LocalCosts> | undefined {
  const costs = entries as ReadonlyArray<TierEntry & Partial<LocalCosts>>
  const propertyTaxRate = median(costs.flatMap((e) => (e.propertyTaxRate === undefined ? [] : [e.propertyTaxRate])))
  const annualInsurance = median(costs.flatMap((e) => (e.annualInsurance === undefined ? [] : [e.annualInsurance])))
  if (propertyTaxRate === undefined && annualInsurance === undefined) return undefined
  return { propertyTaxRate, annualInsurance }
}

function scopeEntries(entries: readonly TierEntry[], scope: StandingScope): TierEntry[] {
  if (!scope.commuteTimes) return [...entries]
  const reachable = reachableZips(scope.commuteTimes, scope.maxMinutes)
  return entries.filter((entry) => reachable.has(entry.zip))
}

function countTiers(entries: readonly TierEntry[], inputs: AffordabilityInputs): TierCounts {
  const classify = createTierClassifier(inputs)
  const counts = emptyCounts(entries.length)
  for (const entry of entries) addToCounts(counts, classify(entry), entry, inputs.tenure === 'rent' ? 'rent' : 'value')
  return counts
}

/** Largest-remainder rounding, so the three words in the bar always add up to exactly 100. */
export function toShares(counts: Pick<TierCounts, 'affordable' | 'stretch' | 'unaffordable'>): TierShares | null {
  const rated = counts.affordable + counts.stretch + counts.unaffordable
  if (rated === 0) return null
  const keys = ['affordable', 'stretch', 'unaffordable'] as const
  const exact = keys.map((key) => (counts[key] / rated) * 100)
  const floors = exact.map(Math.floor)
  let remaining = 100 - floors.reduce((a, b) => a + b, 0)
  const byRemainder = exact.map((value, i) => ({ i, remainder: value - floors[i] })).sort((a, b) => b.remainder - a.remainder)
  for (const { i } of byRemainder) {
    if (remaining <= 0) break
    floors[i]++
    remaining--
  }
  return { affordable: floors[0], stretch: floors[1], unaffordable: floors[2] }
}

function isReliableValue(entry: TierEntry, kind: 'value' | 'rent'): boolean {
  return isReliable(entry.quality, kind) && !isTopCoded(entry.quality, kind) && !(kind === 'value' && isAgeRestrictedZip(entry.quality))
}

function cityOf(entry: TierEntry): string {
  return (entry.name ?? '').replace(/,\s*[A-Z]{2}$/, '') || entry.zip
}

/** The areas are "within your comfortable budget", so none may list a typical value above the comfortable price or rent. */
function pickTopAreas(
  entries: readonly TierEntry[],
  inputs: AffordabilityInputs,
  commuteTimes: StandingScope['commuteTimes'],
  comfortable: number,
): StandingArea[] {
  const kind = inputs.tenure === 'rent' ? 'rent' : 'value'
  const classify = createTierClassifier(inputs)
  const candidates: StandingArea[] = []
  for (const entry of entries) {
    const value = kind === 'rent' ? entry.medianRent : entry.medianHomeValue
    if (value === null || !isReliableValue(entry, kind) || classify(entry) !== 'affordable' || value > comfortable) continue
    candidates.push({
      zip: entry.zip,
      name: cityOf(entry),
      state: entry.state ?? '',
      value,
      tier: 'affordable',
      driveMinutes: commuteTimes ? commuteTimes[entry.zip] ?? null : null,
    })
  }
  // Closest to work first when there is a commute; otherwise the most home the comfortable budget buys.
  candidates.sort((a, b) =>
    commuteTimes ? (a.driveMinutes ?? Infinity) - (b.driveMinutes ?? Infinity) || b.value - a.value : b.value - a.value,
  )
  const seen = new Set<string>()
  const areas: StandingArea[] = []
  for (const candidate of candidates) {
    const key = `${candidate.name}|${candidate.state}`
    if (seen.has(key)) continue
    seen.add(key)
    areas.push(candidate)
    if (areas.length === TOP_AREA_COUNT) break
  }
  return areas
}

function plural(count: number, word: string): string {
  return `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`
}

/**
 * Re-scores the area with more income or more cash and reports the lever that adds the most comfortable
 * ZIPs. Larger steps are tried only when the smaller ones change nothing.
 */
function findWhatChanges(inputs: AffordabilityInputs, entries: readonly TierEntry[], baseline: number): WhatChanges | null {
  const income = inputs.annualIncome ?? 0
  for (const amount of LEVER_STEPS) {
    const gains: Array<{ lever: WhatChangesLever; extra: number }> = [
      { lever: 'income', extra: countTiers(entries, { ...inputs, annualIncome: income + amount }).affordable - baseline },
    ]
    // Without cash entered the down payment is an assumed share, so more cash cannot change anything.
    if (inputs.tenure === 'buy' && inputs.cashForDownPayment !== null) {
      gains.push({ lever: 'cash', extra: countTiers(entries, { ...inputs, cashForDownPayment: inputs.cashForDownPayment + amount }).affordable - baseline })
    }
    const best = gains.reduce((a, b) => (b.extra > a.extra ? b : a))
    if (best.extra <= 0) continue
    const noun = best.lever === 'income' ? 'in income' : 'in cash'
    return {
      lever: best.lever,
      amount,
      extraZips: best.extra,
      text: `+${formatCurrency(amount)} ${noun} adds ${plural(best.extra, 'affordable ZIP')}`,
    }
  }
  return null
}

/**
 * The "where you stand" numbers. Returns null until there is an income, since every figure depends on it.
 * Entries are scored with the same classifier the map and tables use, so the bar agrees with them.
 */
export function computeStanding(
  chosenInputs: AffordabilityInputs,
  entries: readonly TierEntry[],
  scope: StandingScope = EVERYWHERE,
): Standing | null {
  const workState = scope.workZip ? toStateCode(entries.find((entry) => entry.zip === scope.workZip)?.state) : null
  const taxState = resolveTaxState({ chosen: chosenInputs.residenceState, currentZipState: null, viewedState: null, workZipState: workState })
  const inputs = taxState ? { ...chosenInputs, residenceState: taxState.state } : chosenInputs
  const budget = getHousingBudget(inputs)
  if (!budget) return null
  const inScope = scopeEntries(entries, scope)
  const counts = countTiers(inScope, inputs)
  const renting = inputs.tenure === 'rent'
  const local = scope.local ?? typicalLocalCosts(inScope)
  // Without a work ZIP, a visitor who named a state wants options there, not the priciest ZIPs in the country.
  const areasState = scope.commuteTimes ? null : chosenInputs.residenceState
  const areaPool = areasState ? inScope.filter((entry) => entry.state === areasState) : inScope
  const comfortable = renting ? budget.comfortableMonthly : calculateComfortablePrice(inputs, local)
  const lenderMax = renting ? budget.lenderMaxMonthly : calculateMaxHomePrice(inputs, local)
  return {
    tenure: inputs.tenure,
    takeHomeMonthly: budget.takeHome.takeHomeMonthly,
    stateTaxIncluded: budget.stateTaxIncluded,
    localTaxNote: budget.takeHome.localTax ? null : budget.localTaxNote,
    workZipTaxState: taxState?.source === 'work-zip' ? taxState.state : null,
    comfortable,
    lenderMax,
    cashNeeded: renting ? null : financePurchase(comfortable, { ...inputs, cashForDownPayment: null }).cashNeeded,
    counts,
    shares: toShares(counts),
    areasBasis: scope.commuteTimes ? 'commute' : 'fit',
    areasState: areasState && areaPool.length > 0 ? areasState : null,
    areas: pickTopAreas(areaPool.length > 0 ? areaPool : inScope, inputs, scope.commuteTimes, comfortable),
    scopedToCommute: scope.commuteTimes !== null,
    whatChanges: findWhatChanges(inputs, inScope, counts.affordable),
  }
}
