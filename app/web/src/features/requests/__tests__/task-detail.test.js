// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { labels } from '../../canvas/__tests__/pick.js'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import { taskDetail } from '../../../../dev/fixtures.js'

test('supplement task leads with an amber alert showing what the reviewer asked, without old "Ý kiến trước:" or AI block', async () => {
  const supplement = taskDetail('task-supp')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task: supplement, busy: '' })
  assert.match(html, /bg-amber-tint/)
  assert.match(html, /Yêu cầu bổ sung/)
  assert.match(html, /Bạn ghi rõ phường cư trú hiện tại\./)
  assert.doesNotMatch(html, /Ý kiến trước:/)
  assert.doesNotMatch(html, /Trợ lý AI thẩm định/)
  assert.match(html, /Nội dung cần bổ sung/)
  assert.match(html, /Gửi bổ sung/)
})

test('reviewer task keeps "Ý kiến trước:" and the AI / rule side column', async () => {
  const review = taskDetail('task-1')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task: review, busy: '' })
  assert.match(html, /Ý kiến trước: Bạn ghi rõ phường cư trú hiện tại\./)
  assert.match(html, /Trợ lý AI thẩm định/)
  assert.match(html, /Kiểm tra theo luật/)
  assert.match(html, /Quyết định/)
})

test('a confirmation of the knowledge graph shows its panel in place of the impact, without a sender, and its choice is not a free field', async () => {
  const task = { ...taskDetail('task-1'), processKey: 'xac-nhan-lien-thong', name: 'Xác nhận nhà cung cấp', process: 'Xác nhận liên thông dữ liệu',
    initiator: undefined, details: [], ai: null, rule: null, linked: [], ruleReasons: null, lastComment: null, changes: [], revisions: [], mode: 'review',
    form: [{ id: 'decision', name: 'Quyết định', type: 'enum', writable: true, required: true, value: '',
      enumValues: [{ id: 'dong-y', name: 'Đúng là nhà cung cấp này' }, { id: 'khong-phai', name: 'Không phải' }] },
    { id: 'ungVien', name: 'Nhà cung cấp được chọn', type: 'string', writable: true, value: '' }] }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, busy: '' })
  assert.match(html, /Đang tải nội dung cần xác nhận…/)
  assert.doesNotMatch(html, /Tác động nếu duyệt|Đang tính tác động/)
  assert.doesNotMatch(html, /undefined/)
  assert.doesNotMatch(html, /Nhà cung cấp được chọn/, 'the panel offers the candidates, not a text box')
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '' })
  assert.deepEqual(await labels(page, 'f-decision'), ['Chọn…', 'Đúng là nhà cung cấp này', 'Không phải'])
})
