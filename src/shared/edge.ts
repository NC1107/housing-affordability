export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

/** Function responses get no public/_headers, so every one carries its own security and cache headers. */
export function reply(status: number, body: unknown, cacheSeconds = 0, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  })
}

// A broken cache must cost a lookup, never the answer.
export async function readCache(cache: EdgeCache | undefined, key: Request): Promise<Response | undefined> {
  try {
    return await cache?.match(key)
  } catch {
    return undefined
  }
}

export async function writeCache(cache: EdgeCache, key: Request, response: Response): Promise<void> {
  try {
    await cache.put(key, response)
  } catch {
    // The visitor already has the answer; losing the cached copy only costs a repeat lookup.
  }
}

export function edgeCache(): EdgeCache | undefined {
  return (globalThis as { caches?: { default?: EdgeCache } }).caches?.default
}

// The runtime rejects a global fetch called without the global as `this`, so it cannot be passed around bare.
export const upstreamFetch: typeof fetch = (input, init) => fetch(input, init)

/** Names this site to the services it calls, as their usage policies ask, without naming any visitor. */
export const CLIENT_NAME = 'AffordZip/1.0 (+https://affordzip.com)'
