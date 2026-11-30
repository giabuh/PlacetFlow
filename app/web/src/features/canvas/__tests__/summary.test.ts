// SPDX-License-Identifier: Apache-2.0
// Checks what each block card summarises and the card size that follows from it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { variablesOf } from '../forms/table-vars.ts'
import { approvalSentence, cardSize, sizeOps, summaryOf } from '../model/summary.ts'
import { CATALOG } from './test-catalog.ts'
import type { ApprovalNode, CanvasField, CanvasFieldType, CanvasGraph, CanvasNode, CanvasOutputValue, NodeKind } from '../model/types.ts'

const node = (kind: NodeKind, props: Record<string, unknown>, extra: Record<string, unknown> = {}): CanvasNode => ({ id: 'n', kind, name: 'N', props, timer: null, ...extra } as CanvasNode)
const field = (id: string, name: string, type: CanvasFieldType = 'string', required = false): CanvasField => ({ id, name, type, required })
const G = (nodes: CanvasNode[] = [], extra: Record<string, unknown> = {}): CanvasGraph => ({ nodes, lookups: [], tables: [], ...extra } as unknown as CanvasGraph)

test('start: 4 lines, rest counted, required marked', () => {
  const fields = [field('a', 'Tiêu đề', 'string', true), field('b', 'Số', 'long'), field('c', 'Loại', 'enum'), field('d', 'Tệp', 'file'), field('e', 'E'), field('f', 'F')]
  const s = summaryOf(node('start', { fields }), G(), CATALOG)
  assert.equal(s.lines.length, 4)
  assert.equal(s.more, 2)
  assert.deepEqual(s.lines.map((l) => l.icon), ['Aa', '#', '◉', '📎'])
  assert.deepEqual(s.lines[0], { icon: 'Aa', text: 'Tiêu đề *', muted: false })
  assert.equal(summaryOf(node('start', { fields: [] }), G(), CATALOG).lines[0].text, 'Chưa có mục nào')
})

test('approval: prompt, groups, timer', () => {
  const none = summaryOf(node('approval', { groups: null, groupFrom: null, decisions: ['duyet', 'tu-choi'] }), G(), CATALOG)
  assert.deepEqual(none.lines, [{ icon: '', text: 'Chưa chọn nhóm duyệt', muted: true }])
  const t = summaryOf(node('approval', { groups: ['hanh-chinh'], groupFrom: null, decisions: ['duyet'] }, { timer: { duration: 'P3D' } }), G(), CATALOG)
  assert.ok(t.lines.some((l) => l.text === 'Hạn 3 ngày'))
  assert.ok(t.lines.some((l) => l.text === 'Hành chính'))
})

test('lookup, branch, rule, end', () => {
  const start = node('start', { fields: [field('so', 'Số tiền', 'long')] })
  const g = G([start], {
    lookups: [{ order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }, { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'so' }],
    tables: [{ key: 't', name: 'T', role: 'value', inputs: [{ var: 'so', type: 'number', label: '' }], outputs: [{ name: 'cap', type: 'string', label: 'Cấp' }], rows: [{ id: 'r1', cells: ['> 100'], out: ['"GĐ"'], note: '' }] }],
  })
  assert.deepEqual(summaryOf(node('lookup', {}), g, CATALOG).lines.map((l) => l.text), ['Hồ sơ nhân viên, theo người gửi', 'Định mức, theo Số tiền'])
  assert.equal(summaryOf(node('lookup', {}), G(), CATALOG).lines[0].text, 'Chưa chọn nguồn dữ liệu')
  assert.equal(summaryOf(node('branch', { rows: [], otherwise: true }), g, CATALOG).lines[0].text, 'Chưa có điều kiện')
  assert.equal(summaryOf(node('branch', { rows: [{ id: 'r1', when: [{ var: 'so', op: '>', value: 1000 }] }], otherwise: true }), g, CATALOG).lines[0].text, 'Số tiền lớn hơn 1.000')
  assert.equal(summaryOf(node('rule', { table: 't' }), g, CATALOG).lines[0].text, 'Nếu Số tiền lớn hơn 100 → Cấp = GĐ')
  // an unquoted literal in a text column shows as typed, not as an object
  const lit = G([start], { tables: [{ key: 'u', name: 'U', role: 'value', inputs: [], outputs: [{ name: 'cap', type: 'string', label: '' }], rows: [{ id: 'r1', cells: [], out: ['3'], note: '' }] }] })
  assert.equal(summaryOf(node('rule', { table: 'u' }), lit, CATALOG).lines[0].text, 'Mọi trường hợp → Kết quả chưa đặt tên = 3')
  // a branch on a lookup result names the source, not the internal id
  const viaHs = G([start], { lookups: [{ order: 1, name: 'cb', view: 'ho_so', column: 'ma', from: 'initiator' }] })
  const found = summaryOf(node('branch', { rows: [{ id: 'r1', when: [{ var: 'cb_found', op: '==', value: false }] }], otherwise: true }), viaHs, CATALOG).lines[0].text
  assert.ok(found.includes('Hồ sơ nhân viên') && !found.includes('cb'), found)
  assert.equal(summaryOf(node('rule', { table: 'x' }), g, CATALOG).lines[0].text, 'Chưa có quy tắc')
  assert.deepEqual(summaryOf(node('end', { outcome: 'rejected' }), g, CATALOG).lines, [])
})

test('cardSize', () => {
  const a = node('approval', { groups: ['hanh-chinh', 'ban-giam-doc'], groupFrom: null, decisions: ['duyet', 'tu-choi'] })
  assert.deepEqual(cardSize(a, G(), CATALOG), { w: 96, h: 96 })
  assert.deepEqual(cardSize(node('end', { outcome: 'approved' }), G(), CATALOG), { w: 64, h: 64 })
})

test('the timer line comes before the groups, so it survives the 4-line cut', () => {
  const groups = ['hanh-chinh', 'ban-giam-doc', 'nhan-vien', 'quan-tri-quy-trinh', 'hanh-chinh']
  const s = summaryOf(node('approval', { groups, groupFrom: null, decisions: ['duyet'] }, { timer: { duration: 'PT2H' } }), G(), CATALOG)
  assert.equal(s.lines[0].text, 'Hạn 2 giờ')
  assert.equal(s.more, 2)
})

test('revise, staff, issue and groupFrom', () => {
  const start = node('start', { fields: [field('so', 'Số tiền', 'long')] })
  const g = G([start])
  assert.deepEqual(summaryOf(node('revise', { fields: [field('a', 'Lý do', 'string', true)] }), g, CATALOG).lines, [{ icon: 'Aa', text: 'Lý do *', muted: false }])
  assert.equal(summaryOf(node('revise', { fields: [] }), g, CATALOG).lines[0].text, 'Chưa có mục nào')
  const staff = summaryOf(node('staff', { groups: ['hanh-chinh'], groupFrom: null, fields: [field('a', 'Ghi chú')] }), g, CATALOG)
  assert.deepEqual(staff.lines.map((l) => l.text), ['Hành chính', 'Ghi chú'])
  assert.equal(summaryOf(node('issue', {}), G([], { document: { template: 'phieu-phe-duyet' } }), CATALOG).lines[0].text, 'Phiếu phê duyệt')
  assert.deepEqual(summaryOf(node('issue', {}), G([], { document: { template: null } }), CATALOG).lines[0], { icon: '', text: 'Chưa chọn mẫu văn bản', muted: true })
  assert.equal(summaryOf(node('approval', { groups: null, groupFrom: 'so', decisions: ['duyet'] }), g, CATALOG).lines[0].text, 'Theo Số tiền')
})

test('sizeOps only touches blocks whose size differs', () => {
  const a = { ...node('end', { outcome: 'approved' }), id: 'e1', size: { w: 64, h: 64 } }
  const b = { ...node('end', { outcome: 'approved' }), id: 'e2', size: { w: 1, h: 1 } }
  assert.deepEqual(sizeOps(G([a, b]), CATALOG), [{ op: 'setProps', id: 'e2', path: 'size', value: { w: 64, h: 64 } }])
})

test('approvalSentence: groups, timer, decisions, column, no group', () => {
  const ap = (props: Record<string, unknown>, extra?: Record<string, unknown>) => node('approval', { groups: null, groupFrom: null, decisions: ['duyet'], ...props }, extra) as ApprovalNode
  const s = (n: ApprovalNode, g = G()) => approvalSentence(n, g, CATALOG)
  assert.equal(s(ap({ groups: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi', 'bo-sung'] }, { timer: { duration: 'P3D' } })), 'Ban Giám đốc duyệt, hạn 3 ngày. Được chọn: Duyệt, Từ chối, Yêu cầu bổ sung.')
  assert.equal(s(ap({ groups: ['hanh-chinh', 'ban-giam-doc'] })), 'Hành chính, Ban Giám đốc duyệt. Được chọn: Duyệt.')
  assert.equal(s(ap({})), 'Chưa chọn ai duyệt. Được chọn: Duyệt.')
  const g = G([{ id: 'start', kind: 'start', props: { fields: [field('so', 'Số tiền', 'long')] } } as CanvasNode])
  assert.equal(s(ap({ groupFrom: 'so', decisions: ['duyet', 'tu-choi'] }, { timer: { duration: 'PT2H' } }), g), 'Người theo Số tiền duyệt, hạn 2 giờ. Được chọn: Duyệt, Từ chối.')
})

test('rule-table outputs read by their label and role codes by the role name', () => {
  const t = { key: 't', name: 'Đề nghị: cấp duyệt', role: 'value', inputs: [], outputs: [{ name: 'capDuyet', type: 'string', label: 'Cấp duyệt' }], rows: [{ id: 'r1', cells: [], out: ['"ban-giam-doc"'], note: '' }] }
  const g = G([node('start', { fields: [] })], { tables: [t] })
  const br = node('branch', { rows: [{ id: 'r1', when: [{ var: 'capDuyet', op: '==', value: 'ban-giam-doc' }] }], otherwise: true })
  assert.equal(summaryOf(br, g, CATALOG).lines[0].text, 'Cấp duyệt bằng Ban Giám đốc')
  assert.equal(summaryOf(node('rule', { table: 't' }), g, CATALOG).lines[0].text, 'Mọi trường hợp → Cấp duyệt = Ban Giám đốc')
})

test('approvalSentence reads an ISO duration it cannot say in words as a custom deadline, never as typed', () => {
  assert.ok(approvalSentence(node('approval', { groups: ['hanh-chinh'], groupFrom: null, decisions: ['duyet'] }, { timer: { duration: 'PT30S' } }) as ApprovalNode, G(), CATALOG).includes('hạn tùy chỉnh') && !approvalSentence(node('approval', { groups: ['hanh-chinh'], groupFrom: null, decisions: ['duyet'] }, { timer: { duration: 'PT30S' } }) as ApprovalNode, G(), CATALOG).includes('PT30S'))
})

test('builder-written outputs without a label still read as words', () => {
  const t = { key: 't', name: 'T', role: 'value', inputs: [], outputs: [{ name: 'capDuyet', type: 'string', label: '' }], rows: [] }
  assert.equal(variablesOf(G([node('start', { fields: [] })], { tables: [t] }), CATALOG).find((v) => v.id === 'capDuyet')!.label, 'Cấp duyệt')
})

test('variablesOf offers staff and revise fields and the approval results, all labelled', () => {
  const g = G([node('start', { fields: [{ id: 'muc1', name: 'Số tiền', type: 'long' }] }), { ...node('staff', { fields: [{ id: 'muc7', name: 'Ý kiến phòng', type: 'string' }, { id: 'tep', name: 'Tệp', type: 'file' }] }), id: 's1' },
    { ...node('revise', { fields: [{ id: 'muc1', name: 'Số tiền', type: 'long' }] }), id: 'v1' }, { ...node('approval', { groups: [], groupFrom: null, decisions: ['duyet'] }), id: 'a1' }])
  const vars = variablesOf(g, CATALOG)
  const by = Object.fromEntries(vars.map((v) => [v.id, v]))
  assert.equal(vars.filter((v) => v.id === 'muc1').length, 1)
  assert.deepEqual(by.muc7, { id: 'muc7', label: 'Ý kiến phòng', kind: 'string' })
  assert.equal(by.tep, undefined)
  assert.equal(by.decision.label, 'Kết quả duyệt')
  assert.equal(by.initiator.label, 'Người gửi')
})

test('cards name a role the org lacks as a missing group', () => {
  const t = summaryOf(node('approval', { groups: ['truong-phong'], groupFrom: null, decisions: ['duyet'] }), G(), CATALOG)
  assert.ok(t.lines.some((l) => l.text === 'Nhóm không còn trong đơn vị'))
  // a legacy output without values keeps the raw code; it never reads as a missing group
  const b = summaryOf(node('branch', { rows: [{ id: 'r', when: [{ var: 'capDuyet', op: '==', value: 'truong-phong' }] }] }), G(), CATALOG)
  assert.equal(b.lines[0].text, 'Cấp duyệt bằng truong-phong')
})

const VALUES: CanvasOutputValue[] = [{ from: 'custom', code: 'truong-don-vi', label: 'Trưởng đơn vị của người gửi' }, { from: 'group', code: 'hanh-chinh', label: 'nhãn cũ' }]
const ruleG = (values: CanvasOutputValue[] | null) => G([], { tables: [{ key: 't', name: 'T', role: 'value', hit: 'FIRST', inputs: [{ var: 'x', type: 'number', label: '' }],
  outputs: [{ name: 'capDuyet', type: 'string', label: 'Cấp duyệt', ...(values ? { values } : {}) }],
  rows: [{ id: 'a', cells: ['> 1'], out: ['"truong-don-vi"'], note: '' }, { id: 'b', cells: ['-'], out: ['"hanh-chinh"'], note: '' }] }] })

test('rule and branch lines show value names: custom label, group name from roles, legacy group fallback', () => {
  const r = summaryOf(node('rule', { table: 't' }), ruleG(VALUES), CATALOG)
  assert.match(r.lines[0].text, /→ Cấp duyệt = Trưởng đơn vị của người gửi$/)
  assert.match(r.lines[1].text, /= Hành chính$/)
  const legacy = summaryOf(node('rule', { table: 't' }), ruleG(null), CATALOG)
  assert.match(legacy.lines[0].text, /= truong-don-vi$/)
  assert.match(legacy.lines[1].text, /= Hành chính$/)
  const b = summaryOf(node('branch', { rows: [{ id: 'r', when: [{ var: 'capDuyet', op: '==', value: 'truong-don-vi' }] }] }), ruleG(VALUES), CATALOG)
  assert.equal(b.lines[0].text, 'Cấp duyệt bằng Trưởng đơn vị của người gửi')
})

test('cards never show a raw view, template code or ISO duration', () => {
  const gone = G([node('start', { fields: [] })], { lookups: [{ order: 1, name: 'zz', view: 'nguon_cu', column: 'ma', from: 'initiator' }], document: { template: 'mau-cu', ledger: null } })
  assert.equal(summaryOf(node('lookup', {}), gone, CATALOG).lines[0].text, 'Nguồn không còn trong hệ thống, theo người gửi')
  assert.equal(summaryOf(node('issue', {}), gone, CATALOG).lines[0].text, 'Mẫu không còn trong hệ thống')
  const t = summaryOf(node('approval', { groups: ['hanh-chinh'], groupFrom: null, decisions: ['duyet'] }, { timer: { duration: 'PT30S' } }), G(), CATALOG)
  assert.ok(t.lines.some((l) => l.text === 'Hạn tùy chỉnh'))
})

test('cards use the org terms, not hard-coded business words', async () => {
  const { applyConfig } = await import('../../../core/terms.ts')
  applyConfig({ terms: { nguoiGui: 'phụ huynh', vanBan: 'quyết định' } })
  try {
    const g = G([node('start', { fields: [] })], { lookups: [{ order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }] })
    assert.equal(summaryOf(node('lookup', {}), g, CATALOG).lines[0].text, 'Hồ sơ nhân viên, theo phụ huynh')
    assert.equal(summaryOf(node('issue', {}), g, CATALOG).lines[0].text, 'Chưa chọn mẫu quyết định')
  } finally {
    applyConfig({})
  }
})

test('write: no source yet, then the operation, the key and each column with where its value comes from', () => {
  const catalog = { ...CATALOG, sources: [...CATALOG.sources, { view: 'ncc', nhan: 'Nhà cung cấp', cot: { mst: { nhan: 'Mã số thuế' }, ten: { nhan: 'Tên nhà cung cấp' }, tt: { nhan: 'Trạng thái' } } }] }
  const g = G([node('start', { fields: [field('title', 'Tiêu đề'), field('so_thue', 'Mã số thuế')] })])
  const blank = { view: '', op: 'them', key: { column: '', from: '' }, fields: [] }
  assert.deepEqual(summaryOf(node('write', blank), g, catalog).lines, [{ icon: '', text: 'Chưa chọn nguồn', muted: true }])
  const set = { view: 'ncc', op: 'them', key: { column: 'mst', from: 'so_thue' }, fields: [{ column: 'ten', from: 'title', value: null }] }
  assert.deepEqual(summaryOf(node('write', set), g, catalog).lines.map((l) => l.text), ['Thêm dòng vào Nhà cung cấp', 'Khóa: Mã số thuế = Mã số thuế', 'Tên nhà cung cấp ← Tiêu đề'])
  const change = { ...set, op: 'sua', key: { column: 'mst', from: '' }, fields: [{ column: 'tt', from: null, value: 'Đang giao dịch' }] }
  assert.deepEqual(summaryOf(node('write', change), g, catalog).lines.map((l) => l.text), ['Sửa dòng trong Nhà cung cấp', 'Khóa: Mã số thuế = …', 'Trạng thái ← "Đang giao dịch"'])
})
