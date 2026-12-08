import { existsSync, readdirSync, rmSync } from 'fs'
import { join } from 'path'
import type { DataMeta, HousingRecord } from '../../src/shared/dataContract'
import { splitHousingData } from '../../src/shared/housingFile'
import { PUBLIC_DATA_DIR, updateManifest, writeFingerprinted } from './dataFiles'

const HOUSING_PREFIX = 'housing/'

/** Writes the national, tier, search and per-state files and points the manifest at them. Returns the byte size of each file. */
export function writeHousingFiles(meta: DataMeta, records: readonly HousingRecord[]): Record<string, number> {
  const { files } = splitHousingData(meta, records)
  const names: Record<string, string> = {}
  const sizes: Record<string, number> = {}
  for (const [key, file] of Object.entries(files)) {
    const json = JSON.stringify(file)
    names[key] = writeFingerprinted(key, json)
    sizes[key] = Buffer.byteLength(json)
  }
  removeLegacyHousingFiles()
  updateManifest(names, HOUSING_PREFIX, ['housing-data'])
  return sizes
}

/** The single national file from before the data was split. */
function removeLegacyHousingFiles(): void {
  if (!existsSync(PUBLIC_DATA_DIR)) return
  for (const file of readdirSync(PUBLIC_DATA_DIR)) {
    if (/^housing-data\.[0-9a-f]+\.json$/.test(file)) rmSync(join(PUBLIC_DATA_DIR, file))
  }
}
