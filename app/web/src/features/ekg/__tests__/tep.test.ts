// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { age, changeText, inFile, meaningOf } from '../tep.ts'
import { formOf } from '../ban-do.ts'
import { REGISTRY } from './ban-do-fixtures.test.ts'

test('data is stale from 30 days; a version counts only what changed', () => {
  const now = Date.parse('2026-11-10T00:00:00Z')
  assert.deepEqual(age('2026-10-11T00:00:00Z', now), { days: 30, stale: true })
  assert.deepEqual(age('2026-11-09T12:00:00Z', now), { days: 0, stale: false })
  assert.equal(changeText({ them: 1200, bot: 0, sua: 2 }), 'Thêm 1.200, sửa 2 dòng')
  assert.equal(changeText({ them: 0, bot: 0, sua: 0 }), 'Không đổi dòng nào')
})

test('a message names the row of the file the person has open, not the line that was sent', () => {
  assert.equal(inFile('Dòng 3: “A1” ở cột “Mã” đã có ở dòng 2', [4, 5, 9]), 'Dòng 9: “A1” ở cột “Mã” đã có ở dòng 5')
  assert.equal(inFile('Tệp có 6000 dòng, tối đa 5000', [1]), 'Tệp có 6000 dòng, tối đa 5000')
})

test('what a file is about, in sentences', () => {
  const said = meaningOf(formOf('ngoai_a', { ...REGISTRY.sources[0], khai_niem: { mst: 'Vendor.taxCode', stk: 'Vendor.bankAccount' } }), [{ name: 'mst', label: 'MST' }, { name: 'stk', label: 'Số tài khoản' }, { name: 'gc', label: 'Ghi chú' }], REGISTRY.concepts)
  assert.deepEqual(said, { line: 'Mỗi dòng là một nhà cung cấp.', by: 'Nhận ra từng dòng bằng cột “MST”.', used: ['“MST” là mã số thuế', 'Số tài khoản'], unused: ['Ghi chú'] })
})
