// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { PALETTE, blockToken, findBlocks, titleOf, KIND_ICON, PORT_LABEL, newBlockOps, newGraph, newFieldId, newEnumId, newLookupName } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { KINDS, portsOf } from '../model/contract.ts'
import { checkGraphShape } from '../../../../../server/canvas/shape.ts'
import type { CanvasCondition, CanvasGraph, CanvasNode, EndNode, GraphOp, NodeKind, RuleNode, StartNode, WordsLike } from '../model/types.ts'

const ok = (g: CanvasGraph) => assert.deepEqual(checkGraphShape(g).findings, [])
const SINGLE = KINDS.filter((k) => k !== 'start' && k !== 'approvalTask' && k !== 'issueTask' && k !== 'plugin') // a plugin block needs a manifest: plugin-block.test.ts

test('newGraph passes the shape check and has the Decision 6 blocks', () => {
  const g = newGraph({ managers: ['a'] })
  ok(g)
  assert.deepEqual(g.nodes.map((n) => [n.id, n.kind, n.name, (n.props as EndNode['props']).outcome]).slice(1), [['end-approved', 'end', 'Được duyệt', 'approved'], ['end-rejected', 'end', 'Bị từ chối', 'rejected']])
  assert.deepEqual((g.nodes[0] as StartNode).props.fields, [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }])
  assert.deepEqual(g.process.managers, ['a'])
  ok(newGraph({ managers: [] }))
})

test('palette order, titles and icons', () => {
  assert.deepEqual(PALETTE().map((g) => g.group), ['Dữ liệu & luật', 'Con người', 'Hệ thống', 'Sắp có'])
  assert.deepEqual(PALETTE().flatMap((g) => g.blocks.map((b) => b.kind)), ['lookup', 'write', 'rule', 'branch', 'approval', 'staff', 'revise', 'screening', 'issue', null])
  assert.equal(PALETTE()[3].disabled, true)
  for (const k of KINDS) assert.ok(titleOf(k) && KIND_ICON[k], k)
})

test('every kind adds a shape-valid block with ids, parts and defaults', () => {
  for (const kind of SINGLE) {
    const g = newGraph({ managers: [] })
    const { id, ops } = newBlockOps(g, kind, { x: 10, y: 20 })
    const out = applyOps(g, ops)
    ok(out)
    const n = out.nodes.find((x) => x.id === id)!
    assert.equal(n.kind, kind)
    assert.deepEqual([n.position, n.size, n.timer, n.name], [{ x: 10, y: 20 }, { w: 96, h: 96 }, kind === 'screening' ? { id: 'screen1Timer', duration: 'PT2M', edge: null } : null, titleOf(kind)])
  }
  const g = newGraph({ managers: [] })
  assert.equal(newBlockOps(g, 'end', { x: 0, y: 0 }).id, 'end1')
  assert.equal(newBlockOps(g, 'branch', { x: 0, y: 0 }).id, 'gw1')
  assert.equal(newBlockOps(g, 'screening', { x: 0, y: 0 }).id, 'screen1')
  assert.throws(() => newBlockOps(g, 'start', { x: 0, y: 0 }), /unknown kind/)
})

test('a new Screening block has a PT2M timer and other kinds have none', () => {
  const g = newGraph({ managers: [] })
  assert.deepEqual((newBlockOps(g, 'screening', { x: 0, y: 0 }).ops[0] as Extract<GraphOp, { op: 'addNode' }>).node.timer, { id: 'screen1Timer', duration: 'PT2M', edge: null })
  for (const kind of ['lookup', 'write', 'rule', 'branch', 'approval', 'staff', 'revise', 'issue', 'end'] as NodeKind[]) assert.equal((newBlockOps(g, kind, { x: 0, y: 0 }).ops[0] as Extract<GraphOp, { op: 'addNode' }>).node.timer, null)
})

test('approval and issue parts, duplicate names', () => {
  let g = newGraph({ managers: [] })
  for (let i = 0; i < 2; i++) g = applyOps(g, newBlockOps(g, 'approval', { x: 0, y: 0 }).ops)
  const [a, b] = g.nodes.filter((n) => n.kind === 'approval')
  assert.deepEqual([a.id, a.name, a.parts], ['approval1', 'Duyệt', { gateway: 'approval1Gw', doneFlow: 'approval1Done' }])
  assert.deepEqual([b.id, b.name], ['approval2', 'Duyệt 2'])
  g = applyOps(g, newBlockOps(g, 'issue', { x: 0, y: 0 }).ops)
  assert.deepEqual(g.nodes.find((n) => n.kind === 'issue')!.parts, { gateway: 'issue1Gw', toFlow: 'issue1Done' })
  ok(g)
})

test('rule adds a table; screening and issue add process side ops only when null', () => {
  let g = newGraph({ managers: [] })
  g.process.key = 'xin-nghi'
  const rule = newBlockOps(g, 'rule', { x: 0, y: 0 })
  assert.equal(rule.ops[1].op, 'setTable')
  g = applyOps(g, rule.ops)
  assert.equal((g.nodes.at(-1) as RuleNode).props.table, 'xinNghi_t1')
  assert.deepEqual(g.tables[0], { key: 'xinNghi_t1', file: 't1', fileId: 'xinNghiT1', fileName: 'Quy tắc tính', name: 'Quy tắc tính', hit: 'FIRST', role: 'value', inputs: [], outputs: [], rows: [] })
  g = applyOps(g, newBlockOps(g, 'rule', { x: 0, y: 0 }).ops)
  assert.deepEqual([g.tables[1].key, g.tables[1].file, g.tables[1].name], ['xinNghi_t2', 't2', 'Quy tắc tính 2'])
  ok(g)
  assert.equal((newBlockOps(newGraph({ managers: [] }), 'rule', { x: 0, y: 0 }).ops[1] as Extract<GraphOp, { op: 'setTable' }>).key, 'moi_t1')
  const s = newBlockOps(g, 'screening', { x: 0, y: 0 })
  assert.deepEqual((s.ops[1] as Extract<GraphOp, { op: 'setProcess' }>).value, { criteria: [], normal: [], fields: [], context: [], attachment: false })
  g = applyOps(g, s.ops)
  assert.equal(newBlockOps(g, 'screening', { x: 0, y: 0 }).ops.length, 1)
  const i = newBlockOps(g, 'issue', { x: 0, y: 0 })
  assert.deepEqual((i.ops[1] as Extract<GraphOp, { op: 'setProcess' }>).value, { template: null, ledger: null })
})

test('PORT_LABEL', () => {
  const row = (id: string, when: CanvasCondition[]) => ({ id, when, reason: '' })
  const n = { kind: 'branch', timer: { id: 't', duration: 'x', edge: null }, props: { otherwise: true, rows: [row('r1', [{ var: 'a', op: '>', value: 5 }, { var: 'b', op: '==', ref: 'c' }]), row('r2', [])] } } as CanvasNode
  assert.deepEqual(PORT_LABEL(n), { r1: 'Nhánh 1', r2: 'Nhánh 2', otherwise: 'Còn lại', timer: 'Hết giờ' })
  const a = { kind: 'approval', timer: null, props: { decisions: ['duyet', 'tu-choi', 'bo-sung'] } } as CanvasNode
  assert.deepEqual(PORT_LABEL(a), { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' })
  assert.deepEqual(PORT_LABEL({ kind: 'issue', timer: null, props: {} } as CanvasNode), { issued: 'Đã cấp', failed: 'Cấp lỗi' })
  assert.deepEqual(PORT_LABEL({ kind: 'revise', timer: null, props: {} } as CanvasNode), { out: '' })
  assert.deepEqual(Object.keys(PORT_LABEL(a)), portsOf(a))
})

test('new ids for fields, enum values, lookups', () => {
  const g = newGraph({ managers: [] })
  ;(g.nodes[0] as StartNode).props.fields = [{ id: 'muc2', name: 'a', type: 'enum', required: false, values: [{ id: 'gt3', name: 'x' }] }]
  assert.equal(newFieldId(g), 'muc3')
  assert.equal(newFieldId(newGraph({ managers: [] })), 'muc1')
  assert.equal(newEnumId((g.nodes[0] as StartNode).props.fields[0]), 'gt4')
  assert.equal(newEnumId({ values: [] }), 'gt1')
  g.lookups = [{ order: 1, name: 'cb', view: 'can_bo', column: 'c', from: 'initiator' }]
  assert.equal(newLookupName(g, 'can_bo'), 'cbx')
  assert.equal(newLookupName(g, 'don_vi'), 'dv')
})

test('lookup names keep letter initials only', () => {
  const g = newGraph({ managers: [] })
  assert.equal(newLookupName(g, 'don_vi_2'), 'dv')
  assert.equal(newLookupName(g, '1_2'), 'x')
  g.lookups = [{ order: 1, name: 'x', view: 'v', column: 'c', from: 'initiator' }]
  assert.equal(newLookupName(g, '1_2'), 'xx')
})

test('renamed titles', () => {
  assert.deepEqual([titleOf('start'), titleOf('rule'), titleOf('revise'), titleOf('end')], ['Người gửi nộp hồ sơ', 'Quy tắc tính', 'Trả lại người gửi sửa', 'Kết quả'])
})

test('a case is ended by naming how: approved or rejected, the rejected one first after "Từ chối"', () => {
  const ends = (port: string) => findBlocks('', { ends: true, port }).map((g) => g.blocks.filter((b) => b.kind === 'end').map((b) => b.title))
  assert.deepEqual(ends('duyet').at(-1), ['Kết thúc: được duyệt', 'Kết thúc: bị từ chối'])
  assert.deepEqual(ends('tu-choi')[0], ['Kết thúc: bị từ chối', 'Kết thúc: được duyệt'])
  assert.ok(!findBlocks('').flatMap((g) => g.blocks).some((b) => b.kind === 'end'))
  const g = newGraph({ managers: [] })
  const made = findBlocks('', { ends: true }).flatMap((x) => x.blocks).filter((b) => b.kind === 'end').map((b) => (newBlockOps(g, blockToken(b)!, { x: 0, y: 0 }).ops[0] as Extract<GraphOp, { op: 'addNode' }>).node)
  assert.deepEqual(made.map((n) => [n.name, (n.props as { outcome: string }).outcome]), [['Được duyệt 2', 'approved'], ['Bị từ chối 2', 'rejected']])
})

test('a block is found without accents and by the words people use; Enter takes the first', () => {
  const first = (q: string, port?: string) => findBlocks(q, { ends: true, port })[0]?.blocks[0]?.title
  for (const q of ['duyet', 'Duyệt', 'phê duyệt', 'phe duyet', 'ký', 'ky', 'sếp', 'trưởng phòng', 'xác nhận']) assert.equal(first(q), 'Duyệt', q)
  for (const q of ['điều kiện', 'dieu kien', 'nếu', 'neu', 're nhanh', 'trường hợp']) assert.equal(first(q), titleOf('branch'), q)
  for (const q of ['giấy', 'giay', 'văn bản', 'van ban', 'chứng nhận']) assert.equal(first(q), titleOf('issue'), q)
  for (const q of ['bổ sung', 'tra lai']) assert.equal(first(q), titleOf('revise'), q)
  assert.equal(first('tu choi', 'tu-choi'), 'Kết thúc: bị từ chối')
  assert.equal(first('ket thuc'), 'Kết thúc: được duyệt')
  assert.deepEqual(findBlocks('zzz'), [])
})

test('titles and palette follow the org terms, never hard-coded business words', () => {
  const school: WordsLike = { t: (k) => (({ nguoiGui: 'phụ huynh', hoSo: 'đơn', vanBan: 'quyết định', nguoiDuyet: 'giáo viên' }) as Record<string, string>)[k] ?? k, T: (k) => (({ nguoiGui: 'Phụ huynh', nguoiDuyet: 'Giáo viên' }) as Record<string, string>)[k] ?? k }
  assert.deepEqual([titleOf('start', school), titleOf('revise', school), titleOf('issue', school)], ['Phụ huynh nộp đơn', 'Trả lại phụ huynh sửa', 'Cấp quyết định'])
  const blocks = PALETTE(school).flatMap((g) => g.blocks).filter((b) => b.kind)
  assert.equal(blocks.find((b) => b.kind === 'issue')!.desc, 'Tạo và ký quyết định')
  assert.equal(blocks.find((b) => b.kind === 'staff')!.desc, 'Giáo viên điền thêm thông tin')
  assert.ok(!JSON.stringify(blocks).match(/hồ sơ|văn bản|người gửi|Người gửi/))
})
