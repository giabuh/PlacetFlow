// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countLine, evidenceLine, ruleState, matchingWarnings, SHOWN } from '../lessons.ts'

test('countLine: how often, how it ended and where most, in one sentence', () => {
  const kho = { code: 'kho', label: 'Phòng Kho', count: 8 }, hc = { code: 'hc', label: 'Phòng Hành chính', count: 3 }
  assert.equal(countLine({ count: 11, requests: 11, tuChoi: 7, boSung: 4, units: [kho, hc] }), '11 lần trong 12 tháng (7 lần từ chối, 4 lần yêu cầu bổ sung), nhiều nhất ở Phòng Kho.')
  assert.equal(countLine({ count: 3, requests: 3, tuChoi: 3, boSung: 0, units: [hc] }), '3 lần trong 12 tháng, đều là từ chối, đều ở Phòng Hành chính.')
  assert.equal(countLine({ count: 5, requests: 5, tuChoi: 0, boSung: 5, units: [hc] }), '5 lần trong 12 tháng, đều là yêu cầu bổ sung, nhiều nhất ở Phòng Hành chính.', 'two came from no unit')
  assert.equal(countLine({ count: 3, requests: 3, tuChoi: 0, boSung: 3, units: [] }), '3 lần trong 12 tháng, đều là yêu cầu bổ sung.')
})

test('evidenceLine: matched/hits from the proposal', () => {
  assert.equal(evidenceLine({ hits: 9, matched: 11 }), '9 trong 11 đề nghị như vậy trong 12 tháng đã bị trả về vì lý do này')
})

test('ruleState: applied rule, hidden, or nothing to say', () => {
  assert.equal(ruleState({ rule: { text: 't', version: 4 }, hidden: false })!.text, 'Đã có quy tắc từ bản 4')
  assert.equal(ruleState({ rule: null, hidden: true })!.text, 'Không nhắc người gửi')
  assert.equal(ruleState({ rule: null, hidden: false }), null)
})

test('matchingWarnings: what is said of the chosen category alone stands before the general reasons, however often those come', () => {
  const items = [{ text: 'a', count: 48, categories: ['tb', 'vp'] }, { text: 'b', count: 21, categories: ['tb', 'vp'] }, { text: 'c', count: 19, categories: [] }, { text: 'd', count: 9, categories: ['tb'] }]
  assert.deepEqual(matchingWarnings(items, { hangMuc: 'tb' }, { category: 'hangMuc', amount: 'soTien' }).map((i) => i.text), ['d', 'a', 'b'])
})

test('matchingWarnings: category match or no categories, at most 3, otherwise in the order given', () => {
  const items = [{ text: 'a', count: 5, categories: ['tb'] }, { text: 'b', count: 4, categories: [] }, { text: 'c', count: 4, categories: ['vp'] }, { text: 'd', count: 3, categories: ['tb', 'vp'] }, { text: 'e', count: 3, categories: [] }]
  const f = { category: 'hangMuc', amount: 'soTien' }
  assert.deepEqual(matchingWarnings(items, { hangMuc: 'tb' }, f).map((i) => i.text), ['a', 'b', 'd'])
  assert.deepEqual(matchingWarnings(items, {}, f).map((i) => i.text), ['b', 'e'])
  assert.deepEqual(matchingWarnings(items, { hangMuc: 'vp' }, f).map((i) => i.text), ['c', 'b', 'd'])
  assert.equal(SHOWN, 3)
})

test('matchingWarnings: no category field means only lessons without categories; bad input is empty', () => {
  const items = [{ text: 'a', count: 5, categories: ['tb'] }, { text: 'b', count: 4, categories: [] }]
  assert.deepEqual(matchingWarnings(items, { x: 'tb' }, null).map((i) => i.text), ['b'])
  assert.deepEqual(matchingWarnings(undefined, {}, null), [])
})

test('canhBao mock honours the process: category field only on the tờ trình definition', async () => {
  const { canhBao } = await import('../../../../dev/fixtures.ts')
  assert.deepEqual(canhBao('duyet-to-trinh:1:7').fields, { category: 'hangMuc', amount: 'soTien' })
  assert.equal(canhBao('xac-nhan-sinh-vien:1:2').fields, null)
  assert.ok(canhBao('xac-nhan-sinh-vien:1:2').items.every((i) => !i.categories.length))
})
