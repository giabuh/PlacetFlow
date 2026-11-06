// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summary, mucBadge, validInput, needsHolder } from '../vang-mat.js'

const base = { soNgay: 5, nguoi: [{ username: 'giamdoc', name: 'Đỗ Minh Quân' }] }

test('summary: stalled and waiting, stalled only, waiting only, nothing', () => {
  assert.equal(summary({ ...base, tong: { tac: 2, duKien: 6 } }), 'Nếu Đỗ Minh Quân vắng 5 ngày: 2 hồ sơ đang chờ sẽ tắc, khoảng 6 hồ sơ mới phải chờ thêm.')
  assert.equal(summary({ ...base, tong: { tac: 1, duKien: 0 } }), 'Nếu Đỗ Minh Quân vắng 5 ngày: 1 hồ sơ đang chờ sẽ tắc.')
  assert.equal(summary({ ...base, tong: { tac: 0, duKien: 3 } }), 'Nếu Đỗ Minh Quân vắng 5 ngày: không hồ sơ nào đang chờ bị tắc, khoảng 3 hồ sơ mới phải chờ thêm.')
  assert.equal(summary({ ...base, tong: { tac: 0, duKien: 0 } }), 'Nếu Đỗ Minh Quân vắng 5 ngày: không hồ sơ nào bị tắc: việc chuyển sang người khác.')
})

test('summary names several people, falling back to the username', () => {
  const r = { soNgay: 2, nguoi: [{ username: 'a', name: 'An' }, { username: 'b', name: '' }], tong: { tac: 0, duKien: 0 } }
  assert.match(summary(r), /^Nếu An, b vắng 2 ngày: /)
})

test('mucBadge: one tone and text per level, neutral for an unknown one', () => {
  assert.deepEqual(mucBadge('khong-ai'), { tone: 'bad', text: 'Không ai giữ' })
  assert.deepEqual(mucBadge('mot-nguoi'), { tone: 'wait', text: 'Một người' })
  assert.deepEqual(mucBadge('du'), { tone: 'good', text: 'Đủ người' })
  assert.equal(mucBadge('x').tone, 'neutral')
  assert.deepEqual(['khong-ai', 'mot-nguoi', 'du'].map(needsHolder), [true, true, false])
})

test('validInput: 1-5 people and 1-30 whole days', () => {
  const ok = { nguoi: ['a'], soNgay: 5 }
  assert.equal(validInput(ok), null)
  assert.equal(validInput({ nguoi: ['a', 'b', 'c', 'd', 'e'], soNgay: '30' }), null)
  assert.ok(validInput({ ...ok, nguoi: [] }))
  assert.ok(validInput({ ...ok, nguoi: ['a', 'b', 'c', 'd', 'e', 'f'] }))
  for (const soNgay of [0, 31, 2.5, '', null, undefined, 'x']) assert.ok(validInput({ ...ok, soNgay }), String(soNgay))
})
