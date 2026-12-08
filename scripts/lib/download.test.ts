import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { downloadBuffer, downloadText } from './download'

let server: Server
let base: string

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === '/ok') return void res.end('hello')
    if (req.url === '/big') return void res.end(Buffer.alloc(5000))
    if (req.url === '/missing') {
      res.statusCode = 404
      return void res.end('nope')
    }
    if (req.url === '/hang') return
    res.statusCode = 500
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.closeAllConnections()
  server.close()
})

const options = { label: 'test', maxBytes: 1000, timeoutMs: 500 }

describe('download', () => {
  it('returns bodies under the cap', async () => {
    expect(await downloadText(`${base}/ok`, options)).toBe('hello')
  })

  it('rejects bodies over the cap without retrying', async () => {
    await expect(downloadBuffer(`${base}/big`, options)).rejects.toThrow(/cap/)
  })

  it('does not retry client errors', async () => {
    await expect(downloadBuffer(`${base}/missing`, options)).rejects.toThrow(/HTTP 404/)
  })

  it('aborts a response that never arrives', async () => {
    await expect(downloadBuffer(`${base}/hang`, { ...options, timeoutMs: 100 })).rejects.toThrow()
  }, 20000)
})
