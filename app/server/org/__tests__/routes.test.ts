// SPDX-License-Identifier: Apache-2.0
// The name and the words of the organization: the log says who changed what (D64).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { orgConfigRoutes } from '../routes.ts'
import { clearConfigCache } from '../config.ts'

async function save(t: { after: (fn: () => unknown) => void }, stored: () => unknown[]) {
  const lines: string[] = []
  const app = Fastify({ logger: { level: 'info', stream: { write: (l: string) => { lines.push(l) } } } })
  app.addHook('onRequest', async (req) => { req.user = { id: 'u', username: 'may.tinh', name: 'Máy Tính', roles: ['quan-tri-he-thong'] } as typeof req.user })
  orgConfigRoutes(app, { gw: (async (_: string, __: string, o?: { method?: string; body?: unknown }) => (o?.method === 'POST' ? [o.body] : stored())) as never, bffToken: async () => 'svc', aiReady: () => false })
  t.after(() => { clearConfigCache(); return app.close() })
  const res = await app.inject({ method: 'PUT', url: '/api/admin/config', payload: { orgName: 'Công ty Mới', terms: { hoSo: 'phiếu' }, printNationalHeader: true } })
  assert.equal(res.statusCode, 200, res.body)
  return lines.map((l) => JSON.parse(l) as Record<string, unknown>).find((l) => l.msg === 'settings changed')!
}

test('the log names who changed the settings, and each value before and after', async (t) => {
  const line = await save(t, () => [{ ten_to_chuc: 'Công ty Cũ', thuat_ngu: {}, in_quoc_hieu: true }])
  assert.equal(line.by, 'may.tinh')
  assert.deepEqual(line.changed, { orgName: ['Công ty Cũ', 'Công ty Mới'], 'terms.hoSo': ['hồ sơ', 'phiếu'] })
})

test('settings that could not be read before are saved all the same, and the log says that it does not know', async (t) => {
  const line = await save(t, () => { throw new Error('down') })
  assert.deepEqual([line.by, line.changed], ['may.tinh', null])
})
