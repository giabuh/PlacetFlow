// SPDX-License-Identifier: Apache-2.0
// What a sender reads about a case of an application uses that application's word; any other process keeps the organization's.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { defaultWorkspace } from '../../studio/workspace.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasGraph } from '../../canvas/types.ts'

async function read(t: TestContext, words?: { subject: string; create: string }, broken = false) {
  const g = JSON.parse(readFileSync(new URL('../../canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
  if (words) g.process.workspace = { ...defaultWorkspace(), ...words }
  const xml = graphToPackage(g, { sources: SOURCES }).bpmn
  let reads = 0
  const row = (id: string) => ({ process_instance_id: id, process_key: 'mau-thu', title: 'Lô 1', process: 'Mẫu thử', owner: 'sv1', created_at: '2026-01-01T00:00:00Z' })
  const variables = [{ variable: { name: 'initiator', value: 'sv1' } }, { variable: { name: 'title', value: 'Lô 1' } }]
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ username: 'sv1', name: 'SV', roles: [], token: 'user' }) as unknown as AuthUser,
    bffToken: async () => 'service',
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      const answer = (): unknown => {
        if (opts.raw) { reads++; if (broken) throw new Error('unreadable'); return xml }
        if (path.startsWith('/data/requests')) return [row('p1'), row('p2')]
        if (/^\/workflow\/history\/historic-process-instances\/p\d$/.test(path)) return { id: path.slice(-2), processDefinitionId: 'mau-thu:1:x', processDefinitionName: 'Mẫu thử', startTime: '2026-01-01T00:00:00Z', endTime: null }
        if (path.startsWith('/workflow/history/historic-variable-instances')) return { data: variables }
        if (path.startsWith('/workflow/runtime/tasks')) return { data: [] }
        return []
      }
      return answer() as T
    } })
  t.after(() => app.close())
  const get = async (url: string) => { const res = await app.inject({ url, headers: { authorization: 'Bearer x' } }); return { status: res.statusCode, body: res.json() } }
  const list = await get('/api/requests')
  assert.equal(list.status, 200)
  assert.equal(list.body.length, 2)
  const listReads = reads
  return { first: list.body[0], listReads, timeline: await get('/api/requests/p1/timeline') }
}

test('a case of an application is named by its subject, and sent by its create label', async (t) => {
  const { first, listReads, timeline } = await read(t, { subject: 'Lô hàng', create: 'Tạo phiếu nhập' })
  assert.match(first.guidance.summary, /^Lô hàng đang được/)
  assert.equal(first.status, 'Lô hàng đang được xử lý')
  assert.equal(listReads, 1, 'one definition is read once for the whole list')
  assert.equal(timeline.body.status, 'Lô hàng đang được xử lý')
  assert.equal(timeline.body.events[0].text, 'Tạo phiếu nhập')
})

test('a process without a workspace, and an unreadable definition, keep the words of the organization', async (t) => {
  const plain = await read(t)
  assert.match(plain.first.guidance.summary, /^Đề nghị đang được/)
  assert.equal(plain.timeline.body.events[0].text, 'Gửi đề nghị')
  assert.match((await read(t, { subject: 'Lô hàng', create: '' }, true)).first.guidance.summary, /^Đề nghị đang được/)
})
