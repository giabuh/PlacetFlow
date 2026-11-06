// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { uploadPreview, uploadPreviewInvalid } from '../../../../dev/fixtures.js'
import { T } from '../../../core/terms.js'

const valid = () => uploadPreview()
const render = (result, extra = {}) => renderSfc('features/workflow/UploadPreview.vue', { result, ...extra })

test('step 1 shows the process, new or replacing, and what happens after deploy', async () => {
  const html = await render(valid())
  for (const s of ['Thông tin chung', 'AI và văn bản', valid().steps.info.name, 'Quy trình mới', 'Triển khai', 'Hủy']) assert.ok(html.includes(s), s)
  assert.match(await render({ ...valid(), replaces: { version: 3, running: 2 } }), /Sẽ thay phiên bản 3 · 2 hồ sơ đang chạy giữ bản cũ/)
  assert.match(await render({ ...valid(), specStripped: 'Tệp BPMN khác với quy trình dựng từ bản thiết kế' }), /Bản thiết kế trong tệp sẽ không được giữ: Tệp BPMN khác/)
})

test('Bước sau walks to the approval step, which says who and when', async () => {
  const page = await mountSfc('features/workflow/UploadPreview.vue', { spec: null, result: valid() })
  for (let i = 0; i < 4; i++) await page.click('preview-next')
  const step = valid().steps.approvals.find((a) => a.when.length && a.who?.groups)
  assert.ok(page.text.includes(step.name) && page.text.includes(step.when[0]) && page.text.includes(step.who.groups[0]))
})

test('deploy and cancel are emitted; deploy waits while busy', async () => {
  let deployed = 0; let cancelled = 0
  const page = await mountSfc('features/workflow/UploadPreview.vue', { spec: null, result: valid(), onDeploy: () => deployed++, onCancel: () => cancelled++ })
  await page.click('preview-deploy'); await page.click('preview-cancel')
  assert.equal(deployed, 1); assert.equal(cancelled, 1)
  const busy = await mountSfc('features/workflow/UploadPreview.vue', { spec: null, result: valid(), busy: true })
  assert.ok(busy.el('preview-deploy').props.disabled)
})

test('a refused package lists each problem and offers no deploy', async () => {
  const page = await mountSfc('features/workflow/UploadPreview.vue', { spec: null, result: uploadPreviewInvalid() })
  assert.ok(page.text.includes('Phần tử không được phép: <scriptTask id="s1">'))
  assert.ok(!page.el('preview-deploy')); assert.ok(page.text.includes('Chọn tệp khác'))
})

const stepText = async (result, nexts) => {
  const page = await mountSfc('features/workflow/UploadPreview.vue', { spec: null, result })
  for (let i = 0; i < nexts; i++) await page.click('preview-next')
  return page.text
}

test('field kinds use the designer labels, and the attachment field reads Tệp', async () => {
  const r = valid(); r.steps.fields.push({ id: 'attachment', label: 'Chứng từ', kind: 'string', options: [], required: false })
  const text = await stepText(r, 1)
  assert.match(text, /Nội dung chi · Số/); assert.match(text, /Loại chi · Lựa chọn/); assert.match(text, /Chứng từ · Tệp/)
})

test('the supplement step is done by the requester', async () => {
  const text = await stepText(valid(), 4)
  assert.ok(!text.includes('Không chọn trước')); assert.ok(text.includes(`Người phụ trách: ${T("nguoiGui")}`))
})

test('lookups line follows the spec and drops an empty department', async () => {
  const r = valid(); r.steps.lookups[0].source.department = ''
  const text = await stepText(r, 2)
  assert.match(text, /tra theo don_vi = người gửi/); assert.ok(!text.includes(' · tra theo') && !text.includes('· khớp'))
  assert.match(await stepText(valid(), 2), /Phòng Kế hoạch · tra theo don_vi = người gửi/)
})

test('empty states', async () => {
  const r = valid(); Object.assign(r.steps, { lookups: [], rules: [], ai: null }); r.steps.info.starters = []; r.steps.document.ledger = null
  assert.match(await stepText(r, 0), /Mọi người/)
  assert.match(await stepText(r, 2), /Không tra dữ liệu nào/)
  assert.match(await stepText(r, 3), /Không có bảng luật/)
  const last = await stepText(r, 5)
  assert.match(last, /AI không chạy với/); assert.match(last, /Không ghi sổ ngân sách/)
})

test('the canvas line says whether the package opens there, and warnings are listed', async () => {
  assert.doesNotMatch(await render(valid()), /trình thiết kế|chế độ chỉ xem\./)
  const open = await render({ ...valid(), opensInCanvas: true, warnings: [] })
  assert.match(open, /Mở được trên khung vẽ để sửa\./); assert.ok(!open.includes('Cần xem lại'))
  const view = await render({ ...valid(), opensInCanvas: false, warnings: ['Thiếu nhóm duyệt', 'Bảng luật trống'] })
  assert.match(view, /Khung vẽ chỉ mở quy trình này ở chế độ xem\./)
  assert.match(view, /Cần xem lại/); assert.ok(view.includes('Thiếu nhóm duyệt') && view.includes('Bảng luật trống'))
})
