import { handleAfford, type AffordFormat } from './handler'

interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

interface PagesContext {
  request: Request
  env: { ASSETS: { fetch(request: Request): Promise<Response> } }
  waitUntil: (work: Promise<unknown>) => void
}

function edgeCache(): EdgeCache | undefined {
  return (globalThis as { caches?: { default?: EdgeCache } }).caches?.default
}

/** The Pages Function entry for one format; the data files come from the site's own static assets. */
export function affordRoute(format: AffordFormat) {
  return ({ request, env, waitUntil }: PagesContext) =>
    handleAfford(
      request,
      { fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))), cache: edgeCache(), waitUntil },
      format,
    )
}
