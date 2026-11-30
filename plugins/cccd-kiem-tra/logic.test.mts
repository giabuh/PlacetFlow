// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soCccd) => handle({ inputs: { soCccd } })
const BAD = { port: 'khongHopLe', writes: { soChuan: '', gioiTinh: '', namSinh: 0 } }

test('Nam sinh 2003', () => assert.deepEqual(run('079203012345'), { port: 'hopLe', writes: { soChuan: '079203012345', gioiTinh: 'Nam', namSinh: 2003 } }))
test('Nữ sinh 1985', () => assert.deepEqual(run('001185012345').writes, { soChuan: '001185012345', gioiTinh: 'Nữ', namSinh: 1985 }))
test('Nam sinh 1985 (mã 0)', () => assert.equal(run('001085012345').writes.namSinh, 1985))
test('bỏ khoảng trắng và dấu chấm', () => assert.equal(run('079 2.03 012345').writes.soChuan, '079203012345'))
test('các mã thế kỷ khác', () => {
  assert.deepEqual([run('030410123456').writes.gioiTinh, run('030410123456').writes.namSinh], ['Nam', 2110])
  assert.deepEqual([run('030510123456').writes.gioiTinh, run('030510123456').writes.namSinh], ['Nữ', 2110])
  assert.equal(run('030610123456').writes.namSinh, 2210)
  assert.equal(run('030710123456').writes.namSinh, 2210)
  assert.deepEqual([run('012850123456').writes.gioiTinh, run('012850123456').writes.namSinh], ['Nam', 1850])
  assert.deepEqual([run('096999012345').writes.gioiTinh, run('096999012345').writes.namSinh], ['Nữ', 1899])
})
test('mã tỉnh ngoài 001..096', () => { assert.deepEqual(run('000203012345'), BAD); assert.deepEqual(run('097203012345'), BAD) })
test('sai độ dài hoặc ký tự', () => {
  for (const v of ['07920301234', '0792030123456', '07920301234a', '', null, undefined]) assert.deepEqual(run(v), BAD)
})
