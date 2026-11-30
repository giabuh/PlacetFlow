// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countLine, topLine, evidenceLine, ruleState, matchingWarnings, SHOWN } from '../lessons.ts'

test('countLine: decisions with the reject/supplement split', () => {
  assert.equal(countLine({ count: 11, tuChoi: 7, boSung: 4 }), '11 lần (7 từ chối, 4 bổ sung)')
  assert.equal(countLine({ count: 3, tuChoi: 3, boSung: 0 }), '3 lần (3 từ chối)')
  assert.equal(countLine({ count: 3, tuChoi: 0, boSung: 3 }), '3 lần (3 bổ sung)')
})

test('topLine: label and count, joined; empty list is a dash', () => {
  assert.equal(topLine([{ label: 'A', count: 5 }, { label: 'B', count: 2 }]), 'A (5), B (2)')
  assert.equal(topLine([]), '—')
  assert.equal(topLine([{ code: 'x', count: 1 }]), 'x (1)')
})

test('evidenceLine: matched/hits from the proposal', () => {
  assert.equal(evidenceLine({ hits: 9, matched: 11 }), '9 trong 11 đề nghị như vậy trong 12 tháng đã bị trả về vì lý do này')
})

test('ruleState: applied rule, hidden, or shown', () => {
  assert.equal(ruleState({ rule: { text: 't', version: 4 }, hidden: false }).text, 'Đã thành luật (phiên bản 4)')
  assert.equal(ruleState({ rule: null, hidden: true }).text, 'Đã ẩn')
  assert.equal(ruleState({ rule: null, hidden: false }).text, 'Người gửi thấy')
})

test('matchingWarnings: category match or no categories, at most 3, order kept', () => {
  const items = [{ text: 'a', count: 5, categories: ['tb'] }, { text: 'b', count: 4, categories: [] }, { text: 'c', count: 4, categories: ['vp'] }, { text: 'd', count: 3, categories: ['tb', 'vp'] }, { text: 'e', count: 3, categories: [] }]
  const f = { category: 'hangMuc', amount: 'soTien' }
  assert.deepEqual(matchingWarnings(items, { hangMuc: 'tb' }, f).map((i) => i.text), ['a', 'b', 'd'])
  assert.deepEqual(matchingWarnings(items, {}, f).map((i) => i.text), ['b', 'e'])
  assert.deepEqual(matchingWarnings(items, { hangMuc: 'vp' }, f).map((i) => i.text), ['b', 'c', 'd'])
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
