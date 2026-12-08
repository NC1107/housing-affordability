import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DataMeta } from '../types'
import { formatAttribution } from '../utils/format'

const EMPTY_META: DataMeta = { acsVintage: null, hpiYear: null, fetchedAt: null, sources: [] }

export function readDataMeta(): DataMeta {
  try {
    const raw = readFileSync(join(process.cwd(), 'public', 'data', 'housing-data.json'), 'utf8')
    const meta = (JSON.parse(raw) as { _meta?: Partial<DataMeta> })._meta
    return meta ? { ...EMPTY_META, ...meta } : EMPTY_META
  } catch {
    return EMPTY_META
  }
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
