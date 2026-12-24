// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as L from '../labels.ts'
import { dataMapOf } from '../flow.ts'
import { DEFAULT_TERMS, mergeTerms, wordsFrom } from '../../org/terms.ts'
import type { Terms } from '../../org/types.ts'
import type { CanvasGraph, CanvasLabelCtx } from '../types.ts'

const fixture = (n: string): CanvasGraph => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'))
const SCHOOL = mergeTerms({ nguoiGui: 'phụ huynh', vanBan: 'quyết định', phongBan: 'tổ bộ môn', hoSo: 'đơn', quyTrinh: 'thủ tục', nguoiDuyet: 'giáo viên chủ nhiệm', donVi: 'trường' })
const col = (nhan: string, kieu = 'text') => ({ nhan, kieu })
const SOURCES = {
  can_bo: { nhan: 'Cán bộ', cot: { ma_cb: col('Mã cán bộ'), ho_ten: col('Họ tên'), don_vi: col('Đơn vị'), nhom_truong_don_vi: col('Nhóm trưởng'), luong: col('', 'number') } },
  can_bo_dv: { nhan: 'Đơn vị cán bộ', cot: { ten: col('Tên') } },
}
const ROLES = [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }, { ma: 'trong', ten: ' ' }]
const ctx = (terms?: Partial<Terms>): CanvasLabelCtx => ({ sources: SOURCES, roles: ROLES, words: wordsFrom(terms) })
const BASE = ctx()

const node = (id: string, kind: string, props: Record<string, unknown> = {}, name = '') => ({ id, kind, name, props, parts: {} })
const graph = {
  process: {},
  nodes: [
    node('start', 'start', { fields: [{ id: 'muc1', name: 'Số tiền', type: 'long' }, { id: 'muc2', name: '', type: 'string' }] }),
    node('staff1', 'staff', { fields: [{ id: 'muc7', name: 'Ý kiến phòng', type: 'string' }] }, 'Phòng nhập'),
    node('revise1', 'revise', { fields: [{ id: 'muc1', name: 'Số tiền', type: 'long' }] }),
    node('approval1', 'approval', {}, 'Trưởng phòng duyệt'),
    node('approval2', 'approval', {}),
    { ...node('gw1', 'branch', { rows: [] }, 'Chọn cấp'), parts: { dmn: { table: 'k_nhanh2' } } },
    node('issue1', 'issue'),
  ],
  lookups: [{ order: 1, name: 'cb', view: 'can_bo' }, { order: 2, name: 'cb_dv', view: 'can_bo_dv' }, { order: 3, name: 'gone', view: 'mat_roi' }],
  tables: [
    { key: 'k1', name: 'Mức', role: 'value', outputs: [{ name: 'mucPhi', label: 'Mức phí', type: 'number' }, { name: 'capDuyet', label: '', type: 'string' }, { name: 'soLan', label: '', type: 'number' }] },
    { key: 'k_ly_do', name: 'Điều kiện', role: 'reasons', hit: 'COLLECT', outputs: [{ name: 'reason', type: 'string' }] },
    { key: 'k_khong_ten', name: '', role: 'reasons', hit: 'COLLECT', outputs: [] },
    { key: 'k_nhanh2', name: 'Chọn cấp', role: 'branch', hit: 'FIRST', outputs: [{ name: 'nhanh2', type: 'string', label: '' }] },
  ],
}
const label = (name: string, c: CanvasLabelCtx = BASE) => L.labelOf(graph, c, name)

test('the module imports only the identical output-values.ts (web holds byte-identical copies, see labels-copy.test.ts)', () => {
  const imports = readFileSync(new URL('../labels.ts', import.meta.url), 'utf8').match(/^\s*import\b.*$/gm)!
  assert.equal(imports.length, 1)
  assert.match(imports[0], /from '\.\/output-values\.ts'/)
})

test('form fields: start, staff and revise, by the designer\'s name', () => {
  assert.equal(label('muc1'), 'Số tiền')
  assert.equal(label('muc7'), 'Ý kiến phòng')
  assert.equal(label('muc2'), L.UNNAMED_FIELD)
  assert.equal(L.fieldLabel(graph, 'muc7'), 'Ý kiến phòng')
  assert.equal(L.fieldLabel(graph, 'muc2'), L.UNNAMED_FIELD)
  assert.equal(L.fieldLabel(graph, 'nope'), null)
})

test('lookup columns read "Nguồn · Cột", the longest lookup name first', () => {
  assert.equal(label('cb_ho_ten'), 'Cán bộ · Họ tên')
  assert.equal(label('cb_dv_ten'), 'Đơn vị cán bộ · Tên')
  assert.equal(label('cb_luong'), `Cán bộ · ${L.UNNAMED_COLUMN}`)
  assert.equal(label('gone_x'), L.MISSING_SOURCE)
  assert.equal(label('cb_khong_co'), L.STALE)
  assert.equal(L.sourceColumnLabel(BASE, 'can_bo', 'ho_ten'), 'Cán bộ · Họ tên')
  assert.equal(L.columnLabel(BASE, 'can_bo', 'ho_ten'), 'Họ tên')
  assert.equal(L.columnLabel(BASE, 'can_bo', 'x'), L.STALE)
  assert.equal(L.columnLabel(BASE, 'mat_roi', 'x'), L.STALE)
})

test('lookup flags and configs name the source', () => {
  assert.equal(label('cb_found'), 'Cán bộ: có dữ liệu')
  assert.equal(label('gone_found'), `${L.MISSING_SOURCE}: có dữ liệu`)
  assert.equal(label('lookup_1_cb'), 'Cấu hình tra cứu: Cán bộ')
  assert.equal(label('lookup_9_ghost'), `Cấu hình tra cứu: ${L.MISSING_SOURCE}`)
  assert.equal(L.sourceLabel(BASE, 'can_bo'), 'Cán bộ')
  assert.equal(L.sourceLabel(BASE, 'mat_roi'), L.MISSING_SOURCE)
})

test('table outputs: label, then the builder words, then a neutral phrase', () => {
  assert.equal(label('mucPhi'), 'Mức phí')
  assert.equal(label('capDuyet'), 'Cấp duyệt')
  assert.equal(label('soLan'), L.UNNAMED_OUTPUT)
  assert.equal(label('lyDoChuyenCap'), 'Lý do chuyển cấp')
})

test('reason-table keys and hidden branch outputs are system words, never the key', () => {
  assert.equal(label('k_ly_do'), 'Các lý do của "Điều kiện"')
  assert.equal(label('k_khong_ten'), 'Các lý do của quy tắc')
  assert.equal(label('nhanh2'), 'Trường hợp đã chọn ở "Chọn cấp"')
  assert.equal(label('nhanh5'), 'Trường hợp đã chọn')
  for (const n of ['k_ly_do', 'nhanh2', 'nhanh5']) assert.equal(L.isSystem(graph, n), true, n)
})

test('<node>_by names the step, never its id', () => {
  assert.equal(label('approval1_by'), 'Người xử lý: Trưởng phòng duyệt')
  assert.equal(label('approval2_by'), 'Người xử lý: Duyệt')
  assert.equal(label('ghost_by'), 'Người xử lý')
})

test('every engine variable reads as words, and the business words follow the org terms', () => {
  const engine = ['initiator', 'quanLyNhom', 'moTa', 'phongBan', 'decision', 'comment', 'lastApprover', 'lastApproverGroup', 'approvalTrail',
    'approvers', 'exceptionNote', 'supplementBefore', 'supplementChanges', 'revisionHistory', 'ruleOk', 'ruleReasons', 'aiVerdict', 'aiReview',
    'issued', 'documentId', 'issueError', 'workerError', 'documentTemplate', 'ledgerAmount', 'ledgerUnit', 'screeningRule', 'screeningCriteria',
    'screeningNormal', 'screeningFields', 'screeningContext', 'screeningAttachment', 'lyDoChuyenCap']
  for (const n of engine) {
    assert.notEqual(label(n), n, n)
    assert.notEqual(label(n), L.STALE, n)
    assert.equal(L.isSystem(graph, n), true, n)
  }
  assert.equal(label('initiator'), 'Người gửi')
  assert.equal(label('decision'), 'Kết quả duyệt')
  assert.equal(label('documentTemplate'), 'Mẫu văn bản')
  const school = ctx(SCHOOL)
  assert.equal(label('initiator', school), 'Phụ huynh')
  assert.equal(label('documentTemplate', school), 'Mẫu quyết định')
  assert.equal(label('phongBan', school), 'Tổ bộ môn phụ trách')
  assert.equal(label('issued', school), 'Đã cấp quyết định')
  assert.equal(label('documentId', school), 'Mã quyết định đã cấp')
  assert.equal(label('issueError', school), 'Lỗi khi cấp quyết định')
  assert.equal(label('revisionHistory', school), 'Lịch sử sửa đơn')
  assert.equal(label('supplementBefore', school), 'Đơn trước khi bổ sung')
  assert.equal(label('moTa', school), 'Mô tả thủ tục')
  assert.equal(label('comment', school), 'Ý kiến giáo viên chủ nhiệm')
  // No default business word survives once every term is renamed.
  const renamed = ctx(mergeTerms(Object.fromEntries(Object.keys(DEFAULT_TERMS).map((k) => [k, `zz${k}`]))))
  const defaults = Object.values(DEFAULT_TERMS)
  for (const n of engine) for (const w of defaults) assert.ok(!label(n, renamed).toLocaleLowerCase('vi').includes(w), `${n} hard-codes "${w}"`)
  for (const k of ['start', 'revise', 'issue', 'issueTask']) for (const w of defaults) assert.ok(!L.kindTitle(renamed, k).toLocaleLowerCase('vi').includes(w), k)
})

test('isSystem: fields, outputs, columns and unknown names are not system', () => {
  for (const n of ['muc1', 'muc7', 'mucPhi', 'capDuyet', 'cb_ho_ten', 'unknown']) assert.equal(L.isSystem(graph, n), false, n)
  for (const n of ['cb_found', 'lookup_1_cb', 'approval1_by']) assert.equal(L.isSystem(graph, n), true, n)
  // a form field that shares an engine name is the designer's
  const g = { ...graph, nodes: [node('start', 'start', { fields: [{ id: 'decision', name: 'Quyết định riêng', type: 'string' }] })] }
  assert.equal(L.isSystem(g, 'decision'), false)
  assert.equal(L.labelOf(g, BASE, 'decision'), 'Quyết định riêng')
})

test('unknown names read as stale data, never the raw name', () => {
  assert.equal(label('totally_unknown'), L.STALE)
})

test('steps: name, else the kind title in org words, else a neutral phrase', () => {
  assert.equal(L.nodeLabel(graph, BASE, 'approval1'), 'Trưởng phòng duyệt')
  assert.equal(L.nodeLabel(graph, BASE, 'approval2'), 'Duyệt')
  assert.equal(L.nodeLabel(graph, BASE, 'issue1'), 'Cấp văn bản')
  assert.equal(L.nodeLabel(graph, ctx(SCHOOL), 'issue1'), 'Cấp quyết định')
  assert.equal(L.nodeLabel(graph, BASE, 'ghost'), L.MISSING_STEP)
  assert.equal(L.kindTitle(BASE, 'start'), 'Người gửi nộp hồ sơ')
  assert.equal(L.kindTitle(ctx(SCHOOL), 'start'), 'Phụ huynh nộp đơn')
  assert.equal(L.kindTitle(ctx(SCHOOL), 'revise'), 'Trả lại phụ huynh sửa')
  for (const k of ['start', 'lookup', 'rule', 'branch', 'approval', 'approvalTask', 'staff', 'revise', 'screening', 'issue', 'issueTask', 'end']) assert.ok(L.kindTitle(BASE, k), k)
})

test('groups read by the role name', () => {
  assert.equal(L.roleLabel(BASE, 'ban-giam-doc'), 'Ban Giám đốc')
  assert.equal(L.roleLabel(BASE, 'trong'), L.UNNAMED_GROUP)
  assert.equal(L.roleLabel(BASE, 'truong-phong'), 'Nhóm không còn trong đơn vị')
  assert.equal(L.roleLabel(ctx(SCHOOL), 'truong-phong'), 'Nhóm không còn trong trường')
  assert.doesNotMatch(L.roleLabel({ ...BASE, roles: null }, 'truong-phong'), /truong-phong/)
})

test('kinds, rows and branches in words', () => {
  assert.equal(L.kindWord('string'), 'Chữ')
  assert.equal(L.kindWord('number'), 'Số')
  assert.equal(L.kindWord('boolean'), 'Đúng / Sai')
  assert.equal(L.kindWord('long'), 'Số')
  assert.equal(L.kindWord('weird'), 'Loại khác')
  assert.equal(L.rowWord(0), 'Dòng số 1')
  assert.equal(L.branchWord(1), 'Trường hợp 2')
})

test('sourceMap turns the catalog list into the server map', () => {
  const list = [{ view: 'a', nhan: 'A', cot: {} }, { view: 'b', nhan: 'B', cot: {} }]
  assert.deepEqual(L.sourceMap(list), { a: list[0], b: list[1] })
  assert.deepEqual(L.sourceMap(undefined), {})
  assert.equal(typeof L.labelsOf(graph, BASE), 'function')
  assert.equal(L.labelsOf(graph, BASE)('muc1'), 'Số tiền')
})

test('every variable a real graph produces has a label that is not its raw name', () => {
  const g = fixture('minimal')
  const sources = { can_bo: { nhan: 'Cán bộ', cot: { ma_cb: col('Mã'), ho_ten: col('Họ tên'), don_vi: col('Đơn vị'), nhom_truong_don_vi: col('Nhóm trưởng') } } }
  const c = { sources, roles: [], words: wordsFrom(SCHOOL) }
  for (const name of Object.keys(dataMapOf(g, { sources }))) {
    const l = L.labelOf(g, c, name)
    assert.notEqual(l, name, name)
    assert.notEqual(l, L.STALE, name)
  }
})

test('valueNamer: number and boolean outputs by cell, a gone choice reads giá trị đã bị xoá', () => {
  const g = { tables: [{ role: 'value', outputs: [
    { name: 'diem', type: 'number', values: [{ from: 'custom' as const, code: 2, label: 'Hai' }] },
    { name: 'ok', type: 'boolean', values: [{ from: 'custom' as const, code: true, label: '' }] },
    { name: 'cap', type: 'string', values: [{ from: 'custom' as const, code: 'a', label: 'Loại A' }] }] }], nodes: [], lookups: [] }
  const name = L.valueNamer(g, { roles: null })
  assert.equal(name('diem', 2), 'Hai')
  assert.equal(name('ok', true), 'Có')
  assert.equal(name('cap', 'a'), 'Loại A')
  assert.equal(name('cap', 'zzz'), 'giá trị đã bị xoá')
  assert.equal(name('cap', ''), '')
})

test('a folded value table whose output is nhanhN reads as the branch, not as an unnamed result', () => {
  const g = { ...graph, tables: [...graph.tables, { key: 'k_nhanh2v', name: 'Giá trị', role: 'value', outputs: [{ name: 'nhanh2', type: 'string', label: '' }] }] }
  g.tables = g.tables.filter((x) => x.key !== 'k_nhanh2')
  g.nodes = g.nodes.map((n) => (n.id === 'gw1' ? { ...n, parts: { dmn: { table: 'k_nhanh2v' } } } : n))
  assert.equal(L.labelOf(g, BASE, 'nhanh2'), 'Trường hợp đã chọn')
  assert.notEqual(L.labelOf(g, BASE, 'nhanh2'), L.UNNAMED_OUTPUT)
})
