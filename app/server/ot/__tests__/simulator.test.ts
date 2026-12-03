// SPDX-License-Identifier: Apache-2.0
// The Node-RED simulator (platform/node-red/flows.json, tab "Cảm biến mô phỏng"): its function node, run as Node-RED runs it,
// signs a batch that the ingest route accepts, stays silent without a secret, and breaches each rule's threshold at times.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { signature } from '../../integrations/webhook.ts'
import { parseReadings } from '../routes.ts'

type Node = { id: string; func?: string; wires?: string[][] }
const flowsUrl = new URL('../../../../platform/node-red/flows.json', import.meta.url)
const skip = existsSync(flowsUrl) ? false : 'repo root is outside the Docker build context'
const flows = skip ? [] : (JSON.parse(readFileSync(flowsUrl, 'utf8')) as Node[])
const sim = flows.find((n) => n.id === 'ot-sim')!

function run(secret: string) {
  const status: unknown[] = []
  const msg: Record<string, unknown> = {}
  // The flow's own code, wrapped as Node-RED's function node wraps it.
  const out = new Function('msg', 'node', 'env', 'crypto', sim.func!)(msg, { status: (s: unknown) => status.push(s) }, { get: (k: string) => (k === 'OT_INGEST_SECRET' ? secret : undefined) }, crypto)
  return { out: out as Record<string, unknown> | null, status }
}

test('the simulator flow is wired inject -> sign -> POST -> status', { skip }, () => {
  const byId = new Map(flows.map((n) => [n.id, n]))
  assert.deepEqual(byId.get('ot-tick')!.wires, [['ot-sim']])
  assert.deepEqual(sim.wires, [['ot-post']])
  assert.deepEqual(byId.get('ot-post')!.wires, [['ot-status']])
})

test('without OT_INGEST_SECRET it sends nothing', { skip }, () => {
  const { out, status } = run('')
  assert.equal(out, null)
  assert.equal(status.length, 1)
})

test('its batch is signed as the ingest route checks and parses', { skip }, () => {
  const { out } = run('bi-mat')
  const body = out!.payload as string
  assert.equal((out!.headers as Record<string, string>)['x-placetflow-signature'], signature('bi-mat', body))
  assert.equal(out!.url, 'http://gateway:9080/ot/chi-so')
  const readings = parseReadings(body)
  assert.deepEqual(readings.map((r) => `${r.thietBi}/${r.chiSo}`), ['phong-may-chu/nhiet-do', 'phong-may-chu/do-am', 'phong-may-chu/cong-suat', 'kho-hang/nhiet-do', 'kho-hang/do-am'])
})

test('over a breach window each rule with a process is crossed (sample thresholds of demo/doanh-nghiep/006_ot.sql)', { skip }, (t) => {
  const max: Record<string, number> = {}
  const real = Date.now
  t.after(() => { Date.now = real })
  for (let s = 0; s < 3 * 3600; s += 5) {
    Date.now = () => s * 1000
    for (const r of parseReadings(run('k').out!.payload as string, s * 1000)) max[`${r.thietBi}/${r.chiSo}`] = Math.max(max[`${r.thietBi}/${r.chiSo}`] ?? -Infinity, r.giaTri)
  }
  assert.ok(max['phong-may-chu/nhiet-do'] > 27)
  assert.ok(max['phong-may-chu/cong-suat'] > 6)
  assert.ok(max['kho-hang/do-am'] > 80)
  assert.ok(max['kho-hang/nhiet-do'] <= 35, 'the warehouse temperature has no process and stays inside')
})
