// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { linkedData, ruleOf, codeLabel, withOrgLabels } from '../linked.ts'
import type { SourceColumn, SourceDef, SourceRegistry } from '../types.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { staffData } from '../linked.ts'

// Copy of the rows of api.nguon_du_lieu (app/sql/004_lien_thong.sql) these tests use, without value labels (gia_tri);
// test-sources.ts carries the full registry, labels included.
// Each source lists its columns in the registered order (thu_tu 1, 2, 3...), as api.nguon_du_lieu does.
const cols = (spec: Record<string, [string, string]>): Record<string, SourceColumn> =>
  Object.fromEntries(Object.entries(spec).map(([name, [nhan, kieu]], i) => [name, { nhan, kieu, thu_tu: i + 1 }]))
const sources = {
  students: {
    view: 'students', nhan: 'Hồ sơ sinh viên', phong_ban: 'Phòng Đào tạo + Phòng CTSV',
    cot: cols({
      student_id: ['Mã số sinh viên', 'text'], full_name: ['Họ tên', 'text'], class_name: ['Lớp', 'text'],
      faculty: ['Khoa', 'text'], status: ['Tình trạng học tập', 'text'], disciplined: ['Đang bị kỷ luật', 'boolean'],
    }),
  },
  hoc_phan: {
    view: 'hoc_phan', nhan: 'Danh mục học phần', phong_ban: 'Phòng Đào tạo',
    cot: cols({
      ma_hp: ['Mã học phần', 'text'], ten_hp: ['Tên học phần', 'text'], so_tin_chi: ['Số tín chỉ', 'number'],
      bo_mon: ['Bộ môn phụ trách', 'text'], so_clo: ['Số chuẩn đầu ra', 'number'], nhom_truong_bo_mon: ['Nhóm duyệt của bộ môn', 'text'],
    }),
  },
  dinh_muc_con_lai: {
    view: 'dinh_muc_con_lai', nhan: 'Định mức ngân sách còn lại', phong_ban: 'Phòng Kế hoạch - Tài chính',
    cot: cols({
      don_vi: ['Đơn vị', 'text'], han_muc: ['Hạn mức năm', 'number'], nguong_truong_phong: ['Ngưỡng Trưởng phòng duyệt', 'number'],
      da_duyet: ['Đã duyệt', 'number'], con_lai: ['Còn lại', 'number'],
    }),
  },
}

const objects = { lookup_1_hp: 'hoc_phan:ma_hp=maHocPhan', lookup_2_dm: 'dinh_muc_con_lai:don_vi=cb_don_vi' }
const vars = {
  hp_found: true, hp_ma_hp: 'INT3306', hp_ten_hp: 'Phát triển ứng dụng web', hp_so_tin_chi: 3, hp_bo_mon: 'cntt', hp_so_clo: 5,
  hp_nhom_truong_bo_mon: 'tbm-cntt', dm_found: false, ruleOk: false, ruleReasons: 'Hết định mức; Thiếu chữ ký',
}

test('each lookup becomes a labelled block with its source and department, in lookup order', () => {
  const [hp, dm] = linkedData(objects, vars, sources)
  assert.deepEqual({ ...hp, fields: hp.fields.slice(0, 3) }, {
    name: 'hp', source: 'Danh mục học phần', department: 'Phòng Đào tạo', found: true,
    fields: [{ label: 'Mã học phần', value: 'INT3306' }, { label: 'Tên học phần', value: 'Phát triển ứng dụng web' }, { label: 'Số tín chỉ', value: '3' }],
  })
  assert.equal(hp.fields.length, 6, 'every registered column, in the registered order')
  assert.deepEqual(hp.fields.slice(3).map((f) => f.label), ['Bộ môn phụ trách', 'Số chuẩn đầu ra', 'Nhóm duyệt của bộ môn'])
  assert.deepEqual(dm, { name: 'dm', source: 'Định mức ngân sách còn lại', department: 'Phòng Kế hoạch - Tài chính', found: false, fields: [] })
})

test('numbers use Vietnamese grouping, booleans read Có/Không, empty or missing values read an em dash', () => {
  const dm = (v: Record<string, unknown>) => linkedData({ lookup_1_dm: 'dinh_muc_con_lai:don_vi=x' }, v, sources)[0]
  assert.equal(dm({ dm_found: true, dm_han_muc: 150000000 }).fields[1].value, '150.000.000')
  assert.equal(dm({ dm_found: true, dm_han_muc: '150000000' }).fields[1].value, '150.000.000', 'a number sent as text')
  assert.equal(dm({ dm_found: true, dm_con_lai: 0 }).fields[4].value, '0', 'zero is a value, not a gap')
  assert.equal(dm({ dm_found: true, dm_con_lai: -2500000 }).fields[4].value, '-2.500.000')
  for (const bad of [undefined, null, '', ' ', NaN, Infinity, 'abc']) {
    assert.equal(dm({ dm_found: true, dm_han_muc: bad }).fields[1].value, '—', String(bad))
  }
  const sv = (v: Record<string, unknown>) => linkedData({ lookup_1_sv: 'students:student_id=initiator' }, { sv_found: true, ...v }, sources)[0]
  const flag = (v: Record<string, unknown>) => sv(v).fields.find((f) => f.label === 'Đang bị kỷ luật')!.value
  assert.equal(flag({ sv_disciplined: false }), 'Không')
  assert.equal(flag({ sv_disciplined: true }), 'Có')
  assert.equal(flag({ sv_disciplined: 'true' }), 'Có')
  assert.equal(flag({ sv_disciplined: 'false' }), 'Không')
  assert.equal(flag({}), '—')
  assert.equal(sv({ sv_class_name: '' }).fields.find((f) => f.label === 'Lớp')!.value, '—')
  assert.equal(sv({}).fields.find((f) => f.label === 'Lớp')!.value, '—')
  assert.equal(sv({ sv_class_name: 'K65-CNTT' }).fields.find((f) => f.label === 'Lớp')!.value, 'K65-CNTT')
})

test('fields follow thu_tu even when the stored column object comes back in another key order', () => {
  // jsonb returns keys shortest first, then bytewise: not the order they were written in.
  const stored = { ...sources.hoc_phan, cot: Object.fromEntries(Object.entries(sources.hoc_phan.cot).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))) }
  assert.notDeepEqual(Object.keys(stored.cot), Object.keys(sources.hoc_phan.cot), 'the fixture really is reordered')
  assert.deepEqual(Object.keys(stored.cot)[0], 'ma_hp')
  const all = { hp_found: true, hp_ma_hp: 'A', hp_ten_hp: 'B', hp_so_tin_chi: 3, hp_bo_mon: 'C', hp_so_clo: 5, hp_nhom_truong_bo_mon: 'D' }
  const [hp] = linkedData({ lookup_1_hp: 'hoc_phan:ma_hp=x' }, all, { hoc_phan: stored })
  assert.deepEqual(hp.fields.map((f) => f.label), ['Mã học phần', 'Tên học phần', 'Số tín chỉ', 'Bộ môn phụ trách', 'Số chuẩn đầu ra', 'Nhóm duyệt của bộ môn'])
  assert.deepEqual(hp.fields.map((f) => f.value), ['A', 'B', '3', 'C', '5', 'D'])
})

test('a column without thu_tu goes after the numbered ones, in its key order', () => {
  const cot = {
    zz: { nhan: 'Chưa đánh số 1', kieu: 'text' }, b: { nhan: 'Thứ hai', kieu: 'text', thu_tu: 2 },
    yy: { nhan: 'Chưa đánh số 2', kieu: 'text', thu_tu: null }, a: { nhan: 'Thứ nhất', kieu: 'text', thu_tu: 1 },
    xx: { nhan: 'Chưa đánh số 3', kieu: 'text', thu_tu: 'abc' },
  }
  const [x] = linkedData({ lookup_1_x: 'v:a=k' }, { x_found: true, x_zz: 'z', x_b: 'b', x_yy: 'y', x_a: 'a', x_xx: 'x' }, { v: { nhan: 'V', phong_ban: 'P', cot } })
  assert.deepEqual(x.fields.map((f) => f.value), ['a', 'b', 'z', 'y', 'x'])
})

test('found is true only for true or "true"; a row that was not found carries no fields', () => {
  const one = { lookup_1_hp: 'hoc_phan:ma_hp=maHocPhan' }
  assert.equal(linkedData(one, { hp_found: 'true', hp_ma_hp: 'A' }, sources)[0].found, true)
  const gone = linkedData(one, { hp_found: false, hp_ma_hp: 'stale' }, sources)[0]
  assert.deepEqual([gone.found, gone.fields], [false, []])
  assert.deepEqual([linkedData(one, {}, sources)[0].found, linkedData(one, {}, sources)[0].fields], [false, []], 'lookup not run yet')
})

test('lookups without a registered source are skipped, and no lookup means nothing to show', () => {
  assert.deepEqual(linkedData({ lookup_1_x: 'khong_dang_ky:a=b' }, {}, sources), [])
  assert.deepEqual(linkedData({ lookup_1_x: 'constructor:a=b' }, {}, sources), [])
  assert.deepEqual(linkedData({ title: 'x' }, vars, sources), [])
  assert.deepEqual(linkedData({}, vars, {}), [])
  const mixed = linkedData({ lookup_1_x: 'khong_dang_ky:a=b', lookup_2_hp: 'hoc_phan:ma_hp=maHocPhan' }, { hp_found: true }, sources)
  assert.deepEqual(mixed.map((l) => l.name), ['hp'])
})

test('only the registered columns of this lookup are shown, other variables are not', () => {
  const [hp] = linkedData({ lookup_1_hp: 'hoc_phan:ma_hp=x' }, { hp_found: true, hp_ma_hp: 'A', hp_extra: 'ignored', hpx_ma_hp: 'other' }, sources)
  assert.deepEqual(hp.fields.map((f) => f.value), ['A', '—', '—', '—', '—', '—'])
})

test('ruleOf reads the screening result, and is null when no rule ran', () => {
  assert.deepEqual(ruleOf(vars), { ok: false, reasons: ['Hết định mức', 'Thiếu chữ ký'] })
  assert.deepEqual(ruleOf({ ruleOk: true, ruleReasons: '' }), { ok: true, reasons: [] })
  assert.deepEqual(ruleOf({ ruleOk: 'true', ruleReasons: '' }), { ok: true, reasons: [] })
  assert.deepEqual(ruleOf({ ruleOk: 'false', ruleReasons: 'Một lý do' }), { ok: false, reasons: ['Một lý do'] })
  assert.deepEqual(ruleOf({ ruleOk: false }), { ok: false, reasons: [] })
  assert.equal(ruleOf({}), null)
  assert.equal(ruleOf({ ruleReasons: 'Hết định mức' }), null)
  assert.equal(ruleOf(undefined), null)
})

test('a column registered with value labels (gia_tri) shows the label of a code; an unknown code or a gap shows as before', () => {
  const coded = { ...sources.students, cot: { ...sources.students.cot, status: { ...sources.students.cot.status, gia_tri: { 'dang-hoc': 'Đang học', 'bao-luu': 'Bảo lưu' } } } }
  const show = (status: unknown) => linkedData({ lookup_1_sv: 'students:student_id=initiator' }, { sv_found: true, sv_status: status }, { students: coded })[0]
    .fields.find((f) => f.label === 'Tình trạng học tập')!.value
  assert.equal(show('dang-hoc'), 'Đang học')
  assert.equal(show('bao-luu'), 'Bảo lưu')
  assert.equal(show('khac'), 'khac')
  assert.equal(show(''), '—')
  // Own keys only, and only text labels: a code named like an Object.prototype member is not a label.
  assert.equal(show('constructor'), 'constructor')
  const odd = { students: { ...coded, cot: { status: { nhan: 'Tình trạng học tập', kieu: 'text', thu_tu: 1, gia_tri: { x: 5 } } } } }
  assert.equal(linkedData({ lookup_1_sv: 'students:student_id=initiator' }, { sv_found: true, sv_status: 'x' }, odd)[0].fields[0].value, 'x')
})

test('the shared test registry labels the codes the department views hold', () => {
  const label = (view: string, column: string, code: string) => (SOURCES as SourceRegistry)[view].cot![column].gia_tri?.[code]
  assert.equal(label('students', 'status', 'dang-hoc'), 'Đang học')
  assert.equal(label('can_bo', 'don_vi', 'hcth'), 'Phòng Hành chính - Tổng hợp')
  assert.equal(label('hoc_phan', 'bo_mon', 'cntt'), 'Bộ môn Công nghệ phần mềm')
  assert.equal(label('hoc_phan', 'nhom_truong_bo_mon', 'tbm-cntt'), 'Trưởng bộ môn Công nghệ phần mềm')
  assert.equal(label('dinh_muc_con_lai', 'don_vi', 'qtvt'), 'Phòng Quản trị - Vật tư')
})

test('code label: the registered label of a code, else the code as stored', () => {
  const units = (SOURCES as SourceRegistry).dinh_muc_con_lai.cot!.don_vi.gia_tri
  assert.equal(codeLabel('hcth', units), 'Phòng Hành chính - Tổng hợp')
  assert.equal(codeLabel('khoa-moi', units), 'khoa-moi')
  assert.equal(codeLabel('constructor', units), 'constructor')
  assert.equal(codeLabel('hcth', undefined), 'hcth')
  assert.equal(codeLabel('hcth', { hcth: '  ' }), 'hcth')
  assert.equal(codeLabel(7, { 7: 'Bảy' }), 'Bảy')
})

const units = [{ ma_dv: 'hanh-chinh', ten: 'Phòng Hành chính' }]
const roles = [{ ma: 'nhom_truong_don_vi', ten: 'Trưởng Phòng Hành chính' }]
const orgSources = (): { v: SourceDef & { cot: Record<string, SourceColumn> } } => ({ v: { nhan: 'V', phong_ban: 'P', cot_nhom_duyet: ['nhom'], cot: {
  don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, nhom: { nhan: 'Nhóm', kieu: 'text', thu_tu: 2 }, khac: { nhan: 'Khác', kieu: 'text', thu_tu: 3 } } } })

test('withOrgLabels fills unit names and approval-group labels', () => {
  const [x] = linkedData({ lookup_1_x: 'v:don_vi=k' }, { x_found: true, x_don_vi: 'hanh-chinh', x_nhom: 'nhom_truong_don_vi', x_khac: 'hanh-chinh' },
    withOrgLabels(orgSources(), units, roles))
  assert.deepEqual(x.fields.map((f) => f.value), ['Phòng Hành chính', 'Trưởng Phòng Hành chính', 'hanh-chinh'])
})

test('explicit gia_tri wins, other columns are untouched, and the input is not mutated', () => {
  const src = orgSources()
  src.v.cot.don_vi.gia_tri = { 'hanh-chinh': 'Tên đặt tay' }
  const before = JSON.stringify(src)
  const out = withOrgLabels(src, units, roles)
  assert.equal(out.v.cot!.don_vi.gia_tri!['hanh-chinh'], 'Tên đặt tay')
  assert.equal(out.v.cot!.khac.gia_tri, undefined)
  assert.equal(JSON.stringify(src), before)
})

const STAFF_BPMN_WITH_ENUM = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="p" isExecutable="true">
    <startEvent id="start"/>
    <sequenceFlow id="f1" sourceRef="start" targetRef="nhap"/>
    <userTask id="nhap" name="Phòng TC nhập số liệu" flowable:candidateGroups="tc"><extensionElements><flowable:formProperty id="soLieu" name="Số liệu" type="long" required="true"/><flowable:formProperty id="loai" name="Loại" type="enum"><flowable:value id="a" name="Loại A"/><flowable:value id="b" name="Loại B"/></flowable:formProperty></extensionElements></userTask>
    <sequenceFlow id="f2" sourceRef="nhap" targetRef="chua"/>
    <userTask id="chua" name="Chưa chạy" flowable:candidateGroups="tc"><extensionElements><flowable:formProperty id="ghiChu" name="Ghi chú" type="string"/></extensionElements></userTask>
    <sequenceFlow id="f3" sourceRef="chua" targetRef="duyet"/>
    <userTask id="duyet" name="Lãnh đạo duyệt" flowable:candidateGroups="ld"><extensionElements><flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/></flowable:formProperty></extensionElements></userTask>
    <sequenceFlow id="f4" sourceRef="duyet" targetRef="end-approved"/>
    <endEvent id="end-approved"/>
  </process>
</definitions>`

test('staffData lists what each staff step that ran entered, as people read it', () => {
  const doc = parseXml(STAFF_BPMN_WITH_ENUM)
  assert.deepEqual(staffData(doc, { nhap_by: 'tc1', soLieu: 1200000, loai: 'b' }),
    [{ step: 'Phòng TC nhập số liệu', fields: [{ id: 'soLieu', name: 'Số liệu', value: '1.200.000' }, { id: 'loai', name: 'Loại', value: 'Loại B' }] }])
  assert.deepEqual(staffData(doc, {}), [])
  const dated = parseXml(STAFF_BPMN_WITH_ENUM.replace('<startEvent id="start"/>', '<dataObject id="dateFields"><extensionElements><flowable:value>["ghiChu"]</flowable:value></extensionElements></dataObject><startEvent id="start"/>'))
  assert.deepEqual(staffData(dated, { chua_by: 'tc1', ghiChu: '2026-12-23' })[0].fields, [{ id: 'ghiChu', name: 'Ghi chú', value: '23/12/2026' }])
})

test('whoever decides is not shown what only finds the way: the approving group and the account the row was found by', () => {
  const cot = { ma_cb: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, chuc_vu: { nhan: 'Chức vụ', kieu: 'text', thu_tu: 2 }, nhom: { nhan: 'Nhóm duyệt', kieu: 'text', thu_tu: 3 } }
  const reg = { can_bo: { nhan: 'Hồ sơ', phong_ban: 'Nhân sự', cot, cot_nhom_duyet: ['nhom'] } } as unknown as Parameters<typeof linkedData>[2]
  const labels = (deciding: boolean) => linkedData({ lookup_1_cb: 'can_bo:ma_cb=initiator' }, { cb_found: true, cb_ma_cb: 'an', cb_chuc_vu: 'Kỹ sư', cb_nhom: 'x' }, reg, undefined, deciding)[0].fields.map((f) => f.label)
  assert.deepEqual(labels(true), ['Chức vụ'])
  assert.deepEqual(labels(false), ['Mã', 'Chức vụ', 'Nhóm duyệt'])
})
