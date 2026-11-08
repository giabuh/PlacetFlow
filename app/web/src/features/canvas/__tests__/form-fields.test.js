// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGraph } from '../model/blocks.js'
import { applyOps } from '../model/ops.js'
import { checkGraphShape } from '../../../../../server/canvas/check.js'
import { addFieldOps, moveFieldOps, patchFieldOps, removeFieldOps, toFormFields } from '../model/form-fields.js'

const fresh = () => newGraph({ managers: [] })
const start = (g) => g.nodes.find((n) => n.kind === 'start')
const names = (g) => start(g).props.fields.map((f) => f.name)
const add = (g, type, at) => applyOps(g, addFieldOps(g, start(g), type, at))

test('addFieldOps gives each new field a readable, unused default name and keeps the graph valid', () => {
  let g = fresh()
  for (const type of ['string', 'string', 'long', 'enum']) g = add(g, type)
  assert.deepEqual(names(g), ['Tiêu đề', 'Mục chữ 1', 'Mục chữ 2', 'Mục số 1', 'Mục chọn 1'])
  assert.deepEqual(start(g).props.fields[4].values.map((v) => v.name), ['Lựa chọn 1'])
  assert.deepEqual(checkGraphShape(g).findings, [])
})

test('addFieldOps inserts at an index, and allows one file field named attachment only', () => {
  let g = add(fresh(), 'string')
  g = add(g, 'long', 1)
  assert.deepEqual(names(g), ['Tiêu đề', 'Mục số 1', 'Mục chữ 1'])
  g = add(g, 'file')
  assert.equal(start(g).props.fields.at(-1).id, 'attachment')
  assert.equal(start(g).props.fields.at(-1).name, 'Tệp đính kèm')
  assert.deepEqual(addFieldOps(g, start(g), 'file'), [])
  assert.deepEqual(checkGraphShape(g).findings, [])
})

test('the title cannot be removed, made optional or retyped; other fields can', () => {
  let g = add(fresh(), 'string')
  assert.deepEqual(removeFieldOps(start(g), 0), [])
  const [op] = patchFieldOps(start(g), 0, { required: false, type: 'long', name: 'Chủ đề' })
  assert.deepEqual(op.value[0], { id: 'title', name: 'Chủ đề', type: 'string', required: true })
  g = applyOps(g, removeFieldOps(start(g), 1))
  assert.deepEqual(names(g), ['Tiêu đề'])
})

test('moveFieldOps reorders in one op and ignores a move that goes nowhere', () => {
  let g = add(add(fresh(), 'string'), 'long')
  g = applyOps(g, moveFieldOps(start(g), 2, 1))
  assert.deepEqual(names(g), ['Tiêu đề', 'Mục số 1', 'Mục chữ 1'])
  assert.deepEqual(moveFieldOps(start(g), 1, 1), [])
  assert.deepEqual(moveFieldOps(start(g), 0, 9), [])
})

test('toFormFields adapts fields for the real sender form', () => {
  const [a, b] = toFormFields([{ id: 'a', name: 'A', type: 'string', required: true }, { id: 'b', name: 'B', type: 'enum', values: [{ id: 'gt1', name: 'X' }] }])
  assert.deepEqual(a, { id: 'a', name: 'A', type: 'string', required: true, writable: true, enumValues: [] })
  assert.deepEqual(b.enumValues, [{ id: 'gt1', name: 'X' }])
  assert.equal(b.required, false)
})
