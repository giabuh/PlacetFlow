// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (email) => handle({ inputs: { email } })
const BAD = { port: 'khongHopLe', writes: { emailChuan: '', tenMien: '' } }

test('cắt khoảng trắng và viết thường', () => assert.deepEqual(run('  Nguyen.Van@Example.COM '), { port: 'hopLe', writes: { emailChuan: 'nguyen.van@example.com', tenMien: 'example.com' } }))
test('thẻ + và nhiều nhãn miền', () => assert.deepEqual(run('a+tag@sub.example.co.uk').writes, { emailChuan: 'a+tag@sub.example.co.uk', tenMien: 'sub.example.co.uk' }))
test('nhãn miền có gạch ngang giữa', () => assert.equal(run('a@my-site.vn').port, 'hopLe'))
test('phần tên dài đúng 64 hợp lệ, 65 không', () => {
  assert.equal(run('a'.repeat(64) + '@b.com').port, 'hopLe')
  assert.deepEqual(run('a'.repeat(65) + '@b.com'), BAD)
})
test('quá 254 ký tự', () => assert.deepEqual(run('a'.repeat(64) + '@' + ['a'.repeat(63), 'a'.repeat(63), 'a'.repeat(63), 'com'].join('.')), BAD))
test('không hợp lệ', () => {
  for (const v of ['', null, 'abc', 'a@b', 'a@@b.com', 'a@b@c.com', '@b.com', '.a@b.com', 'a.@b.com', 'a..b@b.com', 'a@-b.com', 'a@b-.com', 'a@b..com', 'a@b.c', 'a@b.c0m', 'a b@x.com', 'a@b.com.', 'ă@b.com']) assert.deepEqual(run(v), BAD, String(v))
})
