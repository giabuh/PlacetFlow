// SPDX-License-Identifier: Apache-2.0
// The fixed wording of spec §4.4. Only the old text is checked: later tasks put dictionary words into the new text.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const OLD = [['web/src/features/requests/NewRequest.vue', 'Ngân hàng cần giấy xác nhận'], ['web/src/features/requests/NewRequest.vue', 'các trường còn trống'], ['web/src/features/requests/NewRequest.vue', 'do cán bộ quyết định'],
  ['web/src/features/insights/Insights.vue', 'để cán bộ đối chiếu'], ['web/src/features/documents/Documents.vue', 'bị kỷ luật'], ['web/src/features/documents/verify.js', 'Mã số sinh viên'], ['web/verify.html', 'để kiểm tra giấy'],
  ['server/requests/routes.js', 'các trường bắt buộc'], ['server/documents/routes.js', 'Không tìm thấy giấy'], ['server/documents/routes.js', 'Giấy mẫu không có file PDF'], ['server/documents/routes.js', 'Giấy này đã bị thu hồi'],
  ['server/documents/issuing.js', 'vừa có tờ trình khác'], ['server/documents/issuing.js', 'chuyển Ban Giám đốc'], ['server/ai/agent.js', 'để cán bộ kiểm tra'], ['server/ai/agent.js', 'xác nhận lại mục đích sử dụng']]

test('the old school wording is gone', () => {
  for (const [file, phrase] of OLD) assert.ok(!readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').includes(phrase), `${file}: ${phrase}`)
})
