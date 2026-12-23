// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'

// UiDialog teleports, which leaves no text in a server render, so `inline` renders the dialog's body alone.
const dialog = (props: Record<string, unknown>) => renderSfc('features/canvas/components/DeployDialog.vue', { inline: true, open: true, running: 0, renamed: false, overwrites: null, error: '', ...props })

test('the confirm screen says how many requests keep the old process, and names a rename and the version overwritten', async () => {
  assert.match(await dialog({ running: 12 }), /12 hồ sơ đang chạy giữ quy trình cũ/)
  assert.doesNotMatch(await dialog({ running: 0 }), /đang chạy giữ/)
  assert.match(await dialog({ renamed: true }), /trang kiểm tra văn bản sẽ hiện tên mới/)
  assert.match(await dialog({ overwrites: 7 }), /thay thế phiên bản 7/)
})

test('the confirm screen lists the warnings before the final line, and omits them when there are none', async () => {
  const html = await dialog({ warnings: ['Thiếu tên', 'Chưa nối'] })
  assert.match(html, /Còn 2 cảnh báo:/)
  assert.ok(html.indexOf('Chưa nối') < html.indexOf('Hệ thống kiểm tra lần cuối'))
  assert.doesNotMatch(await dialog({}), /cảnh báo/)
})

test('a process already deployed: the confirm says what the draft changes, with the detail folded; a failed impact still lets it deploy', async () => {
  const { thayDoiCompare } = await import('../../../../dev/fixtures.ts')
  const impact = thayDoiCompare('admin', 'mua-sam', { draft: { baseVersion: 2, graph: { format: 'placetflow-canvas/1' } } })
  const html = await dialog({ impact })
  assert.match(html, /Thay đổi chạm|Không có bước hay dòng luật nào thay đổi/)
  assert.match(html, /<details[^>]*>.*Xem tác động chi tiết/s)
  assert.equal((html.match(/aria-live/g) ?? []).length, 0, 'the summary is said once, by the dialog')
  const failed = await dialog({ impactError: 'Nền tảng từ chối yêu cầu' })
  assert.match(failed, /Chưa tính được tác động của thay đổi \(Nền tảng từ chối yêu cầu\)\. Vẫn có thể triển khai\./)
  assert.doesNotMatch(await dialog({}), /tác động/)
})
