/** Work-ZIP prefixes of large metros: New York, Los Angeles, Chicago, Houston, Atlanta, Miami, Denver, Washington. */
export const SMOKE_SHARDS = ['100', '900', '606', '770', '303', '331', '802', '200'] as const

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

/** Returns one message per problem; an empty list means the commute data is live. */
export async function checkCommuteDeployment(baseUrl: string, fetcher: Fetcher): Promise<string[]> {
  const base = baseUrl.replace(/\/$/, '')
  const failures: string[] = []

  const meta = await readJson(fetcher, `${base}/data/commute/meta.json`)
  if ('failure' in meta) failures.push(meta.failure)

  for (const prefix of SMOKE_SHARDS) {
    const shard = await readJson(fetcher, `${base}/data/commute/${prefix}.json`)
    if ('failure' in shard) {
      failures.push(shard.failure)
      continue
    }
    const entries = shard.body && typeof shard.body === 'object' ? Object.values(shard.body) : []
    if (entries.length === 0) failures.push(`${base}/data/commute/${prefix}.json has no work ZIPs`)
  }
  return failures
}
