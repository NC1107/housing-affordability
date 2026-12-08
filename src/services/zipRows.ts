import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry } from '../types'
import { isReliable, isTopCoded } from '../shared/dataContract'
import { showsAppreciation } from '../utils/hpiNote'
import { getHousingBudget } from './budget'
import { calculateFullMonthlyPayment } from './mortgage'

export interface ZipRow {
  zip: string
  city: string
  state: string
  lat: number
  lon: number
  tier: AffordabilityTier
  medianHomeValue: number | null
  /** The survey only says the value is at least this much. */
  homeValueTopCoded: boolean
  /** The survey only says the rent is at least this much. */
  rentTopCoded: boolean
  /** Margin of error or population makes the ZIP's figures too uncertain to recommend. */
  lowConfidence: boolean
  /** The visitor's current ZIP, kept at the top for comparison. */
  pinned: boolean
  /** Principal, interest, tax, insurance, PMI and HOA at the median home value and the visitor's loan settings. */
  monthlyPayment: number | null
  /** Median home value divided by the visitor's gross annual income. */
  priceToIncome: number | null
  medianRent: number | null
  /** Median rent as a percent of estimated monthly take-home pay. */
  rentPctTakeHome: number | null
  medianHouseholdIncome: number | null
  /** Null where the price trend comes from a metro or state rather than the ZIP's own area. */
  appreciation5yr: number | null
  driveMinutes: number | null
}

/** The data's place names end with the state code, which has its own column. */
function cityOf(name: string | undefined): string {
  return (name ?? '').replace(/,\s*[A-Z]{2}$/, '')
}

export function buildZipRows(
  entries: readonly HousingDataEntry[],
  tierByZip: ReadonlyMap<string, AffordabilityTier>,
  inputs: AffordabilityInputs,
  commuteTimes: Readonly<Record<string, number>> | null,
  pinnedZip: string | null = null,
): ZipRow[] {
  const income = inputs.annualIncome !== null && inputs.annualIncome > 0 ? inputs.annualIncome : null
  const takeHome = getHousingBudget(inputs)?.takeHome.takeHomeMonthly ?? null
  return entries.map((entry) => {
    const value = entry.medianHomeValue
    const rent = entry.medianRent
    return {
      zip: entry.zip,
      city: cityOf(entry.name),
      state: entry.state ?? '',
      lat: entry.lat,
      lon: entry.lon,
      tier: tierByZip.get(entry.zip) ?? 'unknown',
      medianHomeValue: value,
      homeValueTopCoded: isTopCoded(entry.quality, 'value'),
      rentTopCoded: isTopCoded(entry.quality, 'rent'),
      lowConfidence: !isReliable(entry.quality, 'value') || !isReliable(entry.quality, 'rent'),
      pinned: entry.zip === pinnedZip,
      monthlyPayment: value === null ? null : calculateFullMonthlyPayment(value, inputs, entry).total,
      priceToIncome: value !== null && income ? value / income : null,
      medianRent: rent,
      rentPctTakeHome: rent !== null && takeHome ? (rent / takeHome) * 100 : null,
      medianHouseholdIncome: entry.medianHouseholdIncome ?? null,
      appreciation5yr: showsAppreciation(entry.hpiLevel) ? entry.appreciation5yr ?? null : null,
      driveMinutes: commuteTimes ? commuteTimes[entry.zip] ?? null : null,
    }
  })
}

export function matchesZipFilter(row: Pick<ZipRow, 'zip' | 'city' | 'state'>, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return row.zip.startsWith(q) || row.city.toLowerCase().includes(q) || row.state.toLowerCase() === q
}

const FORMULA_START = /^[=+\-@\t\r]/

function csvCell(value: string | number | null): string {
  if (value === null) return ''
  if (typeof value === 'number') return String(value)
  const safe = FORMULA_START.test(value) ? `'${value}` : value
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Quotes cells and neutralizes spreadsheet formulas, since city names come from external data. */
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  return [header, ...rows].map((row) => row.map((cell) => csvCell(cell as string | number | null)).join(',')).join('\r\n') + '\r\n'
}
