/**
 * Commute data smoke check: the data set must be real and complete, because the app hides the work ZIP
 * input when meta.json is missing and a missing shard silently disables the filter for a metro.
 *
 * Usage: npm run smoke -- https://affordzip.com
 *        npm run smoke -- --dir public     (the files about to be deployed)
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SMOKE_SHARDS, checkCommuteDeployment } from './lib/smoke'

const dirFlag = process.argv.indexOf('--dir')
const dir = dirFlag >= 0 ? process.argv[dirFlag + 1] : null
const baseUrl = dir ?? process.argv[2] ?? process.env.SMOKE_URL ?? 'https://affordzip.com'

const fromDisk = async (url: string) => {
  try {
    const body = JSON.parse(await readFile(join(dir!, url.slice(url.indexOf('/data/') + 1)), 'utf8')) as unknown
    return { ok: true, status: 200, json: async () => body }
  } catch {
    return { ok: false, status: 404, json: async () => ({}) }
  }
}

const failures = await checkCommuteDeployment(dir ? 'local' : baseUrl, dir ? fromDisk : fetch)
if (failures.length > 0) {
  console.error(`Commute smoke check failed for ${baseUrl}:`)
  for (const failure of failures) console.error(`  ${failure}`)
  process.exit(1)
}
console.log(`Commute smoke check passed for ${baseUrl}: real meta.json, ${SMOKE_SHARDS.length} metro shards and reference pairs`)
