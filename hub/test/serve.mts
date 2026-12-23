// SPDX-License-Identifier: Apache-2.0
// The hub as visitors meet it, without Cloudflare: the real worker on an in-memory database plus the built pages (run `npm run build` first).
// For the browser proofs in docs/product-rediscovery/proof, and by hand: node --import ./test/resolve-hub.mts test/serve.mts 5338
import type { ExecutionContext } from '@cloudflare/workers-types'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import worker from '../src/worker/index.ts'
import type { HubEnv } from '../src/worker/types.ts'
import { makeEnv } from './helpers.ts'

const dist = new URL('../dist/', import.meta.url)
const TYPES: Record<string, string> = { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', woff: 'font/woff', html: 'text/html; charset=utf-8' }
// The headers the pages get in production.
const HEADERS = Object.fromEntries([...readFileSync(new URL('../public/_headers', import.meta.url), 'utf8').matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]]))

export async function serveHub(port = 0): Promise<{ env: HubEnv; url: string; close: () => void }> {
  const env = await makeEnv()
  const server = createServer(async (req, reply) => {
    const url = new URL(req.url!, 'http://' + req.headers.host)
    if (/^\/(api|auth|catalog)\//.test(url.pathname)) {
      const chunks: Buffer[] = []
      for await (const c of req) chunks.push(c as Buffer)
      const res = await worker.fetch(new Request(url, { method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? Buffer.concat(chunks) : undefined }), env, {} as ExecutionContext)
      reply.writeHead(res.status, Object.fromEntries(res.headers))
      return reply.end(Buffer.from(await res.arrayBuffer()))
    }
    const name = /^\/assets\/[\w.-]+$/.exec(url.pathname)?.[0].slice(1)
    const file = name && existsSync(new URL(name, dist)) ? name : 'index.html'
    reply.writeHead(200, { ...HEADERS, 'content-type': TYPES[file.split('.').at(-1)!] ?? 'application/octet-stream' })
    reply.end(readFileSync(new URL(file, dist)))
  })
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done))
  return { env, url: `http://localhost:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close() } }
}

if (import.meta.main) console.log((await serveHub(Number(process.argv[2] ?? 5338))).url)
