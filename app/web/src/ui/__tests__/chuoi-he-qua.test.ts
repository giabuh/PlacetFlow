// SPDX-License-Identifier: Apache-2.0
// The vertical chain: one row per link with before ➜ after, the full sentence as title, evidence opened under the row.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mts'
import { mountSfc } from '../../../dev/mount-sfc.mts'

const MAT = [
  { ma: 'ho-so', icon: 'ho-so', nhan: 'Mua xe nâng tay', sau: '+12 tr', muc: 'trung-tinh', day: '', canCu: [] },
  { ma: 'budget.usage', icon: 'tien', nhan: 'Ngân sách QTVT', phu: '/ 30 tr', truoc: '20,7 tr', sau: '32,7 tr · 109%', muc: 'chan', day: 'Nếu duyệt, … 109%',
    canCu: [{ node: 'Request:pi:x', label: 'Hồ sơ này' }, { edge: 'chargedTo' }, { node: 'Budget:q', label: 'Ngân sách QTVT' }] },
]

test('rows in order with the struck-through before value, the full sentence as title, arrows hidden from readers', async () => {
  const html = await renderSfc('ui/ChuoiHeQua.vue', { mat: MAT })
  assert.match(html, /<ol/)
  assert.ok(html.indexOf('Mua xe nâng tay') < html.indexOf('Ngân sách QTVT'))
  assert.match(html, /<s[^>]*>20,7 tr<\/s>/)
  assert.match(html, /<span class="sr-only">trước <\/span><s/, 'readers hear which value is before')
  assert.match(html, /<span class="sr-only">, sau khi duyệt <\/span>/)
  assert.equal(html.match(/sau khi duyệt/g)!.length, 1, 'only rows with a before value')
  assert.match(html, /<span class="ml-1 text-small text-fog">\/ 30 tr<\/span>/)
  assert.match(html, /32,7 tr · 109%/)
  assert.match(html, /title="Nếu duyệt, … 109%"/)
  assert.match(html, /data-icon="arrow-down"[^>]*aria-hidden="true"/)
  assert.match(html, /border-red/)
})

test('pressing a row opens its evidence and tells the parent, pressing again closes it', async () => {
  const chosen: (string | null)[] = []
  const page = await mountSfc('ui/ChuoiHeQua.vue', { mat: MAT, onChon: (m: { ma?: string } | null) => chosen.push(m?.ma ?? null) })
  await page.click('chuoi-budget.usage')
  assert.equal(page.need('chuoi-budget.usage').props['aria-expanded'], true)
  assert.match(page.text, /Căn cứ: Hồ sơ này › Ngân sách QTVT/)
  await page.click('chuoi-budget.usage')
  assert.doesNotMatch(page.text, /Căn cứ:/)
  assert.deepEqual(chosen, ['budget.usage', null])
})
