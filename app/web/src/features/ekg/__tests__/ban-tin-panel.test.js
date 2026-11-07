// SPDX-License-Identifier: Apache-2.0
// The daily risk bulletin at the top of the overview: items with badges, AI/template summary label, "Chỉ Ban giám đốc thấy",
// collapsible evidence trails, "Mở" route navigation, >5 items fold, empty day with syncedAt, non-viewer silence, and syncError.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { banTin } from '../../../../dev/fixtures.js'
import { pathText } from '../impact.js'

test('leader bulletin: level badge, AI summary label, leadersOnly tag, evidence toggle and Mở calling the item route', async () => {
  const data = { ...banTin('lead'), syncedAt: '2026-11-07T07:29:47Z' }
  const html = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: data })
  assert.match(html, /Cần chú ý hôm nay/)
  assert.match(html, />Cao</)
  assert.match(html, />Trung bình</)
  assert.match(html, /AI viết từ các mục bên dưới; mọi con số đã được đối chiếu\./)
  assert.match(html, /Mức chỉ để tham khảo\./)
  assert.match(html, /Chỉ Ban giám đốc thấy/)
  assert.match(html, /có cùng số điện thoại \(…777\) với nhân viên Nguyễn Thị Phương Thảo/)
  assert.match(html, /Cập nhật lúc 14:29/)
  assert.doesNotMatch(html, /Căn cứ:/)

  const opened = []
  const page = await mountSfc('features/ekg/BanTinPanel.vue', { banTin: data, onOpen: (route) => opened.push(route) })
  const first = data.items[0]
  await page.click(`ban-tin-${first.key}`)
  assert.match(page.text, new RegExp(`Căn cứ: ${pathText(first.path).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
  await page.click(`ban-tin-${first.key}`)
  assert.doesNotMatch(page.text, /Căn cứ:/)

  await page.press('Mở')
  assert.deepEqual(opened, [first.link.route])
})

test('unit head bulletin: template summary label and no leadersOnly item', async () => {
  const data = { ...banTin('tp'), syncedAt: '2026-11-07T07:29:47Z' }
  const html = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: data })
  assert.match(html, /Cần chú ý hôm nay/)
  assert.match(html, />Cao</)
  assert.match(html, /Câu mẫu từ mục cao nhất\./)
  assert.match(html, /Mức chỉ để tham khảo\./)
  assert.doesNotMatch(html, /Chỉ Ban giám đốc thấy/)
  assert.match(html, /Cập nhật lúc 14:29/)
})

test('more than 5 items: shows 5 first with "Xem thêm N mục" and expands/collapses on click', async () => {
  const base = banTin('lead')
  const extra = [6, 7].map((n) => ({
    ...base.items[0],
    key: `extra-${n}`,
    leadersOnly: false,
    text: `Mục thử nghiệm số ${n}.`,
  }))
  const data = { ...base, items: [...base.items, ...extra], syncedAt: '2026-11-07T07:29:47Z' }
  const page = await mountSfc('features/ekg/BanTinPanel.vue', { banTin: data })
  assert.doesNotMatch(page.text, /Mục thử nghiệm số 6\./)
  assert.match(page.text, /Xem thêm 2 mục/)

  await page.press('Xem thêm 2 mục')
  assert.match(page.text, /Mục thử nghiệm số 6\./)
  assert.match(page.text, /Mục thử nghiệm số 7\./)
  assert.match(page.text, /Thu gọn/)

  await page.press('Thu gọn')
  assert.doesNotMatch(page.text, /Mục thử nghiệm số 6\./)
})

test('empty items with syncedAt renders the quiet line and clock; non-viewer response renders nothing', async () => {
  const emptyDay = await renderSfc('features/ekg/BanTinPanel.vue', {
    banTin: { level: null, items: [], summary: null, syncedAt: '2026-11-07T07:29:47Z', syncError: false },
  })
  assert.match(emptyDay, /Hôm nay chưa có điều gì cần chú ý\./)
  assert.match(emptyDay, /Cập nhật lúc 14:29/)
  assert.doesNotMatch(emptyDay, /Cần chú ý hôm nay/)

  const forbidden = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: banTin('ctsv') })
  assert.equal(forbidden.trim(), '')
  assert.equal((await renderSfc('features/ekg/BanTinPanel.vue', { banTin: null })).trim(), '')
})

test('syncError shows the warning alert and the last synced clock', async () => {
  const data = { ...banTin('tp'), syncedAt: '2026-11-07T07:29:47Z', syncError: true }
  const html = await renderSfc('features/ekg/BanTinPanel.vue', { banTin: data })
  assert.match(html, /Đồ thị chưa đồng bộ được, bản tin có thể đã cũ\./)
  assert.match(html, /Cập nhật lúc 14:29/)
})
