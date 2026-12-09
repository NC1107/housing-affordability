// Serves a built site directory and answers /afford and /afford.json with the same handler the Pages Function uses.
// Astro's own preview server cannot run Pages Functions, so the browser tests use this to see the real answer pages.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { handleAfford } from '../src/afford/handler'

const [dir = 'dist', portArg = '4973'] = process.argv.slice(2)
const root = join(process.cwd(), dir)

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
}

function resolveFile(pathname: string): string | null {
  const clean = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '')
  for (const candidate of [join(root, clean), join(root, `${clean}.html`)]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

const fetchAsset = async (path: string) => {
  const file = resolveFile(path)
  return file ? new Response(readFileSync(file)) : new Response('not found', { status: 404 })
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
  let response: Response
  if (url.pathname === '/afford' || url.pathname === '/afford.json') {
    response = await handleAfford(new Request(url, { method: req.method }), { fetchAsset }, url.pathname === '/afford' ? 'html' : 'json')
  } else {
    const file = resolveFile(url.pathname === '/' ? '/index' : url.pathname)
    response = file ? new Response(readFileSync(file), { headers: { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' } }) : new Response('not found', { status: 404 })
  }
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(Number(portArg), '127.0.0.1', () => console.log(`afford preview on ${portArg}`))
