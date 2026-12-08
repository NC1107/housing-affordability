import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HOUSING_NATIONAL_KEY, housingShardKey, resolveDataFile, type DataMeta, type HousingRecord } from '../shared/dataContract'
import { decodeNationalFile, decodeStateFile, joinHousingData, shardCodes } from '../shared/housingFile'
import manifest from './dataManifest.json'

export interface HousingData {
  meta: DataMeta
  records: HousingRecord[]
}

let cache: HousingData | null = null

function readDataJson(key: string): unknown {
  const path = join(process.cwd(), 'public', 'data', resolveDataFile(manifest, key))
  return JSON.parse(readFileSync(path, 'utf8'))
}

/** Reads and joins the shipped national file and every state file once per process. Throws when any is missing, so a build never ships without them. */
export function readHousingData(): HousingData {
  if (cache) return cache
  const { file } = decodeNationalFile(readDataJson(HOUSING_NATIONAL_KEY))
  const shards = new Map(shardCodes(file).map((code) => [code, decodeStateFile(readDataJson(housingShardKey(code)))]))
  cache = { meta: file.meta, records: joinHousingData(file, shards) }
  return cache
}
