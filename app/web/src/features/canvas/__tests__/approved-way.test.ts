// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGraph } from '../model/blocks.ts'
import { describeFinding } from '../model/finding-guide.ts'
import { CATALOG } from './test-catalog.ts'
import type { CanvasFinding } from '../model/types.ts'

test('a way to a paper or a write that nobody approved is told with its step and its way out', () => {
  const message = 'Đường "Hết giờ" của bước "Duyệt một" dẫn tới bước "Cấp giấy" khi chưa ai duyệt'
  for (const code of ['issue-path', 'write-path']) {
    const f: CanvasFinding = { severity: 'error', code, node: 'last', path: ['start', 'a', 'last'], message }
    assert.equal(describeFinding(f, newGraph({ managers: [] }), CATALOG).summary, message)
  }
})

test('a value that can change after its approval is told with the name of the field', () => {
  const graph = newGraph({ managers: [] })
  graph.nodes.push({ ...structuredClone(graph.nodes.find((n) => n.kind === 'start')!), id: 's2', kind: 'staff', name: 'Nhập lại', props: { groups: ['a'], groupFrom: null, fields: [{ id: 'soLuong', name: 'Số lượng', type: 'long', required: true }] } } as unknown as typeof graph.nodes[number])
  const card = describeFinding({ severity: 'warning', code: 'approved-change', node: 's2', field: 'soLuong', message: 'Bước "Nhập lại" sửa được mục "Số lượng" sau khi đã duyệt' }, graph, CATALOG)
  assert.match(card.title, /Số lượng.*sau khi đã duyệt/)
  assert.match(card.summary, /Nhập lại/)
})

test('an answer that ends against itself is told with the answer, the step and the end', () => {
  const graph = newGraph({ managers: [] })
  graph.nodes.push({ ...structuredClone(graph.nodes[0]!), id: 'a', kind: 'approval', name: 'Duyệt một', props: { groups: ['a'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null } } as unknown as typeof graph.nodes[number])
  const card = (port: string, message: string) => describeFinding({ severity: 'error', code: 'outcome-against', node: 'a', port, path: ['a', 'end-approved'], message }, graph, CATALOG)
  assert.equal(card('tu-choi', 'Bấm "Từ chối" ở bước "Duyệt một" nhưng hồ sơ kết thúc là được duyệt').title, '“Từ chối” ở “Duyệt một” đang dẫn tới kết quả được duyệt')
  assert.equal(card('out', 'Bấm "Duyệt" ở bước "Duyệt một" nhưng hồ sơ kết thúc là bị từ chối').title, '“Duyệt” ở “Duyệt một” đang dẫn tới kết quả bị từ chối')
})
