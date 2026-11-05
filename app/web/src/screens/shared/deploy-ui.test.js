// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'
import { CATALOG } from '../designer/test-catalog.js'

// UiDialog teleports, which leaves no text in a server render, so `inline` renders the dialog's body alone.
const dialog = (props) => renderSfc('screens/shared/DeployDialog.vue', { inline: true, open: true, running: 0, renamed: false, overwrites: null, error: '', ...props })

test('the confirm screen says how many requests keep the old process, and names a rename and the version overwritten', async () => {
  assert.match(await dialog({ running: 12 }), /12 hồ sơ đang chạy giữ quy trình cũ/)
  assert.doesNotMatch(await dialog({ running: 0 }), /đang chạy giữ/)
  assert.match(await dialog({ renamed: true }), /trang kiểm tra văn bản sẽ hiện tên mới/)
  assert.match(await dialog({ overwrites: 7 }), /thay thế phiên bản 7/)
})

test('Chạy thử: a personal source offers no typed key, a non-personal one offers the real read', async () => {
  const spec = { fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true }], lookups: [{ name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }, { name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }] }
  const html = await renderSfc('screens/designer/TryPanel.vue', { spec, catalog: CATALOG, creating: false, errorCount: 0 })
  assert.match(html, /Dùng hồ sơ của tôi/)
  assert.equal(html.match(/Đọc dữ liệu thật/g).length, 1)
  assert.match(html.split('Định mức').at(-1), /Đọc dữ liệu thật/)
})

test('Chạy thử waits while errors remain', async () => {
  const html = await renderSfc('screens/designer/TryPanel.vue', { spec: { fields: [], lookups: [] }, catalog: CATALOG, creating: false, errorCount: 2 })
  assert.match(html, /Sửa hết lỗi rồi mới chạy thử được/)
  // The attribute itself: every UiButton's class holds the word `disabled:`, and its text sits in a span.
  assert.match(html, /<button(?=[^>]*\sdisabled[\s=>])[^>]*>\s*<span[^>]*>\s*Chạy thử/)
})

test('the confirm screen lists the warnings before the final line, and omits them when there are none', async () => {
  const html = await dialog({ warnings: ['Thiếu tên', 'Chưa nối'] })
  assert.match(html, /Còn 2 cảnh báo:/)
  assert.ok(html.indexOf('Chưa nối') < html.indexOf('Hệ thống kiểm tra lần cuối'))
  assert.doesNotMatch(await dialog({}), /cảnh báo/)
})
