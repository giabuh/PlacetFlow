// SPDX-License-Identifier: Apache-2.0
// The panel as a reviewer sees it (server-rendered strings, never fake DOM nodes): the level, the labelled summary, the budget,
// the factors by dimension with the masked contact, the small graph whose nodes name their source; loading and errors.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import { impact } from '../../../../dev/fixtures.js'

test('a Cao impact: level, fixed-sentence label, budget, factors and a sourced graph, no contact value', async () => {
  const html = await renderSfc('features/ekg/ImpactPanel.vue', { impact: impact('task-tp2'), error: '', loading: false })
  assert.match(html, /Tác động nếu duyệt/)
  assert.match(html, />Cao</)
  assert.match(html, /Câu mẫu từ yếu tố cao nhất/)
  assert.match(html, /Ngân sách nếu duyệt/)
  assert.match(html, /hạn mức 50\.000\.000 đ/)
  assert.match(html, /Dấu hiệu cần kiểm tra/)
  assert.match(html, /\(…217\) với nhân viên Vũ Thu Trang \(Phòng Quản trị - Vật tư\)\. Cần kiểm tra, chưa phải kết luận sai phạm\./)
  assert.match(html, /role="button"[^>]*aria-label="Nhà cung cấp: Công ty Điện lạnh Mẫu\. Nguồn: Hợp nhất từ 2 hồ sơ của các phòng ban"/)
  assert.match(html, /Xem đồ thị/)
  assert.match(html, /Đồ thị tri thức cập nhật lúc/)
})

test('an over-budget impact marks the limit; loading and an error replace the content', async () => {
  const over = await renderSfc('features/ekg/ImpactPanel.vue', { impact: impact('task-bgd1'), error: '', loading: false })
  assert.match(over, />Nghiêm trọng</)
  assert.match(over, /class="bg-red" style="width:70\.9%;"/)
  assert.match(over, /class="absolute inset-y-0 w-0\.5 bg-charcoal" style="left:78\.7%;"/)
  assert.match(await renderSfc('features/ekg/ImpactPanel.vue', { impact: null, error: '', loading: true }), /Đang tính tác động…/)
  const failed = await renderSfc('features/ekg/ImpactPanel.vue', { impact: null, error: 'Chưa tính được tác động, hãy thử lại sau', loading: false })
  assert.match(failed, /Chưa tính được tác động, hãy thử lại sau/)
  assert.doesNotMatch(failed, /Ngân sách nếu duyệt/)
})
