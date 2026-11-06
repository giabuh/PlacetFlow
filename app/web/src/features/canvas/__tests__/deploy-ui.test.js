// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'

// UiDialog teleports, which leaves no text in a server render, so `inline` renders the dialog's body alone.
const dialog = (props) => renderSfc('features/canvas/components/DeployDialog.vue', { inline: true, open: true, running: 0, renamed: false, overwrites: null, error: '', ...props })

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
