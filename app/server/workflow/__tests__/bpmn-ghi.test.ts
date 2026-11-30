// SPDX-License-Identifier: Apache-2.0
// The write block's declaration (ghi_<task id>): what it names is checked once here, for the upload check, the canvas and the worker.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseWrite, parseWrites } from '../bpmn.ts'

const OK = { view: 'ngoai_nha_cung_cap', op: 'them', key: { column: 'ma_so_thue', from: 'maSoThue' },
  fields: [{ column: 'ten_nha_cung_cap', from: 'title' }, { column: 'ngan_hang', value: 'Vietcombank' }] }

test('a write declaration: the source, add or change, the key and each column from a field or a fixed value', () => {
  assert.deepEqual(parseWrite(JSON.stringify(OK)), OK)
  assert.deepEqual(parseWrites({ ghi_write1: JSON.stringify(OK), moTa: 'x', lookup_1_cb: 'can_bo:ma_cb=initiator' }), [{ task: 'write1', ...OK }])
})

test('a write declaration that names too much, too little or the key twice is refused in words', () => {
  const bad = (w: unknown) => assert.throws(() => parseWrite(typeof w === 'string' ? w : JSON.stringify(w)), (e: unknown) => (e as { status?: number; message?: string }).status === 400 && /ghi dữ liệu/.test((e as { message: string }).message))
  bad('không phải JSON')
  bad({ ...OK, extra: 1 })
  bad({ ...OK, op: 'xoa' })
  bad({ ...OK, view: 'Có Dấu' })
  bad({ ...OK, key: { column: 'ma_so_thue' } })
  bad({ ...OK, fields: [] })
  bad({ ...OK, fields: [{ column: 'ma_so_thue', from: 'title' }] })
  bad({ ...OK, fields: [{ column: 'ten', from: 'title', value: 'x' }] })
  bad({ ...OK, fields: [{ column: 'ten', value: '${x}' }] })
  bad({ ...OK, fields: Array.from({ length: 21 }, (_, i) => ({ column: `c${i}`, value: 'x' })) })
})
