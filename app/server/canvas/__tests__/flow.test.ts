// SPDX-License-Identifier: Apache-2.0
// Tests for the flow analysis: defined before use, the freshness rules and the data map.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flowFindings, dataMapOf, genOf, usesOf } from '../flow.ts'
import type { ApprovalNode, CanvasBranchRow, CanvasCondition, CanvasEdge, CanvasGraph, CanvasNode, NodeKind, StartNode } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const col = (thu_tu: number) => ({ kieu: 'text', thu_tu })
const sources = {
  can_bo: { nhan: 'Hồ sơ cán bộ', cot: { ma_cb: col(1), ho_ten: col(2), don_vi: col(3), nhom_truong_don_vi: col(4) }, ca_nhan: true, cot_nhom_duyet: ['nhom_truong_don_vi'] },
  don_vi: { cot: { ma: col(1), ten: col(2) }, ca_nhan: false, cot_nhom_duyet: [] },
}
const ctx = { sources, templates: [], roles: null, callerGroups: [], isNewKey: false }
const node = (id: string, kind: NodeKind, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null, ...extra } as CanvasNode)
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })
const byId = (g: CanvasGraph, id: string): CanvasNode => g.nodes.find((n) => n.id === id)!
const retarget = (g: CanvasGraph, id: string, target: string): void => { g.edges.find((e) => e.id === id)!.target = target }
const codes = (g: CanvasGraph, code: string) => flowFindings(g, ctx).filter((f) => f.code === code)
const found = (value: boolean): CanvasCondition => ({ var: 'cb_found', op: '==', value })
const withSupplement = (g: CanvasGraph): CanvasGraph => { (byId(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']; g.nodes.push(node('revise1', 'revise', { fields: [] })); return g }

test('minimal has no error, only the recheck warning at the issue', () => {
  const g = minimal()
  // The fixture's approval goes straight to the issue, which is exactly what no-recheck reports.
  assert.deepEqual(flowFindings(g, ctx), [{ severity: 'warning', code: 'no-recheck', node: 'issue1',
    message: 'Dữ liệu có thể đã đổi trong lúc chờ duyệt mà không được kiểm tra lại trước "Cấp phiếu": hãy thêm bước tra dữ liệu và quy tắc ngay trước bước này' }])
  const map = dataMapOf(g, ctx)
  assert.equal(map.cb_ho_ten.personal, true)
  assert.deepEqual(map.cb_ho_ten.producers, ['lookup1'])
  assert.equal(map.cb_found.personal, false)
  assert.deepEqual(map.cb_found.users, ['rule1'])
  assert.deepEqual(map.mauThu_dieuKien, { producers: ['rule1'], users: ['issue1', 'screen1'], personal: false })
  assert.deepEqual(map.initiator.users, ['lookup1'])
  assert.deepEqual(Object.keys(map), Object.keys(map).sort())
})

test('an optional field read right after the start is undefined, with a witness', () => {
  const g = minimal()
  g.nodes.push(node('gw1', 'branch', { rows: [{ id: 'a', when: [{ var: 'note', op: '==', value: 'x' }], reason: '' }], otherwise: true }))
  retarget(g, 'f1', 'gw1')
  g.edges.push(edge('f20', 'gw1', 'a', 'lookup1'), edge('f21', 'gw1', 'otherwise', 'lookup1'))
  assert.deepEqual(codes(g, 'undefined-var'), [{ severity: 'error', code: 'undefined-var', node: 'gw1', var: 'note', path: ['start', 'gw1'],
    message: '"Ghi chú" có thể chưa có giá trị khi tới bước "gw1"' }])
})

test('a loop from revise back to the lookup terminates and keeps cb_found defined', () => {
  const g = withSupplement(minimal())
  g.edges.push(edge('f20', 'approval1', 'bo-sung', 'revise1'), edge('f21', 'revise1', 'out', 'lookup1'))
  const all = flowFindings(g, ctx)
  assert.deepEqual(all.filter((f) => f.code === 'undefined-var'), [])
  assert.deepEqual(all.filter((f) => f.code === 'stale-screening'), [])
})

test('the failed port of an issue has no documentId', () => {
  const g = minimal()
  const issue = byId(g, 'issue1')
  assert.ok(!genOf(g, issue, 'failed', ctx).has('documentId'))
  assert.ok(genOf(g, issue, 'failed', ctx).has('issueError'))
  assert.ok(genOf(g, issue, 'issued', ctx).has('documentId'))
  assert.deepEqual([...genOf(g, byId(g, 'screen1'), 'timer', ctx)], [])
  assert.deepEqual(usesOf(g, issue, ctx), [{ var: 'mauThu_dieuKien', optionalOk: false }, { var: 'lastApprover', optionalOk: false }])
})

test('a lookup from an earlier lookup column is satisfied inside the same block', () => {
  const g = minimal()
  g.lookups.push({ order: 2, name: 'dv', view: 'don_vi', column: 'ma', from: 'cb_don_vi' })
  assert.deepEqual(codes(g, 'undefined-var'), [])
  g.lookups = [{ order: 1, name: 'dv', view: 'don_vi', column: 'ma', from: 'cb_don_vi' }, { ...g.lookups[0], order: 2 }]
  assert.deepEqual(codes(g, 'undefined-var').map((f) => [f.node, f.var, f.path]), [['lookup1', 'cb_don_vi', ['start', 'lookup1']]])
})

test('the witness path avoids the producer', () => {
  const g = minimal()
  g.nodes.push(
    node('gwA', 'branch', { rows: [{ id: 'a', when: [{ var: 'soTien', op: '>', value: 5 }], reason: '' }], otherwise: true }),
    node('gwB', 'branch', { rows: [{ id: 'b', when: [{ var: 'cb_don_vi', op: '==', value: 'X' }], reason: '' }], otherwise: true }),
    node('staff1', 'staff', { groups: ['phong-a'], groupFrom: null, fields: [] }),
  )
  retarget(g, 'f1', 'gwA')
  g.edges.push(edge('f20', 'gwA', 'a', 'lookup1'), edge('f21', 'gwA', 'otherwise', 'staff1'), edge('f22', 'staff1', 'out', 'gwB'),
    edge('f23', 'gwB', 'b', 'rule1'), edge('f24', 'gwB', 'otherwise', 'rule1'))
  retarget(g, 'f2', 'gwB')
  const f = codes(g, 'undefined-var').filter((x) => x.node === 'gwB')
  assert.deepEqual(f.map((x) => [x.var, x.path]), [['cb_don_vi', ['start', 'gwA', 'staff1', 'gwB']]])
})

test('stale-screening: revise straight back to the approval', () => {
  const g = withSupplement(minimal())
  g.edges.push(edge('f20', 'approval1', 'bo-sung', 'revise1'), edge('f21', 'revise1', 'out', 'approval1'))
  const f = codes(g, 'stale-screening')
  assert.deepEqual(f.map((x) => [x.node, x.path]), [['approval1', ['revise1', 'approval1']], ['issue1', ['revise1', 'approval1', 'issue1']]])
  assert.equal(f[0].severity, 'error')
  assert.equal(f[0].message, 'Sau bước "Trả lại người gửi sửa", hồ sơ tới "Phòng A duyệt" mà chưa được kiểm tra lại: hãy nối về bước tra dữ liệu hoặc bước kiểm tra đầu tiên')
})

test('stale-screening: a screening without the reasons rule after revise still fails, with a path', () => {
  const g = withSupplement(minimal())
  g.edges.push(edge('f20', 'approval1', 'bo-sung', 'revise1'), edge('f21', 'revise1', 'out', 'screen1'))
  assert.deepEqual(codes(g, 'stale-screening').map((x) => [x.node, x.path]),
    [['approval1', ['revise1', 'screen1', 'approval1']], ['issue1', ['revise1', 'screen1', 'approval1', 'issue1']]])
})

test('issue-stale-note: a staff step between the approval and the issue', () => {
  const g = minimal()
  g.nodes.push(node('staff1', 'staff', { groups: ['phong-a'], groupFrom: null, fields: [] }))
  retarget(g, 'f6', 'staff1')
  g.edges.push(edge('f20', 'staff1', 'out', 'issue1'))
  assert.deepEqual(codes(g, 'issue-stale-note'), [{ severity: 'error', code: 'issue-stale-note', node: 'issue1',
    message: 'Bước duyệt cuối cùng trước "Cấp phiếu" phải có ô "Ghi lý do khi duyệt ngoại lệ": hãy bật ô này ở bước duyệt đó' }])
  assert.deepEqual(codes(minimal(), 'issue-stale-note'), [])
})

test('no-recheck: a lookup and the rule between the approval and the issue pass', () => {
  const g = minimal()
  g.nodes.push(node('lookup2', 'lookup'), node('rule2', 'rule', { table: 'mauThu_dieuKien' }))
  retarget(g, 'f6', 'lookup2')
  g.edges.push(edge('f20', 'lookup2', 'out', 'rule2'), edge('f21', 'rule2', 'out', 'issue1'))
  assert.deepEqual(flowFindings(g, ctx), [])
})

test('group-may-be-empty: guarded only behind a found branch', () => {
  const grouped = () => {
    const g = minimal()
    Object.assign(byId(g, 'approval1').props, { groups: null, groupFrom: 'cb_nhom_truong_don_vi' })
    return g
  }
  const g = grouped()
  assert.deepEqual(codes(g, 'group-may-be-empty'), [{ severity: 'warning', code: 'group-may-be-empty', node: 'approval1', var: 'cb_found',
    message: 'Khi không tìm thấy dữ liệu "Hồ sơ cán bộ", bước "Phòng A duyệt" không có ai nhận việc và hồ sơ dừng lại: hãy chọn một nhóm nhận thay' }])

  const behind = (rows: CanvasBranchRow[], guarded: boolean) => {
    const h = grouped()
    h.nodes.push(node('gw1', 'branch', { rows, otherwise: true }))
    retarget(h, 'f5', 'gw1')
    retarget(h, 'f4', 'gw1')
    h.edges.push(edge('f20', 'gw1', rows[0].id, guarded ? 'approval1' : 'end-rejected'), edge('f21', 'gw1', 'otherwise', guarded ? 'end-rejected' : 'approval1'))
    return codes(h, 'group-may-be-empty')
  }
  assert.deepEqual(behind([{ id: 'co', when: [found(true)], reason: '' }], true), [])
  assert.deepEqual(behind([{ id: 'khong', when: [found(false)], reason: '' }], false), [])
  assert.equal(behind([{ id: 'co', when: [found(true)], reason: '' }], false).length, 1)
})

test('not-found-unhandled: a reasons table on a column needs a not-found row', () => {
  const g = minimal()
  const t = g.tables[0]
  t.inputs = [{ var: 'cb_found', type: 'boolean', label: '' }, { var: 'cb_don_vi', type: 'string', label: '' }]
  t.rows = [{ id: 'r1', cells: ['== true', '== "X"'], out: ['"Sai đơn vị"'], note: '' }]
  assert.deepEqual(codes(g, 'not-found-unhandled'), [{ severity: 'warning', code: 'not-found-unhandled', node: 'rule1', var: 'cb_found',
    message: 'Khi không tìm thấy dữ liệu "Hồ sơ cán bộ", hồ sơ vẫn đi tiếp qua bước "Điều kiện" mà không ai được báo: hãy thêm một quy tắc cho trường hợp này' }])
  t.rows.push({ id: 'r2', cells: ['== false', '-'], out: ['"Không tìm thấy"'], note: '' })
  assert.deepEqual(codes(g, 'not-found-unhandled'), [])
})

test('not-found-unhandled: an earlier branch on not found handles a later branch', () => {
  const g = minimal()
  g.tables[0].rows[0].cells = ['== true']
  g.nodes.push(
    node('gw1', 'branch', { rows: [{ id: 'khong', when: [found(false)], reason: '' }], otherwise: true }),
    node('gw2', 'branch', { rows: [{ id: 'x', when: [{ var: 'cb_don_vi', op: '==', value: 'X' }], reason: '' }], otherwise: true }),
  )
  retarget(g, 'f5', 'gw2')
  retarget(g, 'f4', 'gw2')
  g.edges.push(edge('f20', 'gw2', 'x', 'approval1'), edge('f21', 'gw2', 'otherwise', 'approval1'))
  assert.deepEqual(codes(g, 'not-found-unhandled').map((f) => f.node), ['gw2'])
  retarget(g, 'f1', 'gw1')
  g.edges.push(edge('f22', 'gw1', 'khong', 'end-rejected'), edge('f23', 'gw1', 'otherwise', 'lookup1'))
  assert.deepEqual(codes(g, 'not-found-unhandled'), [])
})

test('findings are ordered by code, then node, then var', () => {
  const g = withSupplement(minimal())
  g.nodes.push(node('gw1', 'branch', { rows: [{ id: 'a', when: [{ var: 'note', op: '==', value: 'x' }, { var: 'cb_ho_ten', op: '==', ref: 'aaa' }], reason: '' }], otherwise: true }))
  retarget(g, 'f1', 'gw1')
  g.edges.push(edge('f20', 'gw1', 'a', 'lookup1'), edge('f21', 'gw1', 'otherwise', 'lookup1'),
    edge('f22', 'approval1', 'bo-sung', 'revise1'), edge('f23', 'revise1', 'out', 'approval1'))
  assert.deepEqual(flowFindings(g, ctx).map((f) => [f.code, f.node, f.var]), [
    ['undefined-var', 'gw1', 'aaa'], ['undefined-var', 'gw1', 'cb_ho_ten'], ['undefined-var', 'gw1', 'note'],
    ['stale-screening', 'approval1', undefined], ['stale-screening', 'issue1', undefined],
    ['no-recheck', 'issue1', undefined], ['not-found-unhandled', 'gw1', 'cb_found'],
  ])
})

test('a variable belongs to a lookup only when it names a column of that source, longest name first', () => {
  const g = minimal();
  (byId(g, 'start') as StartNode).props.fields.push({ id: 'cb_ghiChu', name: 'Ghi chú cb', type: 'string', required: true })
  g.lookups.push({ order: 2, name: 'cb_dv', view: 'don_vi', column: 'ma', from: 'cb_don_vi' })
  const t = g.tables[0]
  t.inputs = [{ var: 'cb_ghiChu', type: 'string', label: '' }, { var: 'cb_dv_ten', type: 'string', label: '' }]
  t.rows = [{ id: 'r1', cells: ['== "X"', '-'], out: ['"Lý do"'], note: '' }, { id: 'r2', cells: ['-', '== false'], out: ['"x"'], note: '' }]
  const map = dataMapOf(g, ctx)
  assert.equal(map.cb_ghiChu.personal, false)
  assert.equal(map.cb_dv_ten.personal, false)
  assert.equal(map.cb_don_vi.personal, true)
  // cb_dv_ten is the cb_dv lookup's column (not cb's), so only cb_dv needs a not-found row, and the table has none.
  assert.deepEqual(codes(g, 'not-found-unhandled').map((f) => f.var), ['cb_dv_found'])
})

test('the stale-screening witness starts from a revise the start reaches', () => {
  const g = withSupplement(minimal())
  g.nodes.push(node('revise0', 'revise', { fields: [] }), node('staff1', 'staff', { groups: ['phong-a'], groupFrom: null, fields: [] }))
  g.edges.push(edge('f20', 'approval1', 'bo-sung', 'revise1'), edge('f21', 'revise1', 'out', 'staff1'), edge('f22', 'staff1', 'out', 'approval1'),
    edge('f23', 'revise0', 'out', 'approval1'))
  assert.deepEqual(codes(g, 'stale-screening').find((f) => f.node === 'approval1')!.path, ['revise1', 'staff1', 'approval1'])
})

test('not-found-unhandled skips a branch the start cannot reach', () => {
  const g = minimal()
  g.nodes.push(node('gw9', 'branch', { rows: [{ id: 'x', when: [{ var: 'cb_don_vi', op: '==', value: 'X' }], reason: '' }], otherwise: true }))
  g.edges.push(edge('f20', 'gw9', 'x', 'approval1'), edge('f21', 'gw9', 'otherwise', 'approval1'))
  assert.deepEqual(codes(g, 'not-found-unhandled'), [])
})

test('GEN of a hidden branch, of rules by hit policy, and of the bo-sung port', () => {
  const g = minimal()
  const hidden = node('gw1', 'branch', { rows: [{ id: 'hi', when: [{ var: 'cb_don_vi', op: '==', value: 'A' }], reason: 'Lý do' }], otherwise: true })
  const simple = node('gw2', 'branch', { rows: [{ id: 'a', when: [found(true)], reason: '' }], otherwise: true })
  g.nodes.push(hidden, simple)
  for (const port of ['hi', 'otherwise']) assert.deepEqual([...genOf(g, hidden, port, ctx)], ['nhanh1', 'lyDoChuyenCap'])
  assert.deepEqual([...genOf(g, simple, 'a', ctx)], [])

  const rule = byId(g, 'rule1')
  assert.deepEqual([...genOf(g, rule, 'out', ctx)], ['mauThu_dieuKien'])
  g.tables[0].hit = 'FIRST'
  assert.deepEqual([...genOf(g, rule, 'out', ctx)], [])
  g.tables[0].rows.push({ id: 'r2', cells: ['-'], out: ['""'], note: '' })
  assert.deepEqual([...genOf(g, rule, 'out', ctx)], ['reason'])

  const approval = byId(g, 'approval1') as ApprovalNode
  approval.props.decisions = ['duyet', 'tu-choi', 'bo-sung']
  approval.timer = { id: 'approval1Timer', duration: 'P1D', edge: null }
  assert.ok(genOf(g, approval, 'bo-sung', ctx).has('supplementBefore'))
  assert.ok(!genOf(g, approval, 'duyet', ctx).has('supplementBefore'))
  assert.ok(genOf(g, approval, 'duyet', ctx).has('approval1_by'))
  assert.deepEqual([...genOf(g, approval, 'timer', ctx)], [])
})

test('stale-check: without a screening, what is looked up and checked must be looked up and checked again after a correction', () => {
  const plain = (back: string) => {
    const g = withSupplement(minimal())
    g.nodes = g.nodes.filter((n) => n.kind !== 'screening')
    g.edges = g.edges.filter((e) => e.source !== 'screen1')
    retarget(g, 'f3', 'approval1')
    g.edges.push(edge('f20', 'approval1', 'bo-sung', 'revise1'), edge('f21', 'revise1', 'out', back))
    return g
  }
  assert.deepEqual([...codes(plain('lookup1'), 'stale-screening'), ...codes(plain('lookup1'), 'stale-check')], [])
  const old = codes(plain('approval1'), 'stale-check')
  assert.deepEqual(old.map((x) => [x.node, x.severity, x.path]), [['approval1', 'error', ['revise1', 'approval1']], ['issue1', 'error', ['revise1', 'approval1', 'issue1']]])
  assert.equal(old[0].message, 'Sau bước "Trả lại người gửi sửa", hồ sơ tới "Phòng A duyệt" với kết quả cũ: hãy nối về bước tra dữ liệu rồi kiểm tra quy tắc')
  assert.match(codes(plain('rule1'), 'stale-check')[0].message, /hãy nối về bước tra dữ liệu$/)
})

test('stale-check: a check that comes only after the approval is not asked for before it', () => {
  const g = withSupplement(minimal())
  g.nodes = g.nodes.filter((n) => n.kind !== 'screening' && n.kind !== 'rule')
  g.edges = [edge('a', 'start', 'out', 'approval1'), edge('b', 'approval1', 'duyet', 'lookup1'), edge('c', 'lookup1', 'out', 'end-approved'), edge('d', 'approval1', 'tu-choi', 'end-rejected'),
    edge('e', 'approval1', 'bo-sung', 'revise1'), edge('f', 'revise1', 'out', 'approval1')]
  assert.deepEqual(codes(g, 'stale-check'), [])
})

test('stale-screening: a process that looks nothing up and checks nothing may send back straight to the approval', () => {
  const g = withSupplement(minimal())
  g.nodes = g.nodes.filter((n) => !['lookup', 'rule', 'screening'].includes(n.kind))
  g.edges = g.edges.filter((e) => [e.source, e.target].every((id) => g.nodes.some((n) => n.id === id)))
  g.edges.push(edge('f19', 'start', 'out', 'approval1'), edge('f20', 'approval1', 'bo-sung', 'revise1'), edge('f21', 'revise1', 'out', 'approval1'))
  assert.deepEqual(codes(g, 'stale-screening'), [])
})
