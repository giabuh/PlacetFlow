// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse, helpText, COMMANDS } from '../lenh.js'

test('a free question loses the @dxos mention and extra spaces', () => {
  assert.deepEqual(parse('  @dxos   ngân sách   còn bao nhiêu? '), { lenh: null, text: 'ngân sách còn bao nhiêu?' })
  assert.deepEqual(parse('@dxos: chào'), { lenh: null, text: 'chào' })
  assert.deepEqual(parse('@placetflow ngân sách còn bao nhiêu?'), { lenh: null, text: 'ngân sách còn bao nhiêu?' })
  assert.deepEqual(parse('gửi @placetflowx'), { lenh: null, text: 'gửi @placetflowx' })
  assert.deepEqual(parse('hỏi @dxos, việc của tôi'), { lenh: null, text: 'hỏi việc của tôi' })
  // An address that only starts like the bot's name stays.
  assert.deepEqual(parse('gửi @dxosx'), { lenh: null, text: 'gửi @dxosx' })
})

test('a command and its argument', () => {
  assert.deepEqual(parse('/hoi Đề nghị của tôi đến đâu?'), { lenh: 'hoi', text: 'Đề nghị của tôi đến đâu?' })
  assert.deepEqual(parse('@dxos /HOI  x y'), { lenh: 'hoi', text: 'x y' })
  assert.deepEqual(parse('/tro-giup'), { lenh: 'tro-giup', text: '' })
})

test('an unknown command is the help, naming what was typed', () => {
  assert.deepEqual(parse('/ngan-sach kho'), { lenh: 'tro-giup', text: '', unknown: 'ngan-sach' })
  assert.deepEqual(parse('/'), { lenh: 'tro-giup', text: '', unknown: '' })
})

test('the help lists every command with its example, and names an unknown one', () => {
  const text = helpText()
  for (const [name, c] of Object.entries(COMMANDS)) {
    assert.ok(text.includes(`/${name}`), name)
    assert.ok(text.includes(c.vd), c.vd)
  }
  assert.match(helpText('ngan-sach'), /^Không có lệnh \/ngan-sach\./)
  assert.ok(!helpText('<b>').includes('<b>'), 'what was typed is not echoed raw')
})
