// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decisionLabel, checkLines, checkOk, anchor, sealBadge, sealsByStep, unitRows, changeText } from '../hop-den.js'

test('decisions are worded', () => {
  assert.deepEqual(['duyet', 'tu-choi', 'bo-sung'].map(decisionLabel), ['Duyệt', 'Từ chối', 'Yêu cầu bổ sung'])
})

test('the check has three lines and an anchor', () => {
  const check = { bamKhop: true, soKhop: true, chuoiKhop: false, dauSo: { seq: 128, hash: '3f9a1c2e5b7d9f00aabbccddeeff0011' } }
  assert.deepEqual(checkLines(check), [
    { text: 'Nội dung khớp mã băm', ok: true }, { text: 'Khớp sổ ghi', ok: true }, { text: 'Chuỗi sổ ghi nguyên vẹn', ok: false }])
  assert.equal(checkOk(check), false)
  assert.equal(checkOk({ ...check, chuoiKhop: true }), true)
  assert.equal(anchor(check), 'dòng 128 · 3f9a1c2e…')
})

test('the seal badge', () => {
  assert.deepEqual(sealBadge({ ok: true }), { text: 'Đã niêm phong', tone: 'good' })
  assert.deepEqual(sealBadge({ ok: false }), { text: 'Niêm phong không khớp', tone: 'bad' })
})

test('a done step takes the first unused seal of the same decision within a minute', () => {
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
})

test('a change in one line', () => {
  assert.equal(changeText({ kind: 'Budget', truoc: 500_000_000, sau: 600_000_000 }), 'Hạn mức: 500.000.000 đ → 600.000.000 đ')
  assert.equal(changeText({ kind: 'Budget', truoc: { limit: 5 }, sau: { limit: 6 } }), 'Hạn mức: 5 đ → 6 đ')
  assert.equal(changeText({ kind: 'Unit', truoc: 'An', sau: 'Bình' }), 'Trưởng: An → Bình')
  assert.equal(changeText({ kind: 'Process', truoc: 3, sau: 4 }), 'Phiên bản 3 → 4')
})
