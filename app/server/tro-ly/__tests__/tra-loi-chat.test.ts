// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { noiDung, choDang } from '../tra-loi-chat.ts'
import { COMMANDS } from '../lenh.ts'

test('the post: the answer, then its sources; nothing in it can notify a whole channel', () => {
  const out = { answer: { text: 'Đã chi 5 đ.\nGửi @channel', by: 'ai' },
    citations: [{ kindLabel: 'Đơn vị', label: 'Phòng *Marketing*' }, { kindLabel: 'Nhà cung cấp', label: 'Vân Khê @all' }] }
  const text = noiDung(out)
  assert.ok(text.startsWith('Đã chi 5 đ.\nGửi @​channel'))
  assert.ok(!/@(channel|all|here)\b/.test(text))
  assert.match(text, /Căn cứ: Đơn vị: Phòng \\\*Marketing\\\* · Nhà cung cấp: Vân Khê @​all/)
  assert.equal(noiDung({ answer: { text: 'x' }, citations: [] }), 'x')
})

test('where an answer goes', () => {
  assert.equal(choDang('rieng', true), 'rieng')
  assert.equal(choDang('rieng', false), 'rieng')
  assert.equal(choDang('kenh', false), 'thread')
  assert.equal(choDang('kenh', true), 'nhan-rieng', 'private data never in a shared channel')
  assert.equal(choDang('kenh', undefined), 'nhan-rieng', 'unknown counts as private')
})

test('every command has an autocomplete hint string', () => {
  for (const c of Object.values(COMMANDS)) assert.equal(typeof c.goiY, 'string')
})
