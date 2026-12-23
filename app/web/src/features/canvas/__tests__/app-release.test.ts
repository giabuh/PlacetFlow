// SPDX-License-Identifier: Apache-2.0
// The requests an application draft makes to the release store, and what two copies of a draft say about each other.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { studioKey } from '../../../../../server/studio/workspace.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { appClient, asApp, compareDrafts, packOf, slugOf, sourceOf } from '../model/app-release.ts'
import { graphFromTemplate, workspaceOps } from '../model/app-workspace.ts'
import { applyOps } from '../model/ops.ts'
import type { CanvasGraph } from '../model/types.ts'

const ID = '0a1b2c3d-0000-4000-8000-000000000000'
const template = applicationTemplates.find((m) => m.id === 'nhap-kho')!
const made = () => graphFromTemplate(template, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
function server(answer: unknown = {}) {
  const calls: { path: string; body?: unknown }[] = []
  return { calls, client: appClient(async (path, options) => { calls.push({ path, body: options?.body }); return answer as never }) }
}

test('the first save creates the application, later ones name the revision and the release they build on', async () => {
  const { calls, client } = server({ id: ID, revision: 1, active: null })
  const { row } = await client.save(null, sourceOf(made(), packOf(made())), 'draft-id')
  assert.deepEqual(row, { id: ID, revision: 1, active: null, slug: 'nhap-kho', version: '1.0.0' })
  await client.save({ ...row, revision: 4, active: 2 }, sourceOf(asApp(made(), ID), row), 'draft-id')
  assert.deepEqual(calls.map((c) => c.path), ['/admin/studio', `/admin/studio/${ID}/save`])
  const { source, ...rest } = calls[1].body as { source: { kind: string; slug: string; graph: CanvasGraph } }
  assert.deepEqual(source.graph.process, (calls[0].body as { graph: CanvasGraph }).graph.process, 'the key does not change between two saves')
  assert.equal((calls[0].body as { id: string }).id, 'draft-id')
  assert.deepEqual([rest, source.kind, source.slug], [{ revision: 4, base: 2 }, 'app', 'nhap-kho'])
})

test('an application made with the earlier version is not opened as one of these', async () => {
  await assert.rejects(server({ id: ID, revision: 1, active: null, source: { graph: {} } }).client.open(ID), /phiên bản trước/)
})

test('a publication names the reviewed scope and the release it replaces', async () => {
  const { calls, client } = server({ active: 5 })
  await client.publish({ id: ID, revision: 5, active: 2, slug: 'a', version: '1.0.0' }, 'page')
  assert.deepEqual(calls[0], { path: `/admin/studio/${ID}/publish`, body: { revision: 5, base: 2, scope: 'page' } })
})

test('the process key belongs to the application, whatever the graph is called', () => {
  const g = made()
  assert.equal(asApp(g, ID).process.key, studioKey(ID))
  assert.deepEqual(checkGraphShape(asApp(g)).findings, [])
  const kept = asApp(g, ID)
  assert.equal(asApp(kept, ID), kept)
})

test('a package id is made from the name and is always usable', () => {
  assert.deepEqual(['Nhập kho phía Nam', '2 bước', 'Ô', ''].map(slugOf), ['nhap-kho-phia-nam', 'buoc', 'ung-dung', 'dich-vu'])
})

test('two copies of a draft are compared by steps, pages and settings', () => {
  const mine = made()
  const theirs = applyOps(mine, [
    { op: 'setProps', id: 'stage1', path: 'name', value: 'Đếm hàng' }, { op: 'removeNode', id: 'stage2' }, ...workspaceOps(mine, { view: 'board' })!,
    { op: 'setProcess', path: 'process.name', value: 'Kho' }])
  assert.deepEqual(compareDrafts(theirs, mine), ['Tên: “Kho” trên máy chủ, “Nhập kho” ở đây.', 'Bước “Kiểm đếm” khác nhau.', 'Bước “Cất hàng” chỉ có ở đây.', 'Đường nối giữa các bước khác nhau.', 'Thiết lập ứng dụng khác nhau.'])
  assert.deepEqual(compareDrafts(mine, mine), [])
})
