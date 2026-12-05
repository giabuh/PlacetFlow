// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cauGoi, docSo, taoTieng } from '../tieng.ts'

test('a number is read digit by digit', () => {
  assert.equal(docSo('A-014'), 'A, không một bốn')
  assert.equal(docSo('AB-007'), 'A B, không không bảy')
  assert.equal(docSo('125'), 'một hai năm')
  assert.equal(cauGoi('A-014', 'Quầy 3'), 'Mời số A, không một bốn, đến Quầy 3')
})

test('where there is no sound, voice or vibration, nothing throws', () => {
  const t = taoTieng()
  assert.equal(t.bat(), false)
  t.chuong()
  t.rung()
  assert.equal(t.doc('Mời số A, không một bốn, đến Quầy 3'), false)
})
