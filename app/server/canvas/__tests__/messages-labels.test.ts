// SPDX-License-Identifier: Apache-2.0
// Server messages read in words: the org's terms, step and group names, never an id, enum or JSON path.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkGraph } from '../check.ts'
import { checkGraphShape } from '../shape.ts'
import { portText } from '../structure.ts'
import { labelCtx } from '../structure.ts'
import { walkGraph } from '../try.ts'
import { DEFAULT_TERMS } from '../../org/terms.ts'
import type { ApprovalNode, BranchNode, CanvasCheckCtx, CanvasGraph } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const SOURCES = {
  can_bo: { nhan: 'Hồ sơ cán bộ', ca_nhan: true, cot_nhom_duyet: [], cot: { ma_cb: { nhan: 'Mã cán bộ', kieu: 'text', thu_tu: 1 }, don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 2 } } },
}
const SCHOOL = { ...DEFAULT_TERMS, nguoiGui: 'phụ huynh', hoSo: 'đơn', vanBan: 'quyết định', quyTrinh: 'thủ tục', donVi: 'trường', nguoiDuyet: 'giáo viên' }
const base = { sources: SOURCES, templates: [], roles: ['phong-a', 'ban-giam-doc'], roleList: [{ ma: 'phong-a', ten: 'Phòng A' }, { ma: 'ban-giam-doc', ten: 'Ban giám hiệu' }], callerGroups: ['phong-a'], isNewKey: false }
const messages = (g: CanvasGraph, ctx: CanvasCheckCtx) => checkGraph(g, ctx).findings.map((f) => f.message)
// An id, an enum, a JSON path or an English engine word in text a person reads.
const RAW = /\b(approval1|lookup1|revise1|screen1|issue1|rule1|r1|COLLECT|FIRST|UNIQUE|reason|attachment|initiator)\b|nodes\[|props\./

test('a school reads its own words in structure messages', () => {
  const g = minimal()
  g.nodes = g.nodes.filter((n) => n.kind !== 'start')
  const m = messages(g, { ...base, terms: SCHOOL })
  assert.ok(m.includes('Thủ tục cần đúng một bước "Phụ huynh nộp đơn": hãy thêm bước này ở đầu'), JSON.stringify(m))
  assert.ok(messages(g, { ...base }).includes('Quy trình cần đúng một bước "Người gửi nộp hồ sơ": hãy thêm bước này ở đầu'))
})

test('a group that is gone reads as a sentence with the org word, not its code', () => {
  const g = minimal()
  g.process.managers = ['la']
  const m = messages(g, { ...base, terms: SCHOOL, roleList: null }).join('\n')
  assert.match(m, /không còn trong trường này/)
  assert.doesNotMatch(m, /"la"/)
})

test('a port finding names the branch and the step, never the row id', () => {
  const g = minimal()
  const lc = labelCtx(base)
  const gw = { id: 'gw1', kind: 'branch', name: '', props: { rows: [{ id: 'r1', when: [], reason: '' }] } } as unknown as BranchNode
  g.nodes.push(gw)
  assert.equal(portText(g, lc, gw, 'r1', 'chưa nối tiếp nên hồ sơ sẽ dừng ở đây: hãy nối tới một bước'), 'Trường hợp 1 của bước "Chia trường hợp" chưa nối tiếp nên hồ sơ sẽ dừng ở đây: hãy nối tới một bước')
  assert.equal(portText(g, lc, gw, 'mystery', 'chưa nối tiếp nên hồ sơ sẽ dừng ở đây: hãy nối tới một bước'), 'Một đường ra của bước "Chia trường hợp" chưa nối tiếp nên hồ sơ sẽ dừng ở đây: hãy nối tới một bước')
})

test('a shape finding speaks of the step; the JSON path is a data field only', () => {
  const g = minimal();
  (g.nodes[1] as Record<string, unknown>).extra = 1
  const [f] = checkGraphShape(g).findings
  assert.equal(f.jsonPath, 'nodes[1].extra')
  assert.doesNotMatch(f.message, /nodes\[|extra/)
  assert.match(f.message, /^Bản thiết kế có chỗ chưa hợp lệ ở bước "/)
})

test('a walk that stops names the step and the org word, never an id', async () => {
  const g = { lookups: [], tables: [], notes: [], edges: [],
    nodes: [{ id: 'start', kind: 'start', name: '', props: { fields: [] }, timer: null }, { id: 'a', kind: 'rule', name: '', props: { table: 'x' }, timer: null }] } as unknown as CanvasGraph
  g.tables = [{ key: 'x', role: 'value', outputs: [] }] as unknown as CanvasGraph['tables']
  g.edges = [{ id: 'e', source: 'start', port: 'out', target: 'a', label: '' }]
  const r = await walkGraph(g, { sources: SOURCES, terms: SCHOOL, variables: [] }, async () => [])
  assert.equal(r.stoppedAt!.message, 'Bước "Quy tắc" chưa nối tới bước nào')
})

test('broken graphs never leak an id, enum or path into a message', () => {
  const cases: ((g: CanvasGraph) => void)[] = [
    (g) => { g.process.managers = []; g.process.starters = ['la'] },
    (g) => { g.edges = g.edges.filter((e) => e.id !== 'f7') },
    (g) => { g.tables[0].hit = 'FIRST' },
    (g) => { g.tables[0].outputs[0].name = 'other' },
    (g) => { g.nodes.find((n): n is ApprovalNode => n.kind === 'approval')!.props.groups = ['la'] },
    (g) => { g.lookups[0].view = 'gone'; g.document = null },
  ]
  for (const mutate of cases) {
    const g = minimal()
    mutate(g)
    for (const msg of messages(g, { ...base, terms: SCHOOL })) assert.doesNotMatch(msg, RAW, msg)
  }
})
