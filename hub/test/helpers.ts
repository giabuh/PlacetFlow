// SPDX-License-Identifier: Apache-2.0
import type { ExecutionContext } from '@cloudflare/workers-types'
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import worker from '../src/worker/index.ts'
import { loadKey } from '../src/worker/sign.ts'
import type { HubEnv, PackFile } from '../src/worker/types.ts'
import { fakeD1 } from './fake-d1.ts'

const root = new URL('../../', import.meta.url)
export const mstText = readFileSync(new URL('catalog/plugins/mst-check/1.0.0/plugin.json', root), 'utf8')

export async function makeEnv(): Promise<HubEnv> {
  const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
  return { DB: fakeD1(), HUB_SIGNING_KEY: pem, HUB_KEY_ID: (await loadKey(pem)).keyId, HUB_NAME: 'Kho cộng đồng PlacetFlow',
    SESSION_SECRET: 's'.repeat(32), HUB_MAINTAINERS: '9', HUB_TEST_LOGIN: '1' } as HubEnv
}

export async function login(env: HubEnv, id: number, name: string): Promise<string> {
  const res = await worker.fetch(new Request(`http://localhost:8787/auth/test?id=${id}&login=${name}`), env, {} as ExecutionContext)
  return res.headers.get('set-cookie')!.split(';')[0]
}

export type CallOptions = {
  cookie?: string
  body?: unknown
  headers?: Record<string, string>
}

export type CallResponse<T = unknown> = {
  status: number
  json: T
  text: string
  raw: Uint8Array
  headers: Headers
}

export async function call<T = unknown>(env: HubEnv, method: string, path: string, { cookie, body, headers = {} }: CallOptions = {}): Promise<CallResponse<T>> {
  const h: Record<string, string> = {
    ...(cookie && { cookie }),
    ...(method === 'POST' && { origin: 'http://localhost:8787', 'content-type': 'application/json' }),
    ...(method === 'DELETE' && { origin: 'http://localhost:8787' }),
    ...headers,
  }
  const res = await worker.fetch(new Request('http://localhost:8787' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env, {} as ExecutionContext)
  const raw = new Uint8Array(await res.arrayBuffer())
  const text = new TextDecoder().decode(raw)
  let json: T = null as T
  try { json = JSON.parse(text) } catch { /* not JSON */ }
  return { status: res.status, json, text, raw, headers: res.headers }
}

// The repo pack flattened the way the core's file picker gives it, without staff and with empty heads.
export function repoPackFiles(): PackFile[] {
  const dir = new URL('app/goi/doanh-nghiep/', root), proc = new URL('processes/', dir)
  const files = ['goi.json', 'don-vi.csv', 'dinh-muc.csv'].map((name) => ({ name, content: readFileSync(new URL(name, dir), 'utf8') }))
  for (const n of readdirSync(proc).filter((n) => n.endsWith('.bpmn20.xml') || n.endsWith('.dmn'))) files.push({ name: n, content: readFileSync(new URL(n, proc), 'utf8') })
  const units = files.find((f) => f.name === 'don-vi.csv')!
  units.content = units.content.split('\n').map((l, i) => (i === 0 || !l.trim() ? l : l.split(',').slice(0, 2).join(',') + ',')).join('\n')
  return files
}
