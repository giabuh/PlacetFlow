// SPDX-License-Identifier: Apache-2.0
// The panel as a reviewer sees it (server-rendered strings, never fake DOM nodes): the level, the labelled summary, the budget,
// the factors by dimension with the masked contact, the small graph whose nodes name their source; loading and errors.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { impact, impactSlice } from '../../../../dev/fixtures.ts'
import { impactOf } from '../../../../../server/ekg/impact.ts'
import { vnToday } from '../../../../../server/ekg/dates.ts'

test('a Cao impact: level, fixed-sentence label, budget, factors and a sourced graph, no contact value', async () => {
  const html = await renderSfc('features/ekg/ImpactPanel.vue', { impact: impact('task-tp2'), error: '', loading: false })
  assert.match(html, /Tác động nếu duyệt/)
  assert.match(html, />Cao</)
  assert.match(html, /Câu mẫu từ yếu tố cao nhất/)
  assert.match(html, /Ngân sách nếu duyệt/)
  assert.match(html, /hạn mức 50\.000\.000 đ/)
  assert.match(html, /· vượt 4\.500\.000 đ/)
  assert.match(html, /Dấu hiệu cần kiểm tra/)
  assert.match(html, /\(…217\) với nhân viên Vũ Thu Trang \(Phòng Quản trị - Vật tư\)\. Cần kiểm tra, chưa phải kết luận sai phạm\./)
  assert.match(html, /role="button"[^>]*aria-label="Nhà cung cấp: Công ty Điện lạnh Mẫu\. Nguồn: Hợp nhất từ 2 hồ sơ của các phòng ban"/)
  assert.match(html, /Xem đồ thị/)
  assert.match(html, /Đồ thị tri thức cập nhật lúc/)
})

test('an over-budget impact marks the limit; loading and an error replace the content', async () => {
  const over = await renderSfc('features/ekg/ImpactPanel.vue', { impact: impact('task-bgd1'), error: '', loading: false })
  assert.match(over, />Nghiêm trọng</)
  assert.match(over, /class="bg-red" style="width:82%;"/)
  assert.match(over, /class="absolute inset-y-0 w-0\.5 bg-charcoal" style="left:48\.8%;"/)
  assert.match(await renderSfc('features/ekg/ImpactPanel.vue', { impact: null, error: '', loading: true }), /Đang tính tác động…/)
  const failed = await renderSfc('features/ekg/ImpactPanel.vue', { impact: null, error: 'Chưa tính được tác động, hãy thử lại sau', loading: false })
  assert.match(failed, /Chưa tính được tác động, hãy thử lại sau/)
  assert.doesNotMatch(failed, /Ngân sách nếu duyệt/)
})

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

test('the budget line shows what is left, or the overrun, and the run-out date', async () => {
  const base = impact('task-tp2')
  const render = (budget: Record<string, unknown>) => renderSfc('features/ekg/ImpactPanel.vue', { impact: { ...base, budget: { ...base.budget, ...budget } }, error: '', loading: false })
  const left = await render({ remaining: 1_500_000, runOut: '2026-11-20', yearEnd: '2026-12-31' })
  assert.match(left, /· còn lại 1\.500\.000 đ/)
  assert.match(left, /· hết vào khoảng 20\/11\/2026 \(cuối năm 31\/12\/2026\)/)
  const over = await render({ remaining: -2_000_000, runOut: '2026-11-07' }) // the server sets runOut to today when nothing is left
  assert.match(over, /· vượt 2\.000\.000 đ/)
  assert.doesNotMatch(over, /còn lại|hết vào khoảng/)
  assert.doesNotMatch(over, /Dùng AI ngoài/)

  const baseAi = { ...base, summary: { text: 'Ngân sách vượt 4.500.000 đ.', by: 'ai', aiNgoai: true } }
  const aiHtml = await renderSfc('features/ekg/ImpactPanel.vue', { impact: baseAi, error: '', loading: false })
  assert.ok(aiHtml.indexOf('AI tóm tắt') < aiHtml.indexOf('Dùng AI ngoài'))
  assert.match(aiHtml, /aria-label="Lần này AI trên máy chủ không làm được nên đã dùng AI ngoài \(Claude\)\./)
})
