import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface BuildTimeMeta {
  fetchedAt: string | null
}

// The housing file is large, so only the leading _meta object is parsed.
export function readDataMeta(): BuildTimeMeta {
  try {
    const raw = readFileSync(join(process.cwd(), 'public', 'data', 'housing-data.json'), 'utf8')
    const match = raw.match(/"_meta":(\{[^}]*\})/)
    if (!match) return { fetchedAt: null }
    const meta = JSON.parse(match[1]) as { fetchedAt?: string | null }
    return { fetchedAt: meta.fetchedAt ?? null }
  } catch {
    return { fetchedAt: null }
  }
}

export function formatMetaDate(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
}
