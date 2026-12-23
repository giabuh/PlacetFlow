// SPDX-License-Identifier: Apache-2.0
// The account code is only for people who can be given a customer link: an enrollment application must be in use.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import Fastify from 'fastify'
import type { Ctx } from '../../index.ts'
import { trackingRoutes } from '../enrollment/tracking.ts'

const entry = { id: '00000000-0000-4000-8000-000000000001', course: 'Lớp A', received: '2026-12-01T00:00:00Z', heading: 'Đăng ký', revision: 1, state: 'received' }
type Row = { active: number | null; source: { kind?: string } }

async function mine(apps: Row[], items: object[] = []) {
  const app = Fastify()
  app.addHook('preHandler', async (req) => { req.user = { id: 'tk-1', roles: [] } as unknown as typeof req.user })
  const gw = async (_: string, path: string) => {
    if (path === '/data/rpc/studio_customer_history') return items
    const url = new URL(path, 'http://data')
    assert.equal(url.pathname, '/data/studio_app')
    assert.deepEqual([...url.searchParams], [['active', 'not.is.null'], ['select', 'kind:source->>kind']])
    return apps.filter((a) => a.active !== null).map((a) => ({ kind: a.source.kind ?? null }))
  }
  trackingRoutes(app, { gw, bffToken: async () => 'svc' } as unknown as Ctx)
  const res = await app.inject('/api/studio/mine')
  assert.equal(res.statusCode, 200, res.body)
  return res.json() as { account: string | null; items: object[] }
}

test('the account code is answered only while an enrollment application is in use', async () => {
  assert.equal((await mine([])).account, null)
  assert.equal((await mine([{ active: 1, source: { kind: 'app' } }])).account, null, 'an application made from any workflow takes no customer link')
  assert.equal((await mine([{ active: null, source: {} }])).account, null, 'a draft is not in use')
  assert.equal((await mine([{ active: 2, source: {} }])).account, 'tk-1', 'needed before the first entry exists')
})

test('earlier entries stay readable after the last enrollment application closed', async () => {
  assert.deepEqual(await mine([], [{ ...entry, run: 'r', definition: 'd' }]), { account: null, items: [entry] })
})
