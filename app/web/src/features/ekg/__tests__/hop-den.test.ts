// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decisionLabel, checkLines, checkOk, anchor, deciderNote, sealBadge, sealsByStep, unmatchedSeals, unitRows, changeText, figureLine, canCuView, hienThiText, troLyNote } from '../hop-den.ts'

test('decisions are worded', () => {
  assert.deepEqual(['duyet', 'tu-choi', 'bo-sung'].map(decisionLabel), ['Duyệt', 'Từ chối', 'Yêu cầu bổ sung'])
})

test('the check has three lines and an anchor', () => {
  const check = { bamKhop: true, soKhop: true, chuoiKhop: false, dauSo: { seq: 128, hash: '3f9a1c2e5b7d9f00aabbccddeeff0011' } }
  assert.deepEqual(checkLines(check), [
    { text: 'Nội dung không đổi từ lúc quyết định', ok: true }, { text: 'Khớp với dòng đã ghi trong sổ', ok: true }, { text: 'Các dòng trước đó trong sổ cũng không bị sửa', ok: false }])
  assert.equal(checkOk(check), false)
  assert.equal(checkOk({ ...check, chuoiKhop: true }), true)
  assert.equal(anchor(check), 'dòng 128 · 3f9a1c2e5b7d9f00aabbccddeeff0011')
})

test('a viewer other than the decider is told whom "bạn" means', () => {
  const by = { username: 'tp.kho', name: 'Lê Văn Kho' }
  assert.equal(deciderNote(by, 'gd'), '"Bạn" trong các dòng dưới là Lê Văn Kho, người đã quyết định.')
  assert.equal(deciderNote({ username: 'tp.kho' }, 'gd'), '"Bạn" trong các dòng dưới là tp.kho, người đã quyết định.')
  assert.equal(deciderNote(by, 'tp.kho'), '')
})

test('the seal badge', () => {
  assert.deepEqual(sealBadge({ ok: true }), { text: 'Bản ghi còn nguyên', tone: 'good' })
  assert.deepEqual(sealBadge({ ok: false }), { text: 'Bản ghi không khớp', tone: 'bad' })
})

test('a done step takes a seal of the same decision within a minute', () => {
  const steps = [
    { state: 'done', decision: 'bo-sung', at: '2026-11-01T09:00:00Z' }, { state: 'done', decision: 'duyet', at: '2026-11-02T09:00:00Z' },
    { state: 'next' }, { state: 'done', decision: 'duyet', at: '2026-11-03T09:00:00Z' },
  ]
  const seals = [{ seq: 2, at: '2026-11-02T09:00:05Z', decision: 'duyet', ok: true }, { seq: 1, at: '2026-11-01T09:00:03Z', decision: 'bo-sung', ok: false }]
  assert.deepEqual(sealsByStep(steps, seals).map((s) => s?.seq ?? null), [1, 2, null, null])
})

test('units of both days are joined, with the note for a unit not yet recorded', () => {
  const ngay = { ngay: '2026-06-01', don_vi: [
    { unit: 'a', label: 'A', head: 'x', head_label: 'Trưởng A', han_muc: 5, da_duyet: 1, dang_cho: 2, so_de_nghi: 3, tu_ngay: '2026-06-01' },
    { unit: 'b', label: 'B', head: 'y', head_label: null, han_muc: null, da_duyet: null, dang_cho: null, so_de_nghi: 0, tu_ngay: '2026-09-05' }] }
  const homNay = { ngay: '2026-11-06', don_vi: [{ unit: 'b', label: 'B', han_muc: 9, da_duyet: 4, dang_cho: 0, so_de_nghi: 6 }, { unit: 'c', label: 'C', han_muc: 1, da_duyet: 0, dang_cho: 0, so_de_nghi: 0 }] }
  const rows = unitRows(ngay, homNay)
  assert.deepEqual(rows.map((r) => [r.unit, r.note, r.then?.hanMuc ?? null, r.now?.hanMuc ?? null]),
    [['a', '', 5, null], ['b', 'chưa ghi nhận trước 05/09/2026', null, 9], ['c', '', null, 1]])
  assert.equal(rows[0].head, 'Trưởng A')
  assert.equal(rows[1].head, 'y')
  assert.equal(rows[1].headNow, null)
})

test('seals are matched nearest in time whatever their order, and a seal without a step stays visible', () => {
  const steps = [{ state: 'done', decision: 'duyet', at: '2026-11-01T09:00:00Z' }, { state: 'done', decision: 'duyet', at: '2026-11-01T09:00:20Z' }]
  const seals = [{ seq: 2, at: '2026-11-01T09:00:23Z', decision: 'duyet', ok: true }, { seq: 1, at: '2026-11-01T09:00:03Z', decision: 'duyet', ok: false }]
  assert.deepEqual(sealsByStep(steps, seals).map((s) => s!.seq), [1, 2])
  const lost = { seq: 9, at: '2026-10-01T09:00:00Z', decision: 'tu-choi', ok: false }
  assert.deepEqual(unmatchedSeals(steps, [...seals, lost]), [lost])
  assert.deepEqual(unmatchedSeals(steps, [...seals, { ...lost, ok: true }]), [])
})

test('a unit line shows a dash for every figure the viewer may not read', () => {
  assert.equal(figureLine({ hanMuc: 5, daDuyet: 1, dangCho: 2, soDeNghi: 3 }), 'Hạn mức 5 đ · đã duyệt 1 đ · đang chờ 2 đ · 3 đề nghị')
  assert.equal(figureLine({ hanMuc: null, daDuyet: null, dangCho: null, soDeNghi: null }), 'Hạn mức — · đã duyệt — · đang chờ — · — đề nghị')
  assert.equal(figureLine(null), '—')
})

test('a change prints only the fields that changed', () => {
  assert.equal(changeText({ kind: 'Budget', truoc: { limit: 500_000_000, headThreshold: 10 }, sau: { limit: 600_000_000, headThreshold: 10 } }), 'Hạn mức: 500.000.000 đ → 600.000.000 đ')
  assert.equal(changeText({ kind: 'Budget', truoc: { limit: 5, headThreshold: 10 }, sau: { limit: 5, headThreshold: 20 } }), 'Mức trưởng phòng được duyệt: 10 đ → 20 đ')
  assert.equal(changeText({ kind: 'Budget', truoc: { limit: null, headThreshold: 10 }, sau: { limit: 7, headThreshold: 10 } }), 'Hạn mức: — → 7 đ')
  assert.equal(changeText({ kind: 'Unit', truoc: { label: 'A', head: 'h' }, sau: { label: 'B', head: 'h' } }), 'Tên: A → B')
  assert.equal(changeText({ kind: 'Unit', truoc: { label: 'A', head: 'tp-a' }, sau: { label: 'A', head: 'tp-b', head_label: 'Trưởng B' } }), 'Vai trò duyệt: tp-a → tp-b')
  assert.equal(changeText({ kind: 'Process', truoc: { label: 'X', version: 3 }, sau: { label: 'X', version: 4 } }), 'Phiên bản: 3 → 4')
  assert.equal(changeText({ kind: 'Process', truoc: { label: 'X', version: 3 }, sau: { label: 'Y', version: 4 } }), 'Tên: X → Y; Phiên bản: 3 → 4')
  assert.equal(changeText({ kind: 'Unit', truoc: null, sau: { label: 'B', head: 'h' } }), 'Mới ghi nhận: Tên B; Vai trò duyệt h')
  assert.equal(changeText({ kind: 'Process', truoc: { label: 'X', version: 3 }, sau: null }), 'Đã gỡ')
})

test('the grounds section has four states', () => {
  assert.deepEqual(canCuView({}), { state: 'cu', clauses: [] })
  assert.deepEqual(canCuView({ quyChe: null, quyCheLoi: true }), { state: 'loi', clauses: [] })
  assert.deepEqual(canCuView({ quyChe: [] }), { state: 'trong', clauses: [] })
  assert.equal(canCuView({ quyChe: [{ ref: 'Điều 4', mucTieu: [] }] }).state, 'ok')
})

import { passkeyAt, deviceLines } from '../hop-den.ts'
test('passkeyAt reads seconds or milliseconds, deviceLines counts hashes and shows a read failure', () => {
  assert.equal(passkeyAt({ authTime: 1_700_000_000 }), '2023-11-14T22:13:20.000Z')
  assert.equal(passkeyAt(undefined), null)
  assert.deepEqual(deviceLines({ a: { kind: 'photo', sha256: ['x', 'y'] }, b: { kind: 'scan', value: 'ABC' }, c: { kind: 'signature', loi: 'khong-doc-duoc' } }).map((l) => l.text),
    ['Ảnh: 2 tệp', 'Mã quét: ABC', 'Nét ký tay: không đọc được lúc quyết định'])
  assert.deepEqual(deviceLines(undefined), [])
})

test('a record says what of the impact was on the page; an older one says nothing', () => {
  assert.equal(hienThiText({ hienThi: 'da-hien', impact: {} }), 'Bảng tác động dưới đây đã có trên trang hồ sơ lúc quyết định.')
  assert.equal(hienThiText({ hienThi: 'chua-hien', impact: null, tinhToan: {} }), 'Lúc quyết định, bảng tác động chưa hiện trên màn hình. Số liệu dưới đây do hệ thống tính lúc đó.')
  assert.equal(hienThiText({ hienThi: 'chua-hien', impact: null }), 'Lúc quyết định, bảng tác động chưa hiện trên màn hình.')
  assert.equal(hienThiText({ impact: {} }), '')
})

test('a sealed decision says whether the assistant took part', () => {
  const troLy = { viec: 'duyet-nhanh', cau: 'x' }
  assert.equal(troLyNote({ troLy: { ...troLy, kenh: 'mcp' } }), 'Quyết định qua trợ lý AI bên ngoài.')
  assert.equal(troLyNote({ troLy }), 'Trợ lý chuẩn bị, người quyết định xác nhận.')
  assert.equal(troLyNote({}), '')
  assert.equal(troLyNote(undefined), '')
})
