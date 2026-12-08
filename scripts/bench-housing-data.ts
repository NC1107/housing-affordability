/**
 * Reports the shipped housing data's raw and brotli size and the time to parse and decode it,
 * which is what the browser does before the first search can run.
 *
 * Usage: npm run bench-data
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { brotliCompressSync, constants } from 'zlib'
import { resolveDataFile } from '../src/shared/dataContract'
import { decodeHousingFile } from '../src/shared/housingFile'
import manifest from '../src/data/dataManifest.json'
import { PUBLIC_DATA_DIR } from './lib/dataFiles'

const RUNS = 11

const bytes = readFileSync(join(PUBLIC_DATA_DIR, resolveDataFile(manifest, 'housing-data')))
const brotli = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })

const timings: number[] = []
let entries = 0
for (let run = 0; run < RUNS; run++) {
  const start = performance.now()
  const { records } = decodeHousingFile(JSON.parse(bytes.toString('utf8')))
  entries = records.filter((r) => r.medianHomeValue !== null || r.medianRent !== null).length
  timings.push(performance.now() - start)
}
timings.sort((a, b) => a - b)

console.log(`raw ${bytes.length} bytes, brotli ${brotli.length} bytes, ${entries} entries`)
console.log(`parse + decode median ${timings[Math.floor(RUNS / 2)].toFixed(1)} ms (min ${timings[0].toFixed(1)} ms)`)
