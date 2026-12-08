/** Work-ZIP prefixes of large metros: New York, Los Angeles, Chicago, Houston, Atlanta, Miami, Denver, Washington. */
export const SMOKE_SHARDS = ['100', '900', '606', '770', '303', '331', '802', '200'] as const

/** Drive minutes the routing setup itself gives for well-known ZIP pairs (it runs slower than mapping apps' no-traffic times), to catch a data set that is empty, mis-scaled or fabricated. */
export const REFERENCE_PAIRS = [
  { work: '77002', home: '77494', minutes: 49 },
  { work: '90012', home: '90210', minutes: 40 },
  { work: '60601', home: '60540', minutes: 51 },
] as const

/** The slider's 60 minutes of off-peak time is 84 route minutes at the bias of 1.4, so older data that stops at 60 would silently shrink every commute zone. */
const MIN_ROUTE_MINUTES = 84
const REFERENCE_TOLERANCE = 0.4
const MAX_META_AGE_DAYS = 540
const FIXTURE_SOURCE = /fixture|test data|not real/i

type Fetcher = (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>

async function readJson(fetcher: Fetcher, url: string): Promise<{ failure: string } | { body: unknown }> {
  try {
    const res = await fetcher(url)
    if (!res.ok) return { failure: `${url} answered ${res.status}` }
    return { body: await res.json() }
  } catch (err) {
    return { failure: `${url} could not be read: ${(err as Error).message}` }
  }
}

/** Rejects the test fixture and stale or undated metadata; returns one message per problem. */
export function validateCommuteMeta(meta: unknown, now = new Date()): string[] {
  if (typeof meta !== 'object' || meta === null) return ['meta.json is not an object']
  const { source, generatedAt, maxMinutes } = meta as { source?: unknown; generatedAt?: unknown; maxMinutes?: unknown }
  const problems: string[] = []
  if (typeof source !== 'string' || source.trim() === '') problems.push('meta.json has no source')
  else if (FIXTURE_SOURCE.test(source)) problems.push(`meta.json is the test fixture ("${source}")`)
  const generated = typeof generatedAt === 'string' ? new Date(generatedAt) : null
  if (!generated || Number.isNaN(generated.getTime())) problems.push('meta.json has no valid generatedAt')
  else {
    const ageDays = (now.getTime() - generated.getTime()) / 86_400_000
    if (ageDays < -1) problems.push('meta.json generatedAt is in the future')
    if (ageDays > MAX_META_AGE_DAYS) problems.push(`meta.json is ${Math.round(ageDays)} days old`)
  }
  if (typeof maxMinutes !== 'number' || maxMinutes < MIN_ROUTE_MINUTES) problems.push(`meta.json maxMinutes is ${String(maxMinutes)}, expected at least ${MIN_ROUTE_MINUTES}`)
  return problems
}

function checkReferencePairs(shards: Map<string, unknown>): string[] {
  const failures: string[] = []
  for (const { work, home, minutes } of REFERENCE_PAIRS) {
    const shard = shards.get(work.slice(0, 3)) as Record<string, Record<string, number>> | undefined
    if (!shard) continue
    const found = shard[work]?.[home]
    if (found === undefined) failures.push(`reference pair ${work} to ${home} is missing (expected about ${minutes} minutes)`)
    else if (Math.abs(found - minutes) > minutes * REFERENCE_TOLERANCE) failures.push(`reference pair ${work} to ${home} is ${found} minutes, expected ${minutes} within 40%`)
  }
  return failures
}

/** Returns one message per problem; an empty list means the commute data is live. */
export async function checkCommuteDeployment(baseUrl: string, fetcher: Fetcher, now = new Date()): Promise<string[]> {
  const base = baseUrl.replace(/\/$/, '')
  const failures: string[] = []

  const meta = await readJson(fetcher, `${base}/data/commute/meta.json`)
  if ('failure' in meta) failures.push(meta.failure)
  else failures.push(...validateCommuteMeta(meta.body, now))

  const shards = new Map<string, unknown>()
  for (const prefix of SMOKE_SHARDS) {
    const shard = await readJson(fetcher, `${base}/data/commute/${prefix}.json`)
    if ('failure' in shard) {
      failures.push(shard.failure)
      continue
    }
    shards.set(prefix, shard.body)
    const entries = shard.body && typeof shard.body === 'object' ? Object.values(shard.body) : []
    if (entries.length === 0) failures.push(`${base}/data/commute/${prefix}.json has no work ZIPs`)
  }
  failures.push(...checkReferencePairs(shards))
  return failures
}
