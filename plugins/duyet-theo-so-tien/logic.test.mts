// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soTien: unknown, nguong1: unknown = 5000000, nguong2: unknown = 20000000) => handle({ config: { nguong1, nguong2 }, inputs: { soTien } })

test('đúng ngưỡng 1 vẫn là trưởng phòng', () => assert.deepEqual(run(5000000), { port: 'capTruongPhong', writes: { capDuyet: 'Trưởng phòng' } }))
test('số 0 là trưởng phòng', () => assert.equal(run(0).port, 'capTruongPhong'))
test('vượt ngưỡng 1 một đồng là giám đốc', () => assert.deepEqual(run(5000001), { port: 'capGiamDoc', writes: { capDuyet: 'Giám đốc' } }))
test('đúng ngưỡng 2 vẫn là giám đốc', () => assert.equal(run(20000000).port, 'capGiamDoc'))
test('trên ngưỡng 2 là hội đồng', () => assert.deepEqual(run(20000001), { port: 'capHoiDong', writes: { capDuyet: 'Hội đồng' } }))
test('cấu hình dạng chữ vẫn nhận', () => assert.equal(run(6, '5', '10').port, 'capGiamDoc'))
test('không hợp lệ', () => {
  const bad = { port: 'khongHopLe', writes: { capDuyet: '' } }
  assert.deepEqual(run(-1), bad)
  assert.deepEqual(run(null), bad)
  assert.deepEqual(run(1.5), bad)
  assert.deepEqual(run(10, 0, 5), bad)
  assert.deepEqual(run(10, 5, 5), bad)
  assert.deepEqual(run(10, 9, 5), bad)
  assert.deepEqual(run(10, undefined, 5), bad)
  assert.deepEqual(handle({ inputs: { soTien: 1 } }), bad)
})
