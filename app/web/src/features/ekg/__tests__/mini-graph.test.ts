// SPDX-License-Identifier: Apache-2.0
// The small graph under "Các số liệu khác" (server-rendered strings).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { impactSlice } from '../../../../dev/fixtures.ts'
import { impactOf } from '../../../../../server/ekg/impact.ts'
import { vnToday } from '../../../../../server/ekg/dates.ts'

test('a full slice (about 17 nodes) writes out only the centre, ring 1 and the lit nodes; every node keeps its circle and aria-label', async () => {
  const slice = impactSlice('task-tp2')
  const contact = (n: number) => ({ via: 'phone' as const, tail: String(n), record: { key: `Record:ns_lien_he:NV-${n}`, label: `Liên hệ cá nhân: NV-${n}` },
    person: { key: `Person:cb:NV-${n}`, label: `Nhân sự số ${n}`, props: { id: `NV-${n}`, username: `nv.${n}`, unit: 'qtvt', position: 'Chuyên viên' }, unitLabel: 'Phòng Quản trị - Vật tư' } })
  slice.contacts = [1, 2, 3, 4, 5, 6].map(contact)
  const request = { key: 'Request:pi:big', label: 'Tờ trình lớn', amount: 36_000_000, unit: 'hcth', year: Number(vnToday().slice(0, 4)), submitter: 'nv.hcth',
    process: 'duyet-to-trinh', category: null, vendorTaxCode: '0109876543', submittedAt: vnToday() }
  const { graph } = impactOf({ request, slice, viewer: { username: 'tp.hcth' }, today: vnToday() })
  assert.ok(graph.nodes.length >= 15)
  const lit = 'Person:cb:NV-3'
  const html = await renderSfc('features/ekg/MiniGraph.vue', { graph, lit: [lit] })
  const texts = [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1])
  const expected = graph.nodes.filter((n) => n.ring < 2 || n.id === lit).map((n) => (n.label.length > 11 ? `${n.label.slice(0, 10)}…` : n.label))
  assert.deepEqual(texts.sort(), expected.sort())
  assert.equal(html.match(/role="button"/g)!.length, graph.nodes.length)
  assert.match(html, /aria-label="Người: Nhân sự số 5\./)
})
