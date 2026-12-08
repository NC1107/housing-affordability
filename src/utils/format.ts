import type { DataMeta } from '../types'

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const ACS_WINDOW_YEARS = 5

export function formatCurrency(value: number | null, nullDisplay = 'N/A'): string {
  if (value === null) return nullDisplay
  return currencyFormatter.format(value)
}

export function formatAttribution(meta: Pick<DataMeta, 'acsVintage' | 'hpiYear'>): string {
  const parts: string[] = []
  if (meta.acsVintage) {
    parts.push(`U.S. Census Bureau ACS 5-year ${meta.acsVintage - ACS_WINDOW_YEARS + 1}-${meta.acsVintage}`)
  }
  if (meta.hpiYear) parts.push(`FHFA HPI ${meta.hpiYear}`)
  return `Source: ${parts.join('; ')}`
}

const numberFormatter = new Intl.NumberFormat('en-US')

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}
