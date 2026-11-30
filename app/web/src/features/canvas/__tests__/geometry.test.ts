// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { bodySize, portOffset, portLabelReserve, layoutBox, LABEL_H } from '../model/geometry.ts'
import type { CanvasNode } from '../model/types.ts'

const approval = (n: number): CanvasNode => ({ kind: 'approval', props: { decisions: ['duyet', 'tu-choi', 'bo-sung'].slice(0, n) }, timer: null } as CanvasNode)
const branch = (n: number): CanvasNode => ({ kind: 'branch', props: { rows: Array.from({ length: n - 1 }, (_, i) => ({ id: `r${i}` })), otherwise: true }, timer: null } as CanvasNode)

test('bodySize', () => {
  assert.deepEqual(bodySize({ kind: 'start', props: {}, timer: null } as CanvasNode), { w: 88, h: 88 })
  assert.deepEqual(bodySize({ kind: 'end', props: {}, timer: null } as CanvasNode), { w: 64, h: 64 })
  assert.deepEqual(bodySize({ kind: 'staff', props: {}, timer: null } as CanvasNode), { w: 96, h: 96 })
  assert.deepEqual(bodySize(approval(3)), { w: 96, h: 104 })
  assert.deepEqual(bodySize(branch(5)), { w: 96, h: 164 })
})

test('portOffset', () => {
  const a = approval(3)
  assert.deepEqual(portOffset(a, 'in'), { x: 0, y: 52 })
  assert.deepEqual(['duyet', 'tu-choi', 'bo-sung'].map((p) => portOffset(a, p)), [{ x: 96, y: 22 }, { x: 96, y: 52 }, { x: 96, y: 82 }])
})

test('portLabelReserve and layoutBox', () => {
  const a = approval(2)
  assert.equal(portLabelReserve(a, {}), 0)
  assert.equal(portLabelReserve(a, { a: '', b: '' }), 0)
  assert.equal(portLabelReserve(a, { a: 'Duyệt', b: 'Từ chối' }), Math.round(20 + 7.4 * 7))
  assert.deepEqual(layoutBox(a, {}), { w: 96, h: 96 + LABEL_H })
  assert.deepEqual(layoutBox(a, { a: 'Duyệt', b: 'Từ chối' }, 10), { w: 96 + 72 + 10, h: 96 + LABEL_H })
})
