// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { linkedData, ruleOf } from './linked.js'

// Copy of the rows of api.nguon_du_lieu (app/sql/004_lien_thong.sql) these tests use; test-sources.js has no labels.
const col = (nhan, kieu) => ({ nhan, kieu })
const sources = {
  students: {
    view: 'students', nhan: 'Hồ sơ sinh viên', phong_ban: 'Phòng Đào tạo + Phòng CTSV',
    cot: {
      student_id: col('Mã số sinh viên', 'text'), full_name: col('Họ tên', 'text'), class_name: col('Lớp', 'text'),
      faculty: col('Khoa', 'text'), status: col('Tình trạng học tập', 'text'), disciplined: col('Đang bị kỷ luật', 'boolean'),
    },
  },
  hoc_phan: {
    view: 'hoc_phan', nhan: 'Danh mục học phần', phong_ban: 'Phòng Đào tạo',
    cot: {
      ma_hp: col('Mã học phần', 'text'), ten_hp: col('Tên học phần', 'text'), so_tin_chi: col('Số tín chỉ', 'number'),
      bo_mon: col('Bộ môn phụ trách', 'text'), so_clo: col('Số chuẩn đầu ra', 'number'), nhom_truong_bo_mon: col('Nhóm duyệt của bộ môn', 'text'),
    },
  },
  dinh_muc_con_lai: {
    view: 'dinh_muc_con_lai', nhan: 'Định mức ngân sách còn lại', phong_ban: 'Phòng Kế hoạch - Tài chính',
    cot: {
      don_vi: col('Đơn vị', 'text'), han_muc: col('Hạn mức năm', 'number'), nguong_truong_phong: col('Ngưỡng Trưởng phòng duyệt', 'number'),
      da_duyet: col('Đã duyệt', 'number'), con_lai: col('Còn lại', 'number'),
    },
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
  const dm = (v) => linkedData({ lookup_1_dm: 'dinh_muc_con_lai:don_vi=x' }, v, sources)[0]
  assert.equal(dm({ dm_found: true, dm_han_muc: 150000000 }).fields[1].value, '150.000.000')
  assert.equal(dm({ dm_found: true, dm_han_muc: '150000000' }).fields[1].value, '150.000.000', 'a number sent as text')
  assert.equal(dm({ dm_found: true, dm_con_lai: 0 }).fields[4].value, '0', 'zero is a value, not a gap')
  assert.equal(dm({ dm_found: true, dm_con_lai: -2500000 }).fields[4].value, '-2.500.000')
  for (const bad of [undefined, null, '', ' ', NaN, Infinity, 'abc']) {
    assert.equal(dm({ dm_found: true, dm_han_muc: bad }).fields[1].value, '—', String(bad))
  }
  const sv = (v) => linkedData({ lookup_1_sv: 'students:student_id=initiator' }, { sv_found: true, ...v }, sources)[0]
  const flag = (v) => sv(v).fields.find((f) => f.label === 'Đang bị kỷ luật').value
  assert.equal(flag({ sv_disciplined: false }), 'Không')
  assert.equal(flag({ sv_disciplined: true }), 'Có')
  assert.equal(flag({ sv_disciplined: 'true' }), 'Có')
  assert.equal(flag({ sv_disciplined: 'false' }), 'Không')
  assert.equal(flag({}), '—')
  assert.equal(sv({ sv_class_name: '' }).fields.find((f) => f.label === 'Lớp').value, '—')
  assert.equal(sv({}).fields.find((f) => f.label === 'Lớp').value, '—')
  assert.equal(sv({ sv_class_name: 'K65-CNTT' }).fields.find((f) => f.label === 'Lớp').value, 'K65-CNTT')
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
