// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import worker from '../src/worker/index.ts'
import { loadKey } from '../src/worker/sign.ts'
import { fakeD1 } from './fake-d1.ts'

const root = new URL('../../', import.meta.url)
export const mstText = readFileSync(new URL('catalog/plugins/mst-check/1.0.0/plugin.json', root), 'utf8')

export async function makeEnv() {
  const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' })
  return { DB: fakeD1(), HUB_SIGNING_KEY: pem, HUB_KEY_ID: (await loadKey(pem)).keyId, HUB_NAME: 'Kho cộng đồng PlacetFlow',
    SESSION_SECRET: 's'.repeat(32), HUB_MAINTAINERS: '9', HUB_TEST_LOGIN: '1' }
}

export async function login(env, id, name) {
  const res = await worker.fetch(new Request(`http://localhost:8787/auth/test?id=${id}&login=${name}`), env, {})
  return res.headers.get('set-cookie').split(';')[0]
}

export async function call(env, method, path, { cookie, body, headers = {} } = {}) {
  const h = {
    ...(cookie && { cookie }),
    ...(method === 'POST' && { origin: 'http://localhost:8787', 'content-type': 'application/json' }),
    ...(method === 'DELETE' && { origin: 'http://localhost:8787' }),
    ...headers,
  }
  const res = await worker.fetch(new Request('http://localhost:8787' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env, {})
  const raw = new Uint8Array(await res.arrayBuffer())
  const text = new TextDecoder().decode(raw)
  let json = null
  try { json = JSON.parse(text) } catch { /* not JSON */ }
  return { status: res.status, json, text, raw, headers: res.headers }
}

// The repo pack flattened the way the core's file picker gives it, without staff and with empty heads.
export function repoPackFiles() {
  const dir = new URL('app/goi/doanh-nghiep/', root), proc = new URL('processes/', dir)
  const files = ['goi.json', 'don-vi.csv', 'dinh-muc.csv'].map((name) => ({ name, content: readFileSync(new URL(name, dir), 'utf8') }))
  for (const n of readdirSync(proc).filter((n) => n.endsWith('.bpmn20.xml') || n.endsWith('.dmn'))) files.push({ name: n, content: readFileSync(new URL(n, proc), 'utf8') })
  const units = files.find((f) => f.name === 'don-vi.csv')
  units.content = units.content.split('\n').map((l, i) => (i === 0 || !l.trim() ? l : l.split(',').slice(0, 2).join(',') + ',')).join('\n')
  return files
}
