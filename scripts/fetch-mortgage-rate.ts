/**
 * Refreshes src/data/mortgageRate.json from Freddie Mac's weekly survey, the figure the form falls back to
 * when the live endpoint cannot be reached. Run before a deploy; a failed download leaves the old file in place.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PMMS_CSV_URL, parsePmmsCsv } from '../src/shared/mortgageRate'
import { downloadBuffer, MB } from './lib/download'

const OUTPUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'mortgageRate.json')

async function main() {
  const csv = (await downloadBuffer(PMMS_CSV_URL, { label: 'Freddie Mac PMMS history', maxBytes: 2 * MB, timeoutMs: 30_000 })).toString('utf8')
  const rate = parsePmmsCsv(csv)
  if (!rate) throw new Error('The Freddie Mac file has no usable 30-year rate; its layout may have changed.')
  fs.writeFileSync(OUTPUT, `${JSON.stringify(rate, null, 2)}\n`)
  console.log(`Mortgage rate: ${rate.rate30}% 30-year (${rate.rate15 ?? 'no'} 15-year) as of ${rate.asOf}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
