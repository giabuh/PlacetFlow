// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'
import { mountSfc, type MountSfcOptions } from '../../../dev/mount-sfc.mts'

const n = (id: string, kind: string, name = '', extra: Record<string, unknown> = {}) => ({ id, kind, name, review: false, supplement: false, issue: false, ...extra })
const GRAPH = {
  start: 'start',
  nodes: [n('start', 'startEvent'), n('a1', 'serviceTask', 'Kiểm tra đơn vị'), n('a2', 'serviceTask', 'Kiểm tra điều kiện'), n('t', 'boundaryEvent', '', { attachedTo: 'a2', duration: 'PT2M' }),
    n('rev', 'userTask', 'Trưởng đơn vị duyệt', { review: true }), n('gw', 'exclusiveGateway', 'Cần cấp 2?'), n('sup', 'userTask', 'Bổ sung', { supplement: true }),
    n('ok', 'endEvent', 'Đã duyệt'), n('no', 'endEvent', 'Từ chối')],
  edges: [{ from: 'start', to: 'a1' }, { from: 'a1', to: 'a2' }, { from: 'a2', to: 't' }, { from: 't', to: 'rev' }, { from: 'a2', to: 'rev' }, { from: 'rev', to: 'gw', label: 'Duyệt' },
    { from: 'rev', to: 'no', label: 'Từ chối' }, { from: 'gw', to: 'ok', label: 'Không' }, { from: 'gw', to: 'sup', label: 'Có' }, { from: 'sup', to: 'rev' }],
}
const mount = (props: MountSfcOptions) => mountSfc('ui/FlowDiagram.vue', { spec: null, graph: GRAPH, ...props })

test('with toggle, the detail button starts off and a click shows the auto steps as separate boxes', async () => {
  const page = await mount({ toggle: true })
  const button = page.find((p) => 'aria-pressed' in p)!
  const id = button.props.id as string
  assert.equal(button.props['aria-pressed'], false)
  assert.ok(page.text.includes('Chi tiết các bước tự động'))
  assert.ok(!page.text.includes('Kiểm tra đơn vị Kiểm tra') && page.text.includes('Hệ thống kiểm tra'))
  await page.click(id)
  assert.equal(page.need(id).props['aria-pressed'], true)
  assert.ok(page.text.includes('Kiểm tra đơn vị') && page.text.includes('Kiểm tra điều kiện'))
})

test('without toggle there is no button and the supplement step is drawn', async () => {
  const html = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH })
  assert.doesNotMatch(html, /<button/)
  assert.match(html, /Bổ sung/)
  assert.match(html, /Kiểm tra đơn vị/)
})

test('compact view groups: member names, timer line, labels, gateway question, end tints', async () => {
  const html = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, toggle: true })
  assert.match(html, /<text[^>]*>Duyệt<\/text>/)
  assert.doesNotMatch(html, /<text[^>]*>Từ chối<\/text>/) // the end box already says it
  assert.match(html, /Cần cấp 2\?/)
  assert.match(html, /◷ tối đa 2 phút/)
  assert.match(html, /Kiểm tra đơn v[^<]*…/)
  assert.match(html, /fill-red-tint/)
  assert.match(html, /fill-green-tint/)
  assert.match(html, /text-anchor="end"/)
  assert.doesNotMatch(html, />Bổ sung</)
  assert.match(html, /Duyệt: tiếp theo/)
})

test('current set to a group member marks the group; an unknown current renders without error', async () => {
  const marked = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, toggle: true, current: 'a2' })
  assert.equal(marked.match(/<circle/g)?.length, 1)
  assert.match(marked, /: đang ở bước này/)
  const none = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, toggle: true, current: 'zzz' })
  assert.doesNotMatch(none, /<circle/)
})

test('an end drawn as copies is marked when it is current', async () => {
  const html = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, current: 'no' })
  assert.ok(html.match(/<circle/g)!.length >= 1)
})

test('no line of a box name runs past the width a box has room for', async () => {
  const html = await renderSfc('ui/FlowDiagram.vue', { graph: { ...GRAPH, nodes: GRAPH.nodes.map((x) => (x.id === 'rev' ? { ...x, name: 'Trưởng phòng Công tác sinh viên duyệt' } : x)) }, toggle: false })
  const lines = [...html.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1])
  assert.ok(lines.length > 0 && lines.every((l) => l.length <= 15), lines.filter((l) => l.length > 15).join('|'))
})

test('a gateway question is drawn left of the diamond going down, above it going right', async () => {
  const down = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, direction: 'down' })
  assert.match(down, /<text[^>]*text-anchor="end"[^>]*>(<tspan[^>]*>)?Cần cấp 2\?/)
  const right = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, direction: 'right' })
  assert.match(right, /<text[^>]*text-anchor="middle"[^>]*>(<tspan[^>]*>)?Cần cấp 2\?/)
})

test('an end named Từ chối is red even when its edge has no label; another end reached the same way stays green', async () => {
  const g = (name: string) => ({ start: 's', nodes: [n('s', 'startEvent'), n('r', 'userTask', 'Duyệt', { review: true }), n('e', 'endEvent', name)], edges: [{ from: 's', to: 'r' }, { from: 'r', to: 'e' }] })
  const red = await renderSfc('ui/FlowDiagram.vue', { graph: g('Từ chối') })
  assert.match(red, /fill-red-tint/)
  const green = await renderSfc('ui/FlowDiagram.vue', { graph: g('Xong') })
  assert.doesNotMatch(green, /fill-red-tint/)
  assert.match(green, /fill-green-tint/)
})

test('the legacy theme branch keeps the canvas look: source carries the old class literals', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile(new URL('../FlowDiagram.vue', import.meta.url), 'utf8')
  for (const lit of ["inject('legacyTheme', false)", "'fill-canvas stroke-smoke'", "'stroke-fog'", "'fill-fog'", "legacy ? 'border border-ash bg-paper-soft'"]) assert.ok(src.includes(lit), lit)
})
