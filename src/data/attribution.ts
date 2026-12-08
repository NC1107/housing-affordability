import { ACS_WINDOW_YEARS, type DataMeta } from '../shared/dataContract'

export function formatAttribution(meta: Pick<DataMeta, 'acsVintage' | 'hpiYear'>): string {
  const parts: string[] = []
  if (meta.acsVintage) {
    parts.push(`U.S. Census Bureau ACS 5-year ${meta.acsVintage - ACS_WINDOW_YEARS + 1}-${meta.acsVintage}`)
  }
  if (meta.hpiYear) parts.push(`FHFA HPI ${meta.hpiYear}`)
  return `Source: ${parts.join('; ')}`
}

export function formatMetaDate(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
}

export function describeVintages(meta: DataMeta): string | null {
  return meta.acsVintage || meta.hpiYear ? formatAttribution(meta).replace(/^Source: /, '') : null
}
