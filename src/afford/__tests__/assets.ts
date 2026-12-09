import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GET as metroZips } from '../../pages/metro-zips.json'
import type { AssetFetch } from '../answer'

const ROOT = process.cwd()

let metroZipsBody: string | null = null

/** Serves the shipped data files, the metro ZIP list and, when a build exists, the shell page, as the deployed site would. */
export function shippedAssets(options: { shellDir?: string } = {}): AssetFetch {
  return async (path) => {
    if (path === '/metro-zips.json') {
      metroZipsBody ??= await (await metroZips({} as Parameters<typeof metroZips>[0])).text()
      return new Response(metroZipsBody, { headers: { 'Content-Type': 'application/json' } })
    }
    const file = path === '/afford-shell' ? join(ROOT, options.shellDir ?? 'dist', 'afford-shell.html') : join(ROOT, 'public', path)
    if (!existsSync(file)) return new Response('not found', { status: 404 })
    return new Response(readFileSync(file))
  }
}
