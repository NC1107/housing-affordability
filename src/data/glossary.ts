import entries from './glossary.json'

export interface GlossaryEntry {
  id: string
  term: string
  /** One or two sentences for popovers. */
  short: string
  /** Full text for the glossary page. */
  definition: string
  formula?: string
  related: string[]
}

export const GLOSSARY: readonly GlossaryEntry[] = entries as GlossaryEntry[]

const byId = new Map(GLOSSARY.map((entry) => [entry.id, entry]))

export function getGlossaryEntry(id: string): GlossaryEntry | undefined {
  return byId.get(id)
}

export function glossaryHref(id: string): string {
  return `/glossary#${id}`
}
