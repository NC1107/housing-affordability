/**
 * Post-deploy smoke check: the commute data set must be live, because the app hides the work ZIP
 * input when meta.json is missing and a missing shard silently disables the filter for a metro.
 *
 * Usage: npm run smoke -- https://affordzip.com
 */
import { SMOKE_SHARDS, checkCommuteDeployment } from './lib/smoke'

const baseUrl = process.argv[2] ?? process.env.SMOKE_URL ?? 'https://affordzip.com'

const failures = await checkCommuteDeployment(baseUrl, fetch)
if (failures.length > 0) {
  console.error(`Commute smoke check failed for ${baseUrl}:`)
  for (const failure of failures) console.error(`  ${failure}`)
  process.exit(1)
}
console.log(`Commute smoke check passed for ${baseUrl}: meta.json and ${SMOKE_SHARDS.length} metro shards`)
