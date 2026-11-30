// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutGraph } from '../flow-layout.ts'
import { simplifyGraph } from '../flow-simplify.ts'
import { renderSfc } from '../../../dev/render-sfc.mts'

const GRAPH = { start: 's', nodes: [{ id: 's', kind: 'startEvent', name: '' }, { id: 'g', kind: 'exclusiveGateway', name: 'Cần duyệt?' }, { id: 't', kind: 'boundaryEvent', name: '', duration: 'PT2M' }, { id: 'a', kind: 'userTask', name: 'Trưởng nhóm duyệt', review: true }],
  edges: [{ from: 's', to: 'g' }, { from: 'g', to: 'a' }, { from: 'a', to: 't' }] }

test('the diagram frame scrolls by keyboard, marks the current step and repeats itself as text', async () => {
  const html = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, current: 'a', label: 'Sơ đồ' })
  assert.match(html, /tabindex="0"/)
  assert.match(html, /overflow-auto/)
  assert.match(html, /<polygon/)
  assert.match(html, /◷ tối đa 2 phút/)
  assert.match(html, /sr-only[\s\S]*Trưởng nhóm duyệt: đang ở bước này/)
  assert.doesNotMatch(html, />\s*(s|g|t)\s*</, 'no id is drawn')
})

test('a fitted diagram scales to its frame and never grows past its own size', async () => {
  const { width, height } = layoutGraph(simplifyGraph(GRAPH, { detail: true }).graph, { direction: 'down' })
  const fit = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, fit: true })
  assert.match(fit, /<svg[^>]*width="100%"/)
  assert.match(fit, new RegExp(`viewBox="0 0 ${width} ${height}"`))
  assert.match(fit, new RegExp(`max-width:\\s*${width}px`))
  assert.doesNotMatch(fit, new RegExp(`<svg[^>]*height="${height}"`))
  assert.doesNotMatch(fit, /max-h-screen/, 'the side column already scrolls')
  const plain = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH })
  assert.match(plain, new RegExp(`<svg[^>]*width="${width}"`))
  assert.match(plain, /max-h-screen/)
})
