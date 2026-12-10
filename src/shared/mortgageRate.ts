/**
 * Freddie Mac Primary Mortgage Market Survey (PMMS): the weekly average rate lenders quote on a conventional
 * fixed-rate loan. Freddie Mac publishes the full history as a CSV every Thursday, with no key or account.
 */
export const PMMS_CSV_URL = 'https://www.freddiemac.com/pmms/docs/PMMS_history.csv'

export const PMMS_SOURCE_NAME = 'Freddie Mac Primary Mortgage Market Survey'

export interface MortgageRate {
  /** The survey's 30-year fixed average, in percent. */
  rate30: number
  /** The survey's 15-year fixed average, in percent; null when the week has none. */
  rate15: number | null
  /** The survey date, as YYYY-MM-DD. */
  asOf: string
}

const MAX_PLAUSIBLE_RATE = 25

function plausibleRate(value: number): boolean {
  return Number.isFinite(value) && value > 0 && value < MAX_PLAUSIBLE_RATE
}

function isoDate(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim())
  if (!match) return null
  const [, month, day, year] = match
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  return Number.isNaN(Date.parse(iso)) ? null : iso
}

/** The latest week in the history file that has a 30-year rate, or null when the file is not the one expected. */
export function parsePmmsCsv(csv: string): MortgageRate | null {
  const [header, ...rows] = csv.trim().split(/\r?\n/)
  const columns = header?.split(',').map((name) => name.trim().toLowerCase()) ?? []
  const date = columns.indexOf('date')
  const rate30 = columns.indexOf('pmms30')
  const rate15 = columns.indexOf('pmms15')
  if (date < 0 || rate30 < 0) return null

  let latest: MortgageRate | null = null
  for (const row of rows) {
    const cells = row.split(',')
    const asOf = isoDate(cells[date] ?? '')
    const thirty = Number(cells[rate30])
    if (!asOf || !cells[rate30]?.trim() || !plausibleRate(thirty)) continue
    if (latest && asOf <= latest.asOf) continue
    const fifteen = rate15 >= 0 && cells[rate15]?.trim() ? Number(cells[rate15]) : NaN
    latest = { rate30: thirty, rate15: plausibleRate(fifteen) ? fifteen : null, asOf }
  }
  return latest
}

/** Accepts only a well-formed rate, so a changed or hostile response never reaches the form. */
export function readMortgageRate(value: unknown): MortgageRate | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (typeof v.rate30 !== 'number' || !plausibleRate(v.rate30)) return null
  if (typeof v.asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.asOf) || Number.isNaN(Date.parse(v.asOf))) return null
  const rate15 = typeof v.rate15 === 'number' && plausibleRate(v.rate15) ? v.rate15 : null
  return { rate30: v.rate30, rate15, asOf: v.asOf }
}
