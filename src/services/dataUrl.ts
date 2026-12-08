import { resolveDataFile } from '../shared/dataContract'
import manifest from '../data/dataManifest.json'

/** URL of a shipped data file by key, e.g. "housing-data" or "zcta/CA". Names carry a content fingerprint. */
export function dataUrl(key: string): string {
  return `${import.meta.env.BASE_URL}data/${resolveDataFile(manifest, key)}`
}
