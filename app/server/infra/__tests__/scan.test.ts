// SPDX-License-Identifier: Apache-2.0
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import type { AddressInfo, Server } from 'node:net'
import { scanBuffer, screenUpload } from '../scan.ts'
import { HttpError } from '../../errors.ts'

const servers: Server[] = []
afterEach(() => { for (const s of servers.splice(0)) s.close(); delete process.env.SCAN_URL; delete process.env.SCAN_FAIL })

// A fake clamd: collects the INSTREAM payload and answers with `reply` (null = never answers).
async function clamd(reply: string | null) {
  const got: Buffer[] = []
  const server = createServer((sock) => {
    sock.on('data', (d) => {
      got.push(d)
      if (reply !== null && Buffer.concat(got).subarray(-4).equals(Buffer.alloc(4))) sock.end(reply + '\0')
    })
  })
  servers.push(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  return { url: `tcp://127.0.0.1:${(server.address() as AddressInfo).port}`, got }
}
const log = () => { const calls: object[] = []; return { calls, warn: (o: object) => { calls.push(o) } } }
const opts = (l: ReturnType<typeof log>) => ({ name: 'a.pdf', user: 'sv1', log: l, timeoutMs: 200 })

test('a clean file is streamed in clamd INSTREAM framing', async () => {
  const c = await clamd('stream: OK')
  const body = Buffer.alloc(150_000, 7)
  assert.deepEqual(await scanBuffer(body, c.url), { clean: true })
  const all = Buffer.concat(c.got)
  assert.equal(all.subarray(0, 10).toString('latin1'), 'zINSTREAM\0')
  assert.equal(all.readUInt32BE(10), 64 * 1024) // first chunk
  assert.equal(all.length, 10 + 3 * 4 + 150_000 + 4) // 3 chunks, then the zero terminator
})

test('a FOUND reply is rejected with the signature, logged, and nothing is stored', async () => {
  const c = await clamd('stream: Test.Signature.UNOFFICIAL FOUND')
  process.env.SCAN_URL = c.url
  const l = log()
  await assert.rejects(screenUpload(Buffer.from('x'), opts(l)), (e: HttpError) => e.status === 422 && /mã độc/.test(e.message) && e.message.includes('Test.Signature.UNOFFICIAL'))
  assert.deepEqual(l.calls.map((o) => ({ ...o })), [{ file: 'a.pdf', user: 'sv1', signature: 'Test.Signature.UNOFFICIAL' }])
})

test('without SCAN_URL nothing is scanned', async () => {
  await screenUpload(Buffer.from('x'), opts(log()))
})

test('a clean reply lets the upload through', async () => {
  process.env.SCAN_URL = (await clamd('stream: OK')).url
  await screenUpload(Buffer.from('x'), opts(log()))
})

test('a scanner that never answers fails closed by default', async () => {
  process.env.SCAN_URL = (await clamd(null)).url
  await assert.rejects(screenUpload(Buffer.from('x'), opts(log())), (e: HttpError) => e.status === 503 && /chưa kiểm dịch được/i.test(e.message))
})

test('an unreachable scanner fails closed, and a size-limit ERROR counts as a failure', async () => {
  process.env.SCAN_URL = 'tcp://127.0.0.1:1'
  await assert.rejects(screenUpload(Buffer.from('x'), opts(log())), (e: HttpError) => e.status === 503)
  process.env.SCAN_URL = (await clamd('INSTREAM size limit exceeded. ERROR')).url
  await assert.rejects(screenUpload(Buffer.from('x'), opts(log())), (e: HttpError) => e.status === 503)
})

test('SCAN_FAIL=open stores the file and logs a warning', async () => {
  process.env.SCAN_URL = (await clamd(null)).url
  process.env.SCAN_FAIL = 'open'
  const l = log()
  await screenUpload(Buffer.from('x'), opts(l))
  assert.equal(l.calls.length, 1)
  assert.deepEqual([(l.calls[0] as { file: string }).file, (l.calls[0] as { user: string }).user], ['a.pdf', 'sv1'])
})

test('the timeout is a deadline for the whole scan: a scanner trickling bytes is still cut off', async () => {
  const server = createServer((sock) => { const i = setInterval(() => sock.write('.'), 20); sock.on('close', () => clearInterval(i)); sock.on('error', () => {}) })
  servers.push(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const t0 = Date.now()
  await assert.rejects(scanBuffer(Buffer.from('x'), `tcp://127.0.0.1:${(server.address() as AddressInfo).port}`, 300), /timeout/)
  assert.ok(Date.now() - t0 < 1500)
})

test('a malformed SCAN_URL is a scanner failure, not a crash', async () => {
  process.env.SCAN_URL = 'clamav:3310'
  await assert.rejects(screenUpload(Buffer.from('x'), opts(log())), (e: HttpError) => e.status === 503)
})
