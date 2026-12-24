// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { gunzipSync } from 'node:zlib'
import Fastify from 'fastify'
import { packWebFiles, serveWebFiles } from '../web-files.ts'

const SCRIPT = 'export const a = 1\n'.repeat(200)
const site = async (t: { after: (fn: () => void) => void }, demoData = true) => {
  const root = mkdtempSync(join(tmpdir(), 'web-files-'))
  mkdirSync(join(root, 'assets')); mkdirSync(join(root, 'landing'))
  writeFileSync(join(root, 'index.html'), '<!doctype html>' + ' '.repeat(2000))
  writeFileSync(join(root, 'assets/main-1a2b3c4d.js'), SCRIPT)
  writeFileSync(join(root, 'assets/tiny-1a2b3c4d.js'), 'a')
  writeFileSync(join(root, 'assets/font-1a2b3c4d.woff2'), 'x'.repeat(5000))
  writeFileSync(join(root, 'landing/mau.json'), '{}'.padEnd(3000))
  await packWebFiles(root)
  const app = Fastify()
  serveWebFiles(app, root, demoData)
  t.after(() => { void app.close(); rmSync(root, { recursive: true, force: true }) })
  return (url: string, encoding?: string) => app.inject({ url, headers: encoding ? { 'accept-encoding': encoding } : {} })
}

test('a browser gets the packed file, and one that asks for none gets the plain one', async (t) => {
  const get = await site(t)
  const br = await get('/assets/main-1a2b3c4d.js', 'gzip, deflate, br')
  assert.equal(br.headers['content-encoding'], 'br')
  assert.match(String(br.headers['content-type']), /javascript/)
  assert.ok(br.rawPayload.length < SCRIPT.length / 5)
  assert.match(String(br.headers.vary), /accept-encoding/i)
  const gz = await get('/assets/main-1a2b3c4d.js', 'gzip')
  assert.equal(gz.headers['content-encoding'], 'gzip')
  assert.equal(gunzipSync(gz.rawPayload).toString(), SCRIPT)
  const plain = await get('/assets/main-1a2b3c4d.js')
  assert.equal(plain.headers['content-encoding'], undefined)
  assert.equal(plain.body, SCRIPT)
})

test('what cannot get smaller is sent as it is', async (t) => {
  const get = await site(t)
  for (const file of ['tiny-1a2b3c4d.js', 'font-1a2b3c4d.woff2']) assert.equal((await get('/assets/' + file, 'br')).headers['content-encoding'], undefined, file)
})

test('a file whose name changes with its content is kept for good; a page is asked for again each time', async (t) => {
  const get = await site(t)
  assert.equal((await get('/assets/main-1a2b3c4d.js', 'br')).headers['cache-control'], 'public, max-age=31536000, immutable')
  for (const url of ['/', '/index.html', '/landing/mau.json']) assert.equal((await get(url, 'br')).headers['cache-control'], 'no-cache', url)
})

test('a clean installation does not serve the sample of the landing page, packed or not', async (t) => {
  const get = await site(t, false)
  for (const url of ['/landing/mau.json', '/landing/mau.json.gz', '/landing/mau.json.br']) assert.equal((await get(url, 'br, gzip')).statusCode, 404, url)
})
