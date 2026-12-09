import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { APIRoute } from 'astro'
import { loadMetroPages } from '../data/metros'
import type { MetroZipFile } from '../afford/answer'

interface MetroFileEntry {
  cbsaCode: string
  zips: string[]
}

// The /afford function counts a metro's ZIP codes from this list instead of carrying a second copy of the metro data.
export const GET: APIRoute = () => {
  const entries = JSON.parse(readFileSync(join(process.cwd(), 'build-data', 'metros.json'), 'utf8')) as MetroFileEntry[]
  const metros: MetroZipFile['metros'] = {}
  for (const page of loadMetroPages()) {
    const entry = entries.find((candidate) => candidate.cbsaCode === page.cbsaCode)
    if (!entry) throw new Error(`CBSA ${page.cbsaCode} is missing from metros.json`)
    metros[page.slug] = { label: page.label, title: page.title, states: page.states, zips: [...entry.zips].sort() }
  }
  return new Response(JSON.stringify({ metros } satisfies MetroZipFile), { headers: { 'Content-Type': 'application/json; charset=utf-8' } })
}
