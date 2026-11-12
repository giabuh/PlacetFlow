// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { labels, shown } from '../../canvas/__tests__/pick.js'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import { impact, taskDetail } from '../../../../dev/fixtures.js'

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
    { id: 'ungVien', name: 'Nhà cung cấp được chọn', type: 'string', writable: true, value: '' },
    { id: 'giaTriDung', name: 'Giá trị đúng (khi chưa rõ phòng gốc)', type: 'string', writable: true, value: '' }] }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, busy: '' })
  assert.match(html, /Đang tải nội dung cần xác nhận…/)
  assert.doesNotMatch(html, /Tác động nếu duyệt|Đang tính tác động/)
  assert.doesNotMatch(html, /undefined/)
  assert.doesNotMatch(html, /Nhà cung cấp được chọn/, 'the panel offers the candidates, not a text box')
  assert.doesNotMatch(html, /Giá trị đúng \(khi chưa rõ phòng gốc\)/, 'nor the values of a conflict')
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '' })
  assert.deepEqual(await labels(page, 'f-decision'), ['Chọn…', 'Đúng là nhà cung cấp này', 'Không phải'])
})

test('when impact.goiY is present, the case summary line sits above GoiYTroLy with budget bar, GiaDiem, ordered buttons and collapsed details', async () => {
  const task = taskDetail('task-tp1')
  const imp = impact('task-tp1')
  const warnImpact = { ...imp, goiY: { ...imp.goiY, muc: 'luu-y', ketLuan: 'Nên duyệt, nhưng xem lại ngân sách', nut: 'duyet' } }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: warnImpact, busy: '' })
  assert.match(html, /Tờ trình mua máy chiếu phòng B2\.04 · 12,5 tr · Đỗ Minh Hải · Phòng Hành chính - Tổng hợp/)
  assert.ok(html.indexOf('Tờ trình mua máy chiếu phòng B2.04 · 12,5 tr') < html.indexOf('GỢI Ý CỦA TRỢ LÝ'))
  assert.ok(html.indexOf('GỢI Ý CỦA TRỢ LÝ') < html.indexOf('▸ Chi tiết hồ sơ'))
  assert.ok(html.indexOf('▸ Chi tiết hồ sơ') < html.indexOf('Quyết định'))
  assert.match(html, /Nên duyệt, nhưng xem lại ngân sách/)
  assert.match(html, /Đã dùng 18,5 tr · khoản này 12,5 tr · còn 19 tr/)
  assert.ok(html.indexOf('>Duyệt<') < html.indexOf('>Trả lại kèm câu hỏi đã soạn<'))

  const blockImpact = { ...imp, goiY: { ...imp.goiY, muc: 'chan', ketLuan: 'Nên trả lại: vượt ngân sách', nut: 'tra-lai' } }
  const blockHtml = await renderSfc('features/requests/TaskDetail.vue', { task, impact: blockImpact, busy: '' })
  assert.ok(blockHtml.indexOf('>Trả lại kèm câu hỏi đã soạn<') < blockHtml.indexOf('>Duyệt<'))
})

test('pressing "Duyệt" pre-selects approve and focuses the decision field without calling POST /tasks/:id', async () => {
  const task = taskDetail('task-tp1')
  const imp = impact('task-tp1')
  const calls = []
  const callApi = async (path, init = {}) => {
    calls.push([init.method ?? 'GET', path])
    return { comment: 'Bạn bổ sung báo giá chi tiết.' }
  }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: imp, busy: '', callApi })
  assert.equal(shown(page, 'f-decision'), 'Chọn…')
  await page.press('Duyệt')
  assert.equal(page.focused, 'f-decision')
  assert.equal(shown(page, 'f-decision'), 'Duyệt')
  assert.equal(calls.some(([m, u]) => m === 'POST' && u === `/tasks/${task.id}`), false)

  await page.press('Trả lại kèm câu hỏi đã soạn')
  assert.equal(calls.some(([m, u]) => m === 'POST' && u === `/tasks/${task.id}/clarification`), true)
  assert.equal(calls.some(([m, u]) => m === 'POST' && u === `/tasks/${task.id}`), false)
  assert.equal(shown(page, 'f-decision'), 'Yêu cầu bổ sung')
  assert.equal(page.el('f-comment').value, 'Bạn bổ sung báo giá chi tiết.')

  assert.equal(page.find((p) => p['aria-controls']?.startsWith('case-details'))?.props['aria-expanded'], false)
  await page.press('▸ Chi tiết hồ sơ')
  assert.equal(page.find((p) => p['aria-controls']?.startsWith('case-details'))?.props['aria-expanded'], true)
  page.unmount()
})

test('when canAskBack is false, the return button is omitted; tra-lai uses "Xem khung quyết định"; a dong-y form selects dong-y on "Duyệt"', async () => {
  const baseTask = taskDetail('task-tp1')
  const imp = impact('task-tp1')
  const noAskForm = baseTask.form.map((f) => (f.id === 'decision'
    ? { ...f, enumValues: [{ id: 'dong-y', name: 'Đồng ý' }, { id: 'tu-choi', name: 'Từ chối' }] }
    : f))
  const task = { ...baseTask, form: noAskForm }

  const approveImpact = { ...imp, goiY: { ...imp.goiY, muc: 'ok', ketLuan: 'Đủ điều kiện duyệt ngay', nut: 'duyet' } }
  const approveHtml = await renderSfc('features/requests/TaskDetail.vue', { task, impact: approveImpact, busy: '' })
  assert.doesNotMatch(approveHtml, /Trả lại kèm câu hỏi đã soạn/)
  assert.doesNotMatch(approveHtml, /Xem khung quyết định/)
  assert.match(approveHtml, />Duyệt</)

  const blockImpact = { ...imp, goiY: { ...imp.goiY, muc: 'chan', ketLuan: 'Nên trả lại: giá cao', nut: 'tra-lai' } }
  const blockHtml = await renderSfc('features/requests/TaskDetail.vue', { task, impact: blockImpact, busy: '' })
  assert.doesNotMatch(blockHtml, /Trả lại kèm câu hỏi đã soạn/)
  assert.ok(blockHtml.indexOf('>Xem khung quyết định<') < blockHtml.indexOf('>Duyệt<'))

  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: blockImpact, busy: '' })
  await page.press('Xem khung quyết định')
  assert.equal(page.focused, 'f-decision')
  assert.equal(shown(page, 'f-decision'), 'Chọn…')

  await page.press('Duyệt')
  assert.equal(shown(page, 'f-decision'), 'Đồng ý')
  page.unmount()

  const customForm = baseTask.form.map((f) => (f.id === 'decision'
    ? { ...f, enumValues: [{ id: 'chap-thuan', name: 'Chấp thuận' }, { id: 'tu-choi', name: 'Từ chối' }] }
    : f))
  const customPage = await mountSfc('features/requests/TaskDetail.vue', { task: { ...baseTask, form: customForm }, impact: approveImpact, busy: '' })
  await customPage.press('Duyệt')
  assert.equal(customPage.focused, 'f-decision')
  assert.equal(shown(customPage, 'f-decision'), 'Chọn…')
  customPage.unmount()
})

test('the review page marks the elements the assistant can point at and offers to ask about this case', async () => {
  const task = taskDetail('task-tp1')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi: async () => ({}) })
  for (const id of ['case-details', 'goi-y-tro-ly', 'tac-dong']) assert.match(html, new RegExp(`id="${id}"`), id)
  assert.match(html, /Hỏi thêm về hồ sơ này/)
  assert.doesNotMatch(html, /Duyệt xong, hồ sơ sẽ/)
})

test('a review task with write blocks warns near the decision button which department data approving will change', async () => {
  const base = taskDetail('task-tp1')
  const task = {
    ...base,
    ghi: [
      { nguon: 'Nhà cung cấp (phần mềm Mua hàng)', phongBan: 'Phòng Mua hàng', thaoTac: 'them' },
      { nguon: 'Đối tượng thanh toán', phongBan: 'Phòng Kế toán', thaoTac: 'sua' },
    ],
  }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' })
  const text = page.text
  assert.match(text, /Duyệt xong, hồ sơ sẽ thêm một dòng vào dữ liệu Nhà cung cấp \(phần mềm Mua hàng\) của Phòng Mua hàng\./)
  assert.match(text, /Duyệt xong, hồ sơ sẽ sửa một dòng trong dữ liệu Đối tượng thanh toán của Phòng Kế toán\./)
  assert.ok(text.indexOf('Duyệt xong, hồ sơ sẽ thêm một dòng vào') > text.indexOf('Quyết định'))
  assert.ok(text.indexOf('Duyệt xong, hồ sơ sẽ thêm một dòng vào') < text.indexOf('Xác nhận'))
  page.unmount()
})

test('external AI badge stands right after the verdict badge in TaskDetail, and stays hidden otherwise', async () => {
  const tip = 'Lần này AI trên máy chủ không làm được nên đã dùng AI ngoài (Claude). Nội dung của lần này đã được gửi ra ngoài máy chủ.'
  const base = taskDetail('task-1')
  const localHtml = await renderSfc('features/requests/TaskDetail.vue', { task: base, busy: '' })
  assert.doesNotMatch(localHtml, /Dùng AI ngoài/)

  const extHtml = await renderSfc('features/requests/TaskDetail.vue', {
    task: { ...base, ai: { verdict: 'can-luu-y', review: 'Xem lại đơn giá.', aiNgoai: true } },
    busy: '',
  })
  assert.ok(extHtml.includes(`title="${tip}"`))
  assert.ok(extHtml.includes(`aria-label="${tip}"`))
  const aiStart = extHtml.indexOf('id="ai-tham-dinh"')
  const verdictPos = extHtml.indexOf('Cần lưu ý', aiStart)
  const extPos = extHtml.indexOf('Dùng AI ngoài', aiStart)
  assert.ok(aiStart >= 0 && verdictPos > aiStart && extPos > verdictPos, '[Cần lưu ý] [Dùng AI ngoài] order')
})

test('a decision the assistant filled is framed, sent only by Xác nhận, with its mark only while it is still the one filled', async () => {
  const { dien } = await import('../../tro-ly/lam-giup.js')
  const task = taskDetail('task-tp1')
  const troLy = { viec: 'soan-y-kien', cau: 'trả lại, thiếu báo giá' }
  const posts = []
  const callApi = async (path, init = {}) => { if (init.method === 'POST') posts.push([path, init.body]); return {} }
  dien.value = { taskId: task.id, decision: 'bo-sung', comment: 'Đề nghị bổ sung báo giá.', troLy, at: 1 }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi })
  assert.equal(dien.value, null, 'taken once')
  assert.equal(shown(page, 'f-decision'), 'Yêu cầu bổ sung')
  assert.equal(page.el('f-comment').value, 'Đề nghị bổ sung báo giá.')
  assert.ok(page.el('tro-ly-da-dien'))
  assert.deepEqual(posts, [])
  await page.press('Xác nhận')
  assert.deepEqual(posts, [[`/tasks/${task.id}`, { values: posts[0][1].values, troLy }]])
  assert.equal(posts[0][1].values.decision, 'bo-sung')
  page.unmount()

  // A fill meant for another task is left for it.
  dien.value = { taskId: 'khac', decision: 'tu-choi', comment: 'x', troLy, at: 2 }
  const other = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi })
  assert.equal(other.el('tro-ly-da-dien'), null)
  assert.equal(dien.value.taskId, 'khac')
  dien.value = null
  other.unmount()
})
