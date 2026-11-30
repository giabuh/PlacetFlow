// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// A failing assert on a fake DOM node must print short: the tree is cyclic and holds Vue internals (it once ate the machine's RAM).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { h } from 'vue'
import { mountSfc } from '../mount-sfc.mts'
import { CATALOG } from '../../src/features/canvas/__tests__/test-catalog.ts'
import { newBlockOps, newGraph } from '../../src/features/canvas/model/blocks.ts'
import { applyOps } from '../../src/features/canvas/model/ops.ts'

test('a failed assert on a harness node throws a short message, fast', async () => {
  let g = newGraph({ managers: [] })
  const { id, ops } = newBlockOps(g, 'approval', { x: 300, y: 0 })
  g = applyOps(g, ops)
  const page = await mountSfc('features/canvas/components/Inspector.vue', { spec: null, graph: g, node: g.nodes.find((n) => n.id === id), catalog: CATALOG, findings: [] })
  const node = page.find((p) => p.id)
  assert.ok(node.parent, 'the tree has a parent link back up')
  node.props.component = { setupState: { page }, vnode: h('div', { node }) }
  const start = performance.now()
  let err
  try { assert.equal(node, undefined) } catch (e) { err = e }
  assert.ok(err instanceof assert.AssertionError)
  assert.ok(err.message.length < 2000, `message of ${err.message.length}`)
  assert.ok(performance.now() - start < 1000)
})
