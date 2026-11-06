// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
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
