// SPDX-License-Identifier: Apache-2.0
// The map panel as its viewers see it (server-rendered strings, never fake DOM nodes).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { MAP } from './ban-do-fixtures.test.ts'

test('the map: a block per source, a line labelled with the shared entities, the same numbers in a table', async () => {
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: MAP })
  assert.match(html, /role="img"[^>]*aria-label="Bản đồ liên thông: 3 nguồn, 2 cặp nguồn có thực thể chung"/)
  assert.match(html, />1\/3 liên kết · 33%</)
  assert.match(html, />1 việc đang chờ</)
  assert.doesNotMatch(html, /Không có việc chờ/, 'a source with nothing waiting stays quiet in the drawing')
  for (const d of ['Kho vận', 'Phòng Kế toán', 'Phòng Mua hàng']) assert.match(html, new RegExp(`>${d}<`), `frame ${d}`)
  assert.match(html, /stroke-amber/, 'a source with something waiting is outlined in amber')
  assert.match(html, />1 chung</)
  assert.match(html, />3 chung</)
  assert.match(html, /Đồ thị tri thức cập nhật lúc/)
  assert.match(html, /<h3[^>]*>Bản đồ liên thông</, 'the panel title')
  assert.match(html, /1 · 33%/)
})

test('the map: the drawing is the default view with a Sơ đồ | Bảng toggle; the old long caption is behind an ⓘ', async () => {
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: MAP })
  assert.match(html, /role="group"[^>]*aria-label="Cách xem"/)
  assert.match(html, /aria-pressed="true"[^>]*><span[^>]*>Sơ đồ</)
  assert.match(html, /aria-pressed="false"[^>]*><span[^>]*>Bảng</)
  assert.match(html, /<figure[^>]*class="hidden md:block"/)
  assert.match(html, /<div class="md:hidden">/, 'the table shows below md only while the drawing is chosen')
  assert.match(html, /id="info-ban-do"/)
  assert.doesNotMatch(html, /Rê chuột vào một thẻ/, 'the sentence is in the popover, closed')
  assert.doesNotMatch(html, /Việc đang chờ xác nhận/, 'the pending list is its own panel')
})

test('the map: each source names its connection level, a file a unit uploads apart from what PlacetFlow reads', async () => {
  const csv = { key: 'DataSource:ngoai_doi_xe', view: 'ngoai_doi_xe', label: 'Danh sách xe', department: 'Đội xe', unit: '', records: 12, linked: 0 }
  const file = { key: 'DataSource:ngoai_qua', view: 'ngoai_qua', label: 'Quà tặng', department: 'Phòng Marketing', unit: 'mkt', records: 3, linked: 0, tep: true }
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: { ...MAP, sources: [...MAP.sources, csv, file] } })
  assert.match(html, />Tự đọc · link</)
  assert.match(html, />Tải tệp</)
  assert.equal((html.slice(html.indexOf('<svg'), html.indexOf('</svg>')).match(/>Tự đọc</g) ?? []).length, 3, 'the three catalog views')
  assert.match(html, />Đội xe</)
  assert.match(html, /aria-label="Bản đồ liên thông: 5 nguồn, 2 cặp nguồn có thực thể chung"/)
  const written = await renderSfc('features/ekg/BanDoMap.vue', { map: { ...MAP, sources: [...MAP.sources, csv] }, ghi: ['ngoai_doi_xe'] })
  assert.match(written, />Tự đọc và ghi</, 'a link that takes the tickets is at mức 3')
  assert.doesNotMatch(written, />Tự đọc · link</)
})

test('the map: the drawing hides below md; one merged table has the numbers at every width', async () => {
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: MAP })
  assert.match(html, /<figure[^>]*class="[^"]*hidden md:block/)
  for (const h of ['Nguồn', 'Bản ghi', 'Đã liên kết', 'Đang chờ', 'Dùng chung với']) assert.match(html, new RegExp(`>${h}<`), h)
  assert.doesNotMatch(html, /Nguồn dùng chung thực thể|Nguồn trong đồ thị|Thực thể chung/, 'the two old tables are one')
  assert.match(html, /Nhà cung cấp<\/span> · Phòng Mua hàng/)
  assert.match(html, /Đối tượng · 3/, 'the other source and the entities shared')
  assert.match(html, /1 ghép nhà cung cấp/)
  const none = await renderSfc('features/ekg/BanDoMap.vue', { map: { ...MAP, links: [] } })
  assert.match(none, /Chưa có</)
})

test('an empty map says so; a failed sync shows its error', async () => {
  const html = await renderSfc('features/ekg/BanDoMap.vue', { map: { sources: [], links: [], open: [], state: { syncedAt: null, error: 'Không đọc được nguồn mh_ncc' } } })
  assert.match(html, /Chưa có nguồn nào được đưa vào đồ thị tri thức\./)
  assert.match(html, /Đồ thị tri thức chưa đồng bộ lần nào/)
  assert.match(html, /Lần đồng bộ gần nhất bị lỗi: Không đọc được nguồn mh_ncc/)
  assert.doesNotMatch(html, /role="img"/)
})
