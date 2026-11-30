// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The page and the graph as strings (server-rendered, never fake DOM nodes).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mts'
import { RUN, RELOAD } from '../../../core/run.ts'
import { ref } from 'vue'

const NODES = [
  { key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing', an: 4 },
  { key: 'Budget:mkt:2026', kind: 'Budget', label: 'Ngân sách Phòng Marketing 2026 và một tên rất dài', an: 0 },
]
const EDGES = [{ src: 'Budget:mkt:2026', dst: 'Unit:mkt', kind: 'ofUnit' }]

test('the page: one permission line, downloads, showcase link, legend, list and drawing both in the markup', async () => {
  const html = await renderSfc('features/ban-sao/BanSao.vue', {}, {}, { [RUN]: async () => {}, [RELOAD]: ref(0) })
  assert.equal(html.split('Bạn thấy những gì quyền của bạn cho phép xem.').length, 2)
  for (const s of ['Tải JSON-LD', 'Tải NGSI-LD', 'Mở màn hình trình chiếu', 'href="#/trinh-dien"', 'Hôm nay', 'Thu gọn', 'Xem dạng danh sách', 'role="status"']) assert.ok(html.includes(s), s)
  for (const g of ['tổ chức', 'quy trình', 'tiền', 'bên ngoài', 'dữ liệu']) assert.ok(html.includes(g), g)
  assert.ok(html.includes('hidden md:block') && html.includes('md:hidden'))
  assert.ok(/<input[^>]*type="date"/.test(html))
  assert.ok(!/class="[^"]*\b(?:bg|text|fill|stroke)-\[/.test(html))
  const legend = html.slice(html.indexOf('aria-label="Lọc theo nhóm"'))
  assert.ok(legend.length < html.length, 'the group filter is on the page')
  assert.equal(legend.match(/aria-pressed="true"/g)?.length, 3)
  assert.equal(legend.match(/aria-pressed="false"/g)?.length, 2)
  assert.ok(html.includes('max(440px, calc(100vh - 29rem))'), 'the drawing fills the page height')
  assert.ok(!html.includes('lg:grid-cols-3'), 'no empty third column before a node is chosen')
  assert.ok(!html.includes('Đóng chi tiết'), 'no close button without a card')
})

test('the graph: accessible nodes, +N, cut labels, group classes, selected and pulsing', async () => {
  const html = await renderSfc('features/ban-sao/GraphView.vue', { nodes: NODES, edges: EDGES, selected: 'Unit:mkt', pulsing: new Set(['Budget:mkt:2026']) })
  assert.ok(html.includes('aria-label="Đơn vị: Phòng Marketing"'))
  assert.ok(html.includes('role="button"') && html.includes('tabindex="0"'))
  assert.ok(html.includes('>+4<') && !html.includes('>+0<'))
  assert.ok(html.includes('<title>Ngân sách Phòng Marketing 2026 và một tên rất dài</title>') && html.includes('Ngân sách Phòng Marketi…'))
  assert.ok(html.includes('fill-blue-tint stroke-charcoal stroke-2') && html.includes('fill-amber-tint stroke-red stroke-2'))
  assert.ok(html.includes('stroke-charcoal') && html.includes('animate-pulse motion-reduce:animate-none') && html.includes('stroke-red'))
  assert.ok(!html.includes('stroke-amber'))
  assert.ok(html.includes('stroke-blue') && html.includes('Vừa khung'))
  assert.ok(html.includes('>Ngân sách<') && html.includes('class="fill-blue"') && html.includes('class="fill-amber"'), 'kind line and group strip')
  assert.match(html, /<path d="M[^"]*"/, 'edges are drawn as paths')
})

test('the graph read-only: no buttons, no controls', async () => {
  const html = await renderSfc('features/ban-sao/GraphView.vue', { nodes: NODES, edges: EDGES, readonly: true })
  assert.ok(!html.includes('role="button"') && !html.includes('tabindex') && !html.includes('Vừa khung'))
  assert.ok(html.includes('Phòng Marketing'))
})

test('the graph: a selected node keeps its neighbours clear and fades the rest', async () => {
  const nodes = [...NODES, { key: 'Vendor:vk', kind: 'Vendor', label: 'Vân Khê', an: 0 }]
  const html = await renderSfc('features/ban-sao/GraphView.vue', { nodes, edges: EDGES, selected: 'Unit:mkt' })
  assert.ok(tagWith(html, 'aria-label="Nhà cung cấp: Vân Khê"').includes('opacity-30'))
  assert.ok(!tagWith(html, 'aria-label="Đơn vị: Phòng Marketing"').includes('opacity-30'))
  assert.ok(!tagWith(html, 'aria-label="Ngân sách: Ngân sách Phòng Marketing 2026 và một tên rất dài"').includes('opacity-30'))
  const none = await renderSfc('features/ban-sao/GraphView.vue', { nodes, edges: EDGES })
  assert.doesNotMatch(none, /opacity-30/, 'nothing in focus, nothing faded')
})
