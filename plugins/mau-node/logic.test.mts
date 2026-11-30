// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soDienThoai) => handle({ inputs: { soDienThoai } })

test('di động có khoảng trắng', () => assert.deepEqual(run('0912 345 678'), { port: 'hopLe', writes: { soChuan: '0912345678' } }))
test('đầu +84', () => assert.equal(run('+84 912345678').writes.soChuan, '0912345678'))
test('máy bàn', () => assert.equal(run('028 3822 1234').writes.soChuan, '02838221234'))
test('không hợp lệ', () => {
  for (const v of ['123', 'abc', '', null, '0112345678']) assert.deepEqual(run(v), { port: 'khongHopLe', writes: { soChuan: '' } })
})
