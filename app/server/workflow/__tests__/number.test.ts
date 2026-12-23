// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readNumber, readWhole, showNumber } from '../number.ts'

test('a number is read as Vietnamese people write it', () => {
  for (const [text, value] of [
    ['1.200', 1200], ['1.200.000', 1200000], ['-1.200', -1200], ['12.000', 12000], ['1,5', 1.5], ['1.200,5', 1200.5], ['1,200', 1.2],
    ['1.5', 1.5], ['1.25', 1.25], ['1234.5678', 1234.5678], ['0', 0], ['007', 7], ['1200', 1200], ['1200,5', 1200.5],
    [' 1 200 000 ', 1200000], ['1\u00a0200,5', 1200.5], ['1\u202f200', 1200],
  ] as const) assert.equal(readNumber(text), value, text)
})
test('what could mean two things, or is no number, is refused', () => {
  for (const text of ['', ' ', 'abc', '1,200,000', '1,200.5', '1.20.000', '1.2.3', '1200.500', '0.125', '1.200.5', '5,', ',5', '.5', '5.', '1e300', '1.200 đ', '--1', '+5', 'Infinity', '9007199254740993'])
    assert.equal(readNumber(text), null, text)
})
test('a whole number is one, typed by a person or already a number', () => {
  for (const [raw, value] of [['12.000', 12000], [' 12.500.000 ', 12500000], ['12000', 12000], [12000, 12000], ['0', 0], ['-5', -5]] as const) assert.equal(readWhole(raw), value, String(raw))
  // 12.125 is a number with decimals; only as text would it be twelve thousand.
  for (const raw of [12.125, NaN, Infinity, 2 ** 60, '1,5', '1.5', '', ' ', 'abc', '0x10', '1e3', true, null, undefined, ['12']]) assert.equal(readWhole(raw), null, String(raw))
})
test('a shown number is read back as the same number', () => {
  for (const [value, text] of [[1200, '1.200'], [1.2, '1,2'], [1234567.89, '1.234.567,89'], [0.125, '0,125'], [-1200.5, '-1.200,5'], [0.0000001, '0,0000001'], [0, '0'], [9007199254740991, '9.007.199.254.740.991']] as const) {
    assert.equal(showNumber(value), text)
    assert.equal(readNumber(text), value)
  }
})
