// SPDX-License-Identifier: Apache-2.0
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { labels, pick, shown } from '../../canvas/__tests__/pick.ts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { impact, taskDetail } from '../../../../dev/fixtures.ts'
import { forgetForms } from '../keep-forms.ts'
import { answersOf, closedStep, keepAnswers } from '../step-answers.ts'
import { apiError, noAnswer } from '../../../core/api-error.ts'

beforeEach(() => forgetForms())

type FormItemLike = { id: string; [k: string]: unknown }

test('a step opened again names the files and captures to add again', async () => {
  const task = { ...taskDetail('task-1'), id: 'task-anh', mode: 'staff', form: [{ id: 'ghi', name: 'Ghi nhận', type: 'string', writable: true, value: '' }, { id: 'anh', name: 'Ảnh hiện trường', type: 'string', device: 'photo', writable: true, value: '' }] }
  keepAnswers(task as unknown as Parameters<typeof keepAnswers>[0], { ghi: 'Đã đo', anh: '["a/b.jpg"]' })
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.equal(page.need('f-ghi').value, 'Đã đo')
  assert.match(page.text, /bạn cần thêm lại: Ảnh hiện trường\./)
  page.unmount()
  assert.deepEqual([...answersOf('task-anh')!.again], ['anh'], 'still named after leaving again')
})

test('a drafted question goes after what the reviewer wrote, and drafting again replaces only the draft', async () => {
  const drafts = ['Bổ sung báo giá.', 'Bổ sung hợp đồng.']
  const task = taskDetail('task-tp1')
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi: async (path: string) => path.endsWith('/clarification') ? { comment: drafts.shift() } : {} } as Parameters<typeof mountSfc>[1]) as MountedPage
  ;(page.need('f-comment').props['onUpdate:modelValue'] as (v: string) => void)('Tôi đã gọi điện.')
  await page.settle()
  await page.press('Trả lại kèm câu hỏi đã soạn')
  assert.equal(page.need('f-comment').value, 'Tôi đã gọi điện.\nBổ sung báo giá.')
  await page.press('Trả lại kèm câu hỏi đã soạn')
  assert.equal(page.need('f-comment').value, 'Tôi đã gọi điện.\nBổ sung hợp đồng.')
  page.unmount()
})

test('supplement task leads with an amber alert showing what the reviewer asked, without old "Ý kiến trước:" or AI block', async () => {
  const supplement = taskDetail('task-supp')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task: supplement, busy: '' })
  assert.match(html, /bg-amber-tint/)
  assert.match(html, /Yêu cầu bổ sung/)
  assert.match(html, /Bạn ghi rõ phường cư trú hiện tại\./)
  assert.doesNotMatch(html, /Ý kiến trước:/)
  assert.doesNotMatch(html, /trợ lý AI|Kiểm tra tự động/)
  assert.match(html, /Nội dung cần bổ sung/)
  assert.match(html, /Gửi bổ sung/)
})

test('reviewer task keeps "Ý kiến trước:" and the AI / rule side column', async () => {
  const review = taskDetail('task-1')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task: review, busy: '' })
  assert.match(html, /Ý kiến trước: Bạn ghi rõ phường cư trú hiện tại\./)
  assert.match(html, /Nhận xét của trợ lý AI/)
  assert.match(html, /Kiểm tra theo quy tắc/)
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
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.deepEqual(await labels(page, 'f-decision'), ['Chọn…', 'Đúng là nhà cung cấp này', 'Không phải'])
})

test('when impact.goiY is present, the suggestion carries the chain (no bar, no price strip, no impact panel) and its links', async () => {
  const task = taskDetail('task-tp1')
  const imp = impact('task-tp1')
  const warnImpact = { ...imp, goiY: { ...imp.goiY, muc: 'luu-y', ketLuan: 'Nên duyệt, nhưng xem lại ngân sách', nut: 'duyet' } }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: warnImpact, busy: '' })
  assert.match(html, /Tờ trình mua máy chiếu phòng B2\.04 · 12,5 tr · Đỗ Minh Hải · Phòng Hành chính - Tổng hợp/)
  // The case is always open under the suggestion: no fold button, nothing hidden.
  assert.ok(html.indexOf('GỢI Ý THEO QUY TẮC') < html.indexOf('id="case-details"'))
  assert.ok(html.indexOf('id="case-details"') < html.indexOf('Quyết định'))
  assert.doesNotMatch(html, /Chi tiết hồ sơ/)
  assert.doesNotMatch(html, /id="case-(details|aside)"[^>]*hidden/)
  // One way to draft the question: the card's button, not a second one in the decision panel.
  assert.doesNotMatch(html, /Soạn câu hỏi bổ sung/)
  assert.match(html, /id="chuoi-budget\.usage"/)
  assert.match(html, /<s[^>]*>18,5 tr<\/s>/)
  assert.match(html, /31 tr · 62%/)
  assert.doesNotMatch(html, /Đã dùng 18,5 tr/)
  assert.doesNotMatch(html, /trung vị/)
  assert.doesNotMatch(html, /id="tac-dong"/)
  assert.doesNotMatch(html, /Ngân sách 62% sau khoản này/) // its chip is in the chain now
  assert.match(html, /Giá \+108% so với thường lệ/)
  assert.match(html, /Xem đồ thị/)
  assert.match(html, /aria-label="Ghi chú"/)
  assert.ok(html.indexOf('>Duyệt<') < html.indexOf('>Trả lại kèm câu hỏi đã soạn<'))

  const blockImpact = { ...imp, goiY: { ...imp.goiY, muc: 'chan', ketLuan: 'Nên trả lại: vượt ngân sách', nut: 'tra-lai' } }
  const blockHtml = await renderSfc('features/requests/TaskDetail.vue', { task, impact: blockImpact, busy: '' })
  assert.ok(blockHtml.indexOf('>Trả lại kèm câu hỏi đã soạn<') < blockHtml.indexOf('>Duyệt<'))
})

test('without goiY the impact panel still shows beside the case', async () => {
  const task = taskDetail('task-tp1')
  const { goiY, ...noSuggestion } = impact('task-tp1')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: noSuggestion, busy: '' })
  assert.match(html, /id="tac-dong"/)
  // No suggestion card, so the decision panel keeps the only "draft a question" button.
  assert.match(html, /Soạn câu hỏi bổ sung/)
})

test('the AI summary and the graph open inside the suggestion card', async () => {
  const task = taskDetail('task-tp1')
  const imp = impact('task-tp1')
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: { ...imp, summary: { text: 'Tóm tắt thử của AI.', by: 'ai' } }, busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.doesNotMatch(page.text, /Tóm tắt thử của AI\./)
  await page.click('mo-ai-tom-tat')
  assert.match(page.text, /Tóm tắt thử của AI\./)
  await page.click('mo-do-thi')
  assert.ok(page.el('goi-y-do-thi'))
  page.unmount()
})

test('pressing "Duyệt" pre-selects approve and focuses the decision field without calling POST /tasks/:id', async () => {
  const task = taskDetail('task-tp1')
  const imp = impact('task-tp1')
  const calls: [string, string][] = []
  const callApi = async (path: string, init: { method?: string } = {}) => {
    calls.push([init.method ?? 'GET', path])
    return { comment: 'Bạn bổ sung báo giá chi tiết.' }
  }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: imp, busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.equal(shown(page, 'f-decision'), 'Chọn…')
  await page.press('Duyệt')
  assert.equal(page.focused, 'f-decision')
  assert.equal(shown(page, 'f-decision'), 'Duyệt')
  assert.equal(calls.some(([m, u]) => m === 'POST' && u === `/tasks/${task.id}`), false)

  await page.press('Trả lại kèm câu hỏi đã soạn')
  assert.equal(calls.some(([m, u]) => m === 'POST' && u === `/tasks/${task.id}/clarification`), true)
  assert.equal(calls.some(([m, u]) => m === 'POST' && u === `/tasks/${task.id}`), false)
  assert.equal(shown(page, 'f-decision'), 'Yêu cầu bổ sung')
  assert.equal(page.el('f-comment')!.value, 'Bạn bổ sung báo giá chi tiết.')
  page.unmount()
})

test('when canAskBack is false, the return button is omitted; tra-lai uses "Xem khung quyết định"; a dong-y form selects dong-y on "Duyệt"', async () => {
  const baseTask = taskDetail('task-tp1')
  const imp = impact('task-tp1')
  const noAskForm = baseTask.form.map((f: FormItemLike) => (f.id === 'decision'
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

  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: blockImpact, busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  await page.press('Xem khung quyết định')
  assert.equal(page.focused, 'f-decision')
  assert.equal(shown(page, 'f-decision'), 'Chọn…')

  await page.press('Duyệt')
  assert.equal(shown(page, 'f-decision'), 'Đồng ý')
  page.unmount()

  const customForm = baseTask.form.map((f: FormItemLike) => (f.id === 'decision'
    ? { ...f, enumValues: [{ id: 'chap-thuan', name: 'Chấp thuận' }, { id: 'tu-choi', name: 'Từ chối' }] }
    : f))
  const customPage = await mountSfc('features/requests/TaskDetail.vue', { task: { ...baseTask, form: customForm }, impact: approveImpact, busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  await customPage.press('Duyệt')
  assert.equal(customPage.focused, 'f-decision')
  assert.equal(shown(customPage, 'f-decision'), 'Chọn…')
  customPage.unmount()
})

test('the review page marks the elements the assistant can point at and offers to ask about this case', async () => {
  const task = taskDetail('task-tp1')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi: async () => ({}) })
  for (const id of ['case-details', 'goi-y-tro-ly', 'chuoi-budget.usage']) assert.match(html, new RegExp(`id="${id}"`), id)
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
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  const text = page.text
  assert.match(text, /Duyệt xong, hồ sơ sẽ thêm một dòng vào dữ liệu Nhà cung cấp \(phần mềm Mua hàng\) của Phòng Mua hàng\./)
  assert.match(text, /Duyệt xong, hồ sơ sẽ sửa một dòng trong dữ liệu Đối tượng thanh toán của Phòng Kế toán\./)
  assert.ok(text.indexOf('Duyệt xong, hồ sơ sẽ thêm một dòng vào') > text.indexOf('Quyết định'))
  assert.ok(text.indexOf('Duyệt xong, hồ sơ sẽ thêm một dòng vào') < text.indexOf('Xác nhận'))
  page.unmount()
})

const decided = async (over: Record<string, unknown>, before?: (page: MountedPage) => Promise<void>) => {
  const sent: Array<Record<string, unknown>> = []
  const task = { ...taskDetail('task-tp1'), form: taskDetail('task-tp1').form.map((f) => (f.id === 'decision' ? { ...f, value: 'duyet' } : f)) }
  const callApi = async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (opts?.method === 'POST' && path === '/tasks/task-tp1') { sent.push(opts.body!); return { ok: true } }
    if (path.endsWith('/impact')) return over.impactAnswer ? (over.impactAnswer as () => unknown)() : impact('task-tp1')
    if (path.endsWith('/impact/tom-tat')) return { dau: impact('task-tp1').dau, summary: { text: 'Câu của AI.', by: 'ai' } }
    return { items: [], search: 'off' }
  }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  await page.settle()
  await before?.(page)
  await page.press('Xác nhận')
  await page.settle()
  const text = page.text
  page.unmount()
  return { sent, text }
}

test('a decision names the impact that was on the screen, or says there was none yet', async () => {
  assert.deepEqual((await decided({})).sent.map((b) => b.daXem), [{ tacDong: impact('task-tp1').dau }])
  assert.deepEqual((await decided({ impactAnswer: () => new Promise(() => {}) })).sent.map((b) => b.daXem), [{ tacDong: null }], 'still working it out')
  assert.deepEqual((await decided({ impactAnswer: () => { throw apiError(503, { message: 'Chưa tính được tác động' }) } })).sent.map((b) => b.daXem), [{ tacDong: null }], 'it failed')
  assert.deepEqual((await decided({ impactAnswer: () => { throw apiError(404, { message: 'x' }) } })).sent.map((b) => 'daXem' in b), [false], 'a process without an impact')
})

test('the figures stand while a model writes; its sentence comes after them', async () => {
  const { text } = await decided({ impactAnswer: () => ({ ...impact('task-tp1'), dangViet: true }) }, async (page) => { await page.press('AI tóm tắt') })
  assert.match(text, /Câu của AI\./)
})

test('without a model the review offers no drafted question and says nothing of AI', async () => {
  const { config } = await import('../../../core/terms.ts')
  const before = config.value
  config.value = { ...before, ai: false }
  try {
    const task = { ...taskDetail('task-tp1'), ai: { verdict: 'hop-le', review: 'Đủ điều kiện theo quy tắc của quy trình.', by: 'luat' } }
    const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
    assert.doesNotMatch(page.text, /\bAI\b|trợ lý/i)
    await page.press('Trả lại để bổ sung')
    assert.equal(page.need('f-comment').value, '', 'the reviewer writes the question')
    page.unmount()
  } finally { config.value = before }
})

test('external AI badge stands right after the verdict badge in TaskDetail, and stays hidden otherwise', async () => {
  const tip = 'Lần này AI trên máy chủ không làm được nên đã dùng AI ngoài (Claude). Nội dung của lần này đã được gửi ra ngoài máy chủ.'
  const base = taskDetail('task-1')
  const localHtml = await renderSfc('features/requests/TaskDetail.vue', { task: base, busy: '' })
  assert.doesNotMatch(localHtml, /Dùng AI ngoài/)

  const extHtml = await renderSfc('features/requests/TaskDetail.vue', {
    task: { ...base, ai: { verdict: 'can-luu-y', review: 'Xem lại đơn giá.', by: 'ai', aiNgoai: true } },
    busy: '',
  })
  assert.ok(extHtml.includes(`title="${tip}"`))
  assert.ok(extHtml.includes(`aria-label="${tip}"`))
  const aiStart = extHtml.indexOf('id="ai-tham-dinh"')
  const verdictPos = extHtml.indexOf('Cần xem kỹ', aiStart)
  const extPos = extHtml.indexOf('Dùng AI ngoài', aiStart)
  assert.ok(aiStart >= 0 && verdictPos > aiStart && extPos > verdictPos, '[Cần xem kỹ] [Dùng AI ngoài] order')
})

test('a decision the assistant filled is framed, sent only by Xác nhận, with its mark only while it is still the one filled', async () => {
  const { dien } = await import('../../tro-ly/lam-giup.ts')
  const task = taskDetail('task-tp1')
  const troLy = { viec: 'soan-y-kien', cau: 'trả lại, thiếu báo giá' }
  const posts: [string, { values: Record<string, unknown>; troLy?: unknown }][] = []
  const callApi = async (path: string, init: { method?: string; body?: { values: Record<string, unknown>; troLy?: unknown } } = {}) => { if (init.method === 'POST') posts.push([path, init.body!]); return {} }
  dien.value = { taskId: task.id, decision: 'bo-sung', comment: 'Đề nghị bổ sung báo giá.', troLy, at: 1 }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.equal(dien.value, null, 'taken once')
  assert.equal(shown(page, 'f-decision'), 'Yêu cầu bổ sung')
  assert.equal(page.el('f-comment')!.value, 'Đề nghị bổ sung báo giá.')
  assert.ok(page.el('tro-ly-da-dien'))
  assert.deepEqual(posts, [] as typeof posts)
  await page.press('Xác nhận')
  assert.deepEqual(posts, [[`/tasks/${task.id}`, { values: posts[0][1].values, troLy, daXem: { tacDong: impact('task-tp1').dau } }]])
  assert.equal(posts[0][1].values.decision, 'bo-sung')
  page.unmount()

  // A fill meant for another task is left for it.
  dien.value = { taskId: 'khac', decision: 'tu-choi', comment: 'x', troLy, at: 2 }
  const other = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.equal(other.el('tro-ly-da-dien'), null)
  assert.equal(dien.value!.taskId, 'khac')
  dien.value = null
  other.unmount()
})

test('case details read as label · value pairs; the exception note shows only once approve is chosen', async () => {
  const task = taskDetail('task-tp1')
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' })
  assert.doesNotMatch(html, /rounded-button border border-ash bg-paper-soft px-3\.5 py-2\.5/)
  assert.doesNotMatch(html, /<small[^>]*>Trợ lý điền ý kiến và chọn/) // the sentence moved to the button's title
  assert.ok(task.form.some((f: FormItemLike) => f.id === 'exceptionNote'), 'the fixture review form carries the exception note')
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.doesNotMatch(page.text, /Lý do duyệt ngoại lệ/)
  await page.press('Duyệt')
  assert.match(page.text, /Lý do duyệt ngoại lệ/)
  page.unmount()
})

test('the factors outside the chain and the chips, and the price strip, are one press away under "Yếu tố khác"', async () => {
  const task = taskDetail('task-tp1')
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.match(page.text, /Yếu tố khác \(2\)/) // precedent.insufficient + the price strip
  assert.doesNotMatch(page.text, /Chỉ có 1 đề nghị tương tự/)
  assert.equal(page.need('mo-yeu-to-khac').props['aria-expanded'], false)
  await page.click('mo-yeu-to-khac')
  assert.ok(page.el('goi-y-yeu-to-khac'))
  assert.match(page.text, /Chỉ có 1 đề nghị tương tự trong 12 tháng/)
  assert.match(page.text, /Chưa đủ dữ liệu/)
  assert.match(page.text, /trung vị/)
  page.unmount()

  const imp = impact('task-tp1')
  const bare = { ...imp, factors: imp.factors.filter((f) => f.code === 'budget.usage'), goiY: { ...imp.goiY, gia: null } }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: bare, busy: '' })
  assert.doesNotMatch(html, /id="mo-yeu-to-khac"/)
})

test('a staff step with a suggestion keeps the card links, without the decision buttons', async () => {
  const base = taskDetail('task-tp1')
  const task = { ...base, mode: 'staff', form: [{ id: 'ghiChuPhong', name: 'Ghi chú của phòng', type: 'string', writable: true, value: '' }] }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' })
  for (const id of ['mo-do-thi', 'mo-yeu-to-khac', 'goi-y-ghi-chu']) assert.match(html, new RegExp(`id="${id}"`), id)
  assert.doesNotMatch(html, />Duyệt</)
  assert.doesNotMatch(html, /Trả lại kèm câu hỏi đã soạn/)
})

test('an exception note typed and then left behind by another decision is not sent', async () => {
  // The note arrives already written (a v-model textarea cannot be typed into in the fake DOM).
  const base = taskDetail('task-tp1')
  const task = { ...base, form: base.form.map((f: FormItemLike) => (f.id === 'exceptionNote' ? { ...f, value: 'Thiết bị hỏng giữa học kỳ' } : f)) }
  const posts: Record<string, unknown>[] = []
  const callApi = async (path: string, init: { method?: string; body?: { values: Record<string, unknown> } } = {}) => { if (init.method === 'POST') posts.push(init.body!.values); return {} }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  await page.press('Duyệt')
  await page.press('Xác nhận')
  assert.equal(posts[0].exceptionNote, 'Thiết bị hỏng giữa học kỳ')
  await pick(page, 'f-decision', 'Từ chối')
  ;(page.need('f-comment').props['onUpdate:modelValue'] as (v: string) => void)('Chưa cần mua')
  await page.settle()
  await page.press('Xác nhận')
  assert.equal(posts[1].decision, 'tu-choi')
  assert.ok(!('exceptionNote' in posts[1]))
  page.unmount()
})

test('a reviewer who sent the case sees a notice and cannot confirm', async () => {
  const own = { ...taskDetail('task-1'), ownRequest: true }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task: own, busy: '' })
  assert.match(html, /nên không tự duyệt được/)
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled/)
  assert.match(html, /<fieldset[^>]*disabled[^>]*>[\s\S]*id="f-decision"/)
  assert.doesNotMatch(html, /Soạn câu hỏi bổ sung|Trả lại kèm câu hỏi đã soạn/)
  const other = await renderSfc('features/requests/TaskDetail.vue', { task: taskDetail('task-1'), busy: '' })
  assert.doesNotMatch(other, /nên không tự duyệt được/)
  assert.doesNotMatch(other, /<fieldset[^>]*disabled/)
})

test('released layout puts instructions in their own sections and preserves both staff inputs', async () => {
  const task = { ...taskDetail('task-staff-0'), page: {
    context: 'Học viên', heading: 'Chọn lịch học', order: ['soBuoi', 'lop'], button: 'Lưu lớp',
    layout: { columns: 1, density: 'compact', notes: [
      { section: 'context', style: 'plain', text: 'Kiểm tra đúng học viên' },
      { section: 'form', style: 'accent', text: 'Đọc lại lịch học' },
    ] },
  } }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, busy: '' })
  assert.match(html, /Kiểm tra đúng học viên[\s\S]+Chọn lịch học[\s\S]+Đọc lại lịch học[\s\S]+f-soBuoi[\s\S]+f-lop[\s\S]+Lưu lớp/)
  const fieldset = html.match(/<fieldset[^>]*>/)?.[0]
  assert.ok(fieldset && fieldset.includes('gap-2'))
  assert.ok(!fieldset.includes('md:grid-cols-2'))
})

test('a step of the inbox that closed is explained from its case: received, nothing is handed back; unreadable, everything is', async () => {
  for (const readable of [true, false]) {
    forgetForms()
    const task = { ...taskDetail('task-1'), id: 'task-dong', name: 'Kiểm đếm', mode: 'staff', processKey: 'kho', processInstanceId: 'c1', form: [{ id: 'ghi', name: 'Ghi nhận', type: 'string', writable: true, value: '' }] }
    let sent = false, back = 0
    const asked: string[] = []
    const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '', onBack: () => { back++ }, callApi: async (path: string, o?: { method?: string }) => {
      if (path.startsWith('/workspaces/')) { asked.push(path); if (readable) return { row: { values: {}, step: { id: 'b', name: 'Đối chiếu' }, taskId: null }, events: [], done: ['task-dong'] }; throw apiError(404, null) }
      if (path !== '/tasks/task-dong') return {}
      if (o?.method === 'POST') { sent = true; throw noAnswer(true) }
      if (sent) throw apiError(404, { message: 'Đã xử lý' })
      return task
    } } as Parameters<typeof mountSfc>[1]) as MountedPage
    ;(page.need('f-ghi').props['onUpdate:modelValue'] as (v: string) => void)('Đủ hàng')
    await page.settle()
    await page.press('Hoàn thành')
    await page.settle()
    await page.press('Kiểm tra lại')
    for (let i = 0; i < 6; i++) await page.settle()
    assert.deepEqual([asked, back], [['/workspaces/kho/records/c1'], 1])
    assert.match(closedStep.value!, /“Kiểm đếm”.*lần gửi trước của bạn đã được nhận/)
    assert.equal(closedStep.value!.includes('“Đối chiếu”'), readable)
    assert.equal(!!answersOf('task-dong'), !readable)
    page.unmount()
  }
})

test('a decision on a request its sender just took back says so, and what was typed is not called received', async () => {
  for (const status of [404, 409]) {
    let back = 0
    const page = await mountSfc('features/requests/TaskDetail.vue', { task: taskDetail('task-tp1'), impact: impact('task-tp1'), busy: '', onBack: () => { back++ }, callApi: async (_: string, o?: { method?: string }) => {
      if (o?.method === 'POST') throw apiError(status, { code: 'CASE_WITHDRAWN', message: 'Người gửi đã rút lại hồ sơ này nên không cần xử lý nữa.' })
      return {}
    } } as Parameters<typeof mountSfc>[1]) as MountedPage
    await pick(page, 'f-decision', 'Duyệt')
    await page.press('Xác nhận')
    for (let i = 0; i < 6; i++) await page.settle()
    assert.equal(back, 1)
    assert.match(closedStep.value!, /^Người gửi đã rút lại hồ sơ này nên bước “.+” không cần xử lý nữa\.$/)
    page.unmount()
  }
})

test('a refusal without a reason is stopped at the box of the reason, and an approval needs none', async () => {
  const posts: Record<string, unknown>[] = []
  const callApi = async (_: string, init: { method?: string; body?: { values: Record<string, unknown> } } = {}) => { if (init.method === 'POST') posts.push(init.body!.values); return {} }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task: taskDetail('task-tp1'), impact: impact('task-tp1'), busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  await pick(page, 'f-decision', 'Từ chối')
  assert.match(page.text, /sẽ đọc lý do này/)
  await page.press('Xác nhận')
  assert.equal(posts.length, 0)
  assert.match(page.text, /Vui lòng điền ý kiến/)
  ;(page.need('f-comment').props['onUpdate:modelValue'] as (v: string) => void)('Chưa có báo giá')
  await page.settle()
  await page.press('Xác nhận')
  assert.deepEqual([posts[0]!.decision, posts[0]!.comment], ['tu-choi', 'Chưa có báo giá'])
  page.unmount()
})
