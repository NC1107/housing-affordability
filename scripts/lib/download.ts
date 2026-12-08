const MAX_ATTEMPTS = 4
const USER_AGENT = 'affordzip-data-pipeline'

export const MB = 1024 * 1024

export interface DownloadOptions {
  label: string
  /** Hard cap on the response body; larger responses are rejected without being buffered. */
  maxBytes: number
  /** Covers connecting and reading the whole body. */
  timeoutMs: number
  headers?: Record<string, string>
  method?: 'GET' | 'POST'
  body?: string
}

class NonRetryableError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function readCapped(res: Response, maxBytes: number, label: string): Promise<Buffer> {
  const declared = Number(res.headers.get('content-length'))
  if (declared > maxBytes) throw new NonRetryableError(`${label}: ${declared} bytes exceeds the ${maxBytes} byte cap`)
  if (!res.body) return Buffer.alloc(0)

  const chunks: Uint8Array[] = []
  let received = 0
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    received += chunk.byteLength
    if (received > maxBytes) throw new NonRetryableError(`${label}: response exceeds the ${maxBytes} byte cap`)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function downloadBuffer(url: string, options: DownloadOptions): Promise<Buffer> {
  const { label, maxBytes, timeoutMs, headers, method, body } = options
  let lastError: Error | undefined
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        body,
        redirect: 'follow',
        headers: { 'User-Agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (res.ok) return await readCapped(res, maxBytes, label)
      lastError = new Error(`${label}: HTTP ${res.status} ${res.statusText} (${url})`)
      if (res.status !== 429 && res.status < 500) throw new NonRetryableError(lastError.message)
    } catch (err) {
      if (err instanceof NonRetryableError) throw err
      lastError = err as Error
    }
    if (attempt < MAX_ATTEMPTS) {
      const delay = 1000 * 2 ** (attempt - 1)
      console.warn(`  ${label} failed (${lastError?.message}); retry ${attempt}/${MAX_ATTEMPTS - 1} in ${delay} ms`)
      await sleep(delay)
    }
  }
  throw new Error(`Giving up on ${label} after ${MAX_ATTEMPTS} attempts: ${lastError?.message}`)
}

export async function downloadText(url: string, options: DownloadOptions): Promise<string> {
  return (await downloadBuffer(url, options)).toString('utf8')
}

export async function downloadJson(url: string, options: DownloadOptions): Promise<unknown> {
  return JSON.parse(await downloadText(url, options))
}
