// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGraph, newBlockOps } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { addFieldOps, moveFieldOps, patchFieldOps, removeFieldOps, toFormFields, withReturnForms } from '../model/form-fields.ts'
import type { ApprovalNode, CanvasField, CanvasFieldType, CanvasGraph, GraphOp, ReviseNode, StartNode } from '../model/types.ts'

const fresh = () => newGraph({ managers: [] })
const start = (g: CanvasGraph): StartNode => g.nodes.find((n): n is StartNode => n.kind === 'start')!
const names = (g: CanvasGraph): string[] => start(g).props.fields.map((f) => f.name)
const add = (g: CanvasGraph, type: CanvasFieldType, at?: number): CanvasGraph => applyOps(g, addFieldOps(g, start(g), type, at))

test('addFieldOps gives each new field a readable, unused default name and keeps the graph valid', () => {
  let g = fresh()
  for (const type of ['string', 'string', 'long', 'enum'] as const) g = add(g, type)
  assert.deepEqual(names(g), ['Tiêu đề', 'Mục chữ 1', 'Mục chữ 2', 'Mục số 1', 'Mục chọn 1'])
  assert.deepEqual(start(g).props.fields[4].values!.map((v) => v.name), ['Lựa chọn 1'])
  assert.deepEqual(checkGraphShape(g).findings, [])
})

test('addFieldOps inserts at an index, and allows one file field named attachment only', () => {
  let g = add(fresh(), 'string')
  g = add(g, 'long', 1)
  assert.deepEqual(names(g), ['Tiêu đề', 'Mục số 1', 'Mục chữ 1'])
  g = add(g, 'file')
  assert.equal(start(g).props.fields.at(-1)!.id, 'attachment')
  assert.equal(start(g).props.fields.at(-1)!.name, 'Tệp đính kèm')
  assert.deepEqual(addFieldOps(g, start(g), 'file'), [])
  assert.deepEqual(checkGraphShape(g).findings, [])
})

test('the title cannot be removed, made optional or retyped; other fields can', () => {
  let g = add(fresh(), 'string')
  assert.deepEqual(removeFieldOps(start(g), 0), [])
  const [op] = patchFieldOps(start(g), 0, { required: false, type: 'long', name: 'Chủ đề' })
  assert.deepEqual((op as { value: CanvasField[] }).value[0], { id: 'title', name: 'Chủ đề', type: 'string', required: true })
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
  const [a, b, c] = toFormFields([
    { id: 'a', name: 'A', type: 'string', required: true },
    { id: 'b', name: 'B', type: 'enum', values: [{ id: 'gt1', name: 'X' }] } as CanvasField,
    { id: 'attachment', name: 'Báo giá', type: 'file', required: true, hint: 'Kèm báo giá NCC' },
  ])
  assert.deepEqual(a, { id: 'a', name: 'A', type: 'string', required: true, writable: true, enumValues: [] })
  assert.deepEqual(b.enumValues, [{ id: 'gt1', name: 'X' }])
  assert.equal(b.required, false)
  assert.equal(c.hint, 'Kèm báo giá NCC')
})

test('the four device kinds are offered with Vietnamese names and hints, and added with readable default names', async () => {
  const { KINDS, DEVICE_KINDS } = await import('../model/form-fields.ts')
  assert.deepEqual(DEVICE_KINDS.map((k) => k.label), ['Ảnh chụp', 'Chữ ký tay', 'Vị trí', 'Quét mã'])
  assert.ok(DEVICE_KINDS.every((k) => k.hint))
  assert.deepEqual(KINDS.map((k) => k.value), ['string', 'long', 'date', 'enum', 'file', 'photo', 'signature', 'location', 'scan'])
  const g = (['photo', 'signature', 'location', 'scan'] as const).reduce((acc, t) => add(acc, t), fresh())
  assert.deepEqual(names(g).slice(1), ['Ảnh chụp 1', 'Chữ ký tay 1', 'Vị trí 1', 'Quét mã 1'])
  assert.equal(add(g, 'photo').nodes.find((n): n is StartNode => n.kind === 'start')!.props.fields.at(-1)!.name, 'Ảnh chụp 2')
})

test('a device field holds no meaning, and a meaning is dropped when the field becomes one', async () => {
  const { meaningsOf, retypeField } = await import('../model/form-fields.ts')
  assert.deepEqual(meaningsOf({ type: 'photo' }), [])
  assert.equal(retypeField({ id: 'a', name: 'x', type: 'string', required: false, meaning: 'unit' }, 'scan').meaning, undefined)
})

test('an approval block asks for no passkey by default, and the checkbox is one setProps on props.confirm', () => {
  let g = fresh()
  const made = newBlockOps(g, 'approval', { x: 0, y: 0 })
  g = applyOps(g, made.ops)
  const node = (): ApprovalNode => g.nodes.find((n) => n.id === made.id) as ApprovalNode
  assert.equal(node().props.confirm, null)
  g = applyOps(g, [{ op: 'setProps', id: made.id, path: 'props.confirm', value: 'passkey' }])
  assert.equal(node().props.confirm, 'passkey')
})

test('retypeField drops personal data unless the new kind is text', async () => {
  const { retypeField } = await import('../model/form-fields.ts')
  const f = { id: 'a', name: 'x', type: 'string' as const, required: false, personal: { mode: 'hash' as const } }
  assert.equal('personal' in retypeField(f, 'long'), false)
  assert.equal('personal' in retypeField(f, 'enum', 'v'), false)
  assert.deepEqual(retypeField(f, 'string').personal, { mode: 'hash' })
})

test('a date is an ordinary kind: its own name, no device, and it may be a deadline', async () => {
  const { KINDS, isDeviceKind, meaningsOf, retypeField } = await import('../model/form-fields.ts')
  assert.equal(KINDS.find((k) => k.value === 'date')?.label, 'Ngày')
  assert.equal(isDeviceKind('date'), false)
  assert.deepEqual(meaningsOf({ type: 'date' }), ['deadline'])
  assert.equal(names(add(fresh(), 'date')).at(-1), 'Mục ngày 1')
  assert.deepEqual(retypeField({ id: 'a', name: 'A', type: 'string', required: true, meaning: 'unit', personal: { mode: 'mask' } }, 'date'), { id: 'a', name: 'A', type: 'date', required: true })
})

test('the form of a step that sends back follows the sender form', () => {
  let g = newGraph({ managers: [] })
  const start = () => g.nodes.find((n) => n.kind === 'start') as StartNode
  const revise = () => (g.nodes.find((n) => n.kind === 'revise') as ReviseNode).props.fields
  const go = (ops: GraphOp[]) => { g = applyOps(g, withReturnForms(g, ops)) }
  go(addFieldOps(g, start(), 'string'))
  g = structuredClone(g)
  g.nodes.push({ ...structuredClone(start()), id: 'revise1', kind: 'revise', props: { fields: structuredClone(start().props.fields) } } as unknown as ReviseNode)
  go(addFieldOps(g, start(), 'date'))
  go(patchFieldOps(start(), 1, { name: 'Lý do', meaning: 'wording' }))
  assert.deepEqual(revise().map((f) => f.name), ['Tiêu đề', 'Lý do', 'Mục ngày 1'])
  assert.ok(revise().every((f) => !('meaning' in f)))
  // The administrator took one out: it stays out, and what is new is theirs to add.
  ;(g.nodes.find((n) => n.kind === 'revise') as ReviseNode).props.fields.splice(2, 1)
  go(addFieldOps(g, start(), 'long'))
  assert.deepEqual(revise().map((f) => f.name), ['Tiêu đề', 'Lý do'])
  go(removeFieldOps(start(), 1))
  assert.deepEqual(revise().map((f) => f.name), ['Tiêu đề'])
})
