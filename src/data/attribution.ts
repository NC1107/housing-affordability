import { ACS_WINDOW_YEARS, type DataMeta } from '../shared/dataContract'

export function formatAttribution(meta: Pick<DataMeta, 'acsVintage' | 'hpiYear'>): string {
  const parts: string[] = []
  if (meta.acsVintage) {
    parts.push(`U.S. Census Bureau ACS 5-year ${meta.acsVintage - ACS_WINDOW_YEARS + 1}-${meta.acsVintage}`)
  }
  if (meta.hpiYear) parts.push(`FHFA HPI ${meta.hpiYear}`)
  return `Source: ${parts.join('; ')}`
}

const DATE_FORMAT: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' }

/**
 * The data date. A timestamp is shown in the given time zone (the visitor's by default in a browser),
 * since the UTC date can still be tomorrow for a visitor in the US; a bare date has no time to convert.
 */
export function formatMetaDate(iso: string | null, timeZone?: string): string | null {
  if (!iso) return null
  const bareDate = /^\d{4}-\d{2}-\d{2}$/.test(iso)
  const date = new Date(bareDate ? `${iso}T00:00:00Z` : iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-US', { ...DATE_FORMAT, timeZone: bareDate ? 'UTC' : timeZone })
}

export function describeVintages(meta: DataMeta): string | null {
  return meta.acsVintage || meta.hpiYear ? formatAttribution(meta).replace(/^Source: /, '') : null
}
