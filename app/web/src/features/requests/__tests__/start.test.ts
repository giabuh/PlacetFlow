// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseRoute } from '../../../core/router.ts'
import { draftOf, fitValue, startFrom } from '../start.ts'
import type { FormFieldView } from '../Fields.vue'

const field = (id: string, type: string, over: Partial<FormFieldView> = {}): FormFieldView => ({ id, name: id, type, required: false, readable: true, writable: true, ...over })
const kind = field('loai', 'enum', { enumValues: [{ id: 'k1', name: 'Hàng khô' }, { id: 'k2', name: 'Hàng lạnh' }] })

test('a value only enters a form it fits: a choice by its id, a number as digits, never a file', () => {
  assert.equal(fitValue(kind, 'Hàng lạnh'), 'k2')
  assert.equal(fitValue(kind, 'k1'), 'k1')
  assert.equal(fitValue(kind, 'Hàng khác'), undefined)
  assert.equal(fitValue(field('so', 'long'), 1200), '1200')
  assert.equal(fitValue(field('so', 'long'), 'mười hai'), undefined)
  assert.equal(fitValue(field('chu', 'string'), 1200, 'long'), '1200')
  for (const source of ['photo', 'signature', 'file']) assert.equal(fitValue(field('chu', 'string'), 2, source), undefined, source)
  assert.equal(fitValue(field('anh', 'string', { device: 'photo' }), 'x'), undefined)
  assert.equal(fitValue(field('attachment', 'string'), 'bien-ban.pdf'), undefined)
  assert.equal(fitValue(field('noi', 'string', { device: 'location' }), '{"lat":10,"lng":106}', 'location'), '{"lat":10,"lng":106}')
  assert.equal(fitValue(field('chu', 'string'), '{"lat":10,"lng":106}', 'location'), undefined)
  for (const none of [null, undefined, '', '  ', true]) assert.equal(fitValue(field('chu', 'string'), none), undefined)
})

test('a start from a record takes only what the viewer sees and the form can fill; the same record finds the form as it was left', () => {
  const p = { id: 'xuat:1', key: 'xuat', fields: [kind, field('ten', 'string'), field('khoa', 'string', { writable: false })] }
  const back = parseRoute('#/ung-dung/nhap/ho-so/1')
  startFrom(p, { id: '1', title: 'Lô 1', values: { nhom: 'Hàng khô', nguon: 'Kho A' } }, { loai: 'nhom', ten: 'an', khoa: 'nguon', la: 'nguon' }, {}, back)
  const first = draftOf('xuat')!
  assert.deepEqual({ ...first.values }, { loai: 'k1' })
  assert.deepEqual([...first.from!.filled], ['loai'])
  first.values.ten = 'Đang gõ'
  startFrom(p, { id: '1', title: 'Lô 1', values: { nhom: 'Hàng lạnh' } }, { loai: 'nhom' }, {}, back)
  assert.deepEqual({ ...draftOf('xuat')!.values }, { loai: 'k1', ten: 'Đang gõ' })
  startFrom(p, { id: '2', title: 'Lô 2', values: { nhom: 'Hàng lạnh' } }, { loai: 'nhom' }, {}, back)
  assert.deepEqual({ ...draftOf('xuat')!.values }, { loai: 'k2' })
  assert.notEqual(draftOf('xuat')!.requestId, first.requestId)
})
