/**
 * Reports each shipped housing file's raw and brotli size and the time to parse and decode it,
 * which is what the browser pays when the view that needs the file is first used.
 *
 * Usage: npm run bench-data
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { brotliCompressSync, constants } from 'zlib'
import {
  HOUSING_NATIONAL_KEY,
  HOUSING_SEARCH_KEY,
  HOUSING_TIERS_KEY,
  housingShardKey,
  resolveDataFile,
} from '../src/shared/dataContract'
import { decodeNationalFile, decodeSearchFile, decodeStateFile, decodeTierFile } from '../src/shared/housingFile'
import manifest from '../src/data/dataManifest.json'
import { PUBLIC_DATA_DIR } from './lib/dataFiles'

const RUNS = 11

function bench(label: string, key: string, decode: (raw: unknown) => { length: number } | unknown) {
  const bytes = readFileSync(join(PUBLIC_DATA_DIR, resolveDataFile(manifest, key)))
  const brotli = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })
  const timings: number[] = []
  for (let run = 0; run < RUNS; run++) {
    const start = performance.now()
    decode(JSON.parse(bytes.toString('utf8')))
    timings.push(performance.now() - start)
  }
  timings.sort((a, b) => a - b)
  console.log(
    `${label.padEnd(10)} raw ${String(bytes.length).padStart(8)} B  brotli ${String(brotli.length).padStart(7)} B  parse + decode median ${timings[Math.floor(RUNS / 2)].toFixed(1)} ms`,
  )
}

bench('national', HOUSING_NATIONAL_KEY, decodeNationalFile)
bench('tiers', HOUSING_TIERS_KEY, decodeTierFile)
bench('search', HOUSING_SEARCH_KEY, decodeSearchFile)
for (const code of ['TX', 'CA', 'WY']) bench(code, housingShardKey(code), decodeStateFile)
