// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../dev/render-sfc.mjs'
import { mountSfc } from '../../dev/mount-sfc.mjs'
import { uploadPreview, uploadPreviewInvalid } from '../../dev/fixtures.js'

const valid = () => uploadPreview()
const render = (result, extra = {}) => renderSfc('screens/UploadPreview.vue', { result, ...extra })

test('step 1 shows the process, new or replacing, and what happens after deploy', async () => {
  const html = await render(valid())
  for (const s of ['Thông tin chung', 'AI và văn bản', valid().steps.info.name, 'Quy trình mới', 'mở ở chế độ chỉ xem', 'Triển khai', 'Hủy']) assert.ok(html.includes(s), s)
  assert.match(await render({ ...valid(), replaces: { version: 3, running: 2 } }), /Sẽ thay phiên bản 3 · 2 hồ sơ đang chạy giữ bản cũ/)
  assert.match(await render({ ...valid(), specStripped: 'Tệp BPMN khác với quy trình dựng từ bản thiết kế' }), /Bản thiết kế trong tệp sẽ không được giữ: Tệp BPMN khác/)
})

test('Bước sau walks to the approval step, which says who and when', async () => {
  const page = await mountSfc('screens/UploadPreview.vue', { spec: null, result: valid() })
  for (let i = 0; i < 4; i++) await page.click('preview-next')
  const step = valid().steps.approvals.find((a) => a.when.length && a.who?.groups)
  assert.ok(page.text.includes(step.name) && page.text.includes(step.when[0]) && page.text.includes(step.who.groups[0]))
})

test('deploy and cancel are emitted; deploy waits while busy', async () => {
  let deployed = 0; let cancelled = 0
  const page = await mountSfc('screens/UploadPreview.vue', { spec: null, result: valid(), onDeploy: () => deployed++, onCancel: () => cancelled++ })
  await page.click('preview-deploy'); await page.click('preview-cancel')
  assert.equal(deployed, 1); assert.equal(cancelled, 1)
  const busy = await mountSfc('screens/UploadPreview.vue', { spec: null, result: valid(), busy: true })
  assert.ok(busy.el('preview-deploy').props.disabled)
})

test('a refused package lists each problem and offers no deploy', async () => {
  const page = await mountSfc('screens/UploadPreview.vue', { spec: null, result: uploadPreviewInvalid() })
  assert.ok(page.text.includes('Phần tử không được phép: <scriptTask id="s1">'))
  assert.equal(page.el('preview-deploy'), null); assert.ok(page.text.includes('Chọn tệp khác'))
})
