import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveDataFile, type DataMeta, type HousingRecord } from '../shared/dataContract'
import { decodeHousingFile } from '../shared/housingFile'
import manifest from './dataManifest.json'

export interface HousingData {
  meta: DataMeta
  records: HousingRecord[]
}

let cache: HousingData | null = null

/** Reads and decodes the shipped housing data once per process. Throws when it is missing, so a build never ships without it. */
export function readHousingData(): HousingData {
  if (cache) return cache
  const path = join(process.cwd(), 'public', 'data', resolveDataFile(manifest, 'housing-data'))
  cache = decodeHousingFile(JSON.parse(readFileSync(path, 'utf8')))
  return cache
}
