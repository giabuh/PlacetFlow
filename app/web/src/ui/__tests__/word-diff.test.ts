// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wordDiff } from '../word-diff.ts'

const marked = (list: { text: string; changed: boolean }[]) => list.map((p) => (p.changed ? `[${p.text.trim()}]` : p.text.trim())).join(' ')

test('only the words that differ are marked, in several places too', () => {
  const [before, after] = wordDiff('Nếu số tiền dưới 5.000.000 đ thì Trưởng phòng duyệt, còn lại chuyển tiếp.', 'Nếu số tiền dưới 8.000.000 đ thì Trưởng phòng duyệt, còn lại Ban Giám đốc duyệt.')
  assert.equal(marked(before), 'Nếu số tiền dưới [5.000.000] đ thì Trưởng phòng duyệt, còn lại [chuyển tiếp.]')
  assert.equal(marked(after), 'Nếu số tiền dưới [8.000.000] đ thì Trưởng phòng duyệt, còn lại [Ban Giám đốc duyệt.]')
  assert.equal(before.map((p) => p.text).join(''), 'Nếu số tiền dưới 5.000.000 đ thì Trưởng phòng duyệt, còn lại chuyển tiếp.')
})

test('the same text has nothing marked, an empty one has nothing at all', () => {
  assert.deepEqual(wordDiff('a b', 'a b'), [[{ text: 'a b', changed: false }], [{ text: 'a b', changed: false }]])
  assert.deepEqual(wordDiff('', 'a'), [[], [{ text: 'a', changed: true }]])
})
