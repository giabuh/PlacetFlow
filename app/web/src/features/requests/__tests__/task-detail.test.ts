// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { labels, pick, shown } from '../../canvas/__tests__/pick.ts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { impact, taskDetail } from '../../../../dev/fixtures.ts'

type FormItemLike = { id: string; [k: string]: unknown }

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
  assert.ok(html.indexOf('GỢI Ý CỦA TRỢ LÝ') < html.indexOf('id="case-details"'))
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
  assert.deepEqual(posts, [[`/tasks/${task.id}`, { values: posts[0][1].values, troLy }]])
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

test('duyet-truyen-thong review task initializes selectedVariant from loaded post, omits generic phuongAnChon field, and sends top-level phuongAnChon on submit', async () => {
  const task = {
    ...taskDetail('task-1'),
    id: 'task-tt-ui',
    processInstanceId: 'pi-tt-ui',
    processKey: 'duyet-truyen-thong',
    process: 'Duyệt bài truyền thông',
    name: 'Trưởng phòng Marketing duyệt bài',
    ai: null,
    rule: null,
    linked: [],
    form: [
      {
        id: 'decision',
        name: 'Quyết định',
        type: 'enum',
        writable: true,
        required: true,
        value: '',
        enumValues: [
          { id: 'duyet', name: 'Duyệt' },
          { id: 'tu-choi', name: 'Từ chối' },
          { id: 'bo-sung', name: 'Yêu cầu bổ sung' },
        ],
      },
      { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false, value: '' },
    ],
  }
  const posts: Array<{ path: string; body: Record<string, unknown> }> = []
  const callApi = async (path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
    if (path.endsWith('/impact')) throw Object.assign(new Error('not found'), { status: 404 })
    if (path === '/truyen-thong/theo-ho-so/pi-tt-ui') {
      return {
        bai: {
          id: 'bai-1',
          phuong_an_chon: 'A',
          ban_a: 'Caption phương án A hợp lệ',
          ban_b: 'Caption phương án B hợp lệ',
          poster_key: null,
          poster_nguon: 'svg',
          poster_sha256: null,
          kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
          trang_thai: 'cho-duyet',
          che_do: 'sandbox',
          san_pham_snapshot: [],
          cap_nhat_luc: '2026-12-20T00:00:00Z',
        },
        cauHinh: { che_do: 'sandbox', page_name: 'Fanpage Thử' },
      }
    }
    if (init.method === 'POST') posts.push({ path, body: init.body ?? {} })
    return {}
  }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.equal(page.el('f-phuongAnChon'), null, 'must not render duplicate generic form field for phuongAnChon')
  await page.click('fb-pick-b')
  await pick(page, 'f-decision', 'Duyệt')
  await page.press('Xác nhận')
  assert.equal(posts.length, 1)
  assert.equal(posts[0].path, '/tasks/task-tt-ui')
  assert.equal(posts[0].body.phuongAnChon, 'B')
  assert.equal((posts[0].body.values as Record<string, unknown>).decision, 'duyet')
  assert.equal('phuongAnChon' in (posts[0].body.values as Record<string, unknown>), false)
  page.unmount()
})

test('duyet-truyen-thong review task omits phuongAnChon if submitted before preview finishes loading', async () => {
  const task = {
    ...taskDetail('task-1'),
    id: 'task-tt-unloaded',
    processInstanceId: 'pi-tt-unloaded',
    processKey: 'duyet-truyen-thong',
    process: 'Duyệt bài truyền thông',
    name: 'Trưởng phòng Marketing duyệt bài',
    ai: null,
    rule: null,
    linked: [],
    form: [
      {
        id: 'decision',
        name: 'Quyết định',
        type: 'enum',
        writable: true,
        required: true,
        value: '',
        enumValues: [
          { id: 'duyet', name: 'Duyệt' },
          { id: 'tu-choi', name: 'Từ chối' },
        ],
      },
      { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false, value: '' },
    ],
  }
  const posts: Array<{ path: string; body: Record<string, unknown> }> = []
  const callApi = async (path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
    if (path.endsWith('/impact')) throw Object.assign(new Error('not found'), { status: 404 })
    if (path === '/truyen-thong/theo-ho-so/pi-tt-unloaded') {
      throw new Error('temporary network failure')
    }
    if (init.method === 'POST') posts.push({ path, body: init.body ?? {} })
    return {}
  }
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
  await pick(page, 'f-decision', 'Duyệt')
  await page.press('Xác nhận')
  assert.equal(posts.length, 1)
  assert.equal(posts[0].path, '/tasks/task-tt-unloaded')
  assert.equal((posts[0].body.values as Record<string, unknown>).decision, 'duyet')
  assert.equal('phuongAnChon' in posts[0].body, false, 'must omit phuongAnChon until preview loads or user selects a variant')
  page.unmount()
})

test('duyet-truyen-thong review task preserves selectedVariant B across passkey step-up redirect', async () => {
  const { kc } = await import('../../../core/api.ts')
  const task = {
    ...taskDetail('task-1'),
    id: 'task-tt-passkey',
    processInstanceId: 'pi-tt-passkey',
    processKey: 'duyet-truyen-thong',
    process: 'Duyệt bài truyền thông',
    name: 'Trưởng phòng Marketing duyệt bài',
    needsPasskey: true,
    ai: null,
    rule: null,
    linked: [],
    form: [
      {
        id: 'decision',
        name: 'Quyết định',
        type: 'enum',
        writable: true,
        required: true,
        value: '',
        enumValues: [
          { id: 'duyet', name: 'Duyệt' },
          { id: 'tu-choi', name: 'Từ chối' },
        ],
      },
      { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false, value: '' },
    ],
  }

  const mem = new Map<string, string>()
  const fakeStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v) },
    removeItem: (k: string) => { mem.delete(k) },
  } as unknown as Storage
  const origStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const origLocationDesc = Object.getOwnPropertyDescriptor(globalThis, 'location')
  const origTokenParsed = kc.tokenParsed
  const origLogin = kc.login

  Object.defineProperty(globalThis, 'sessionStorage', { value: fakeStorage, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'location', { value: { href: 'https://app.local/#/viec/task-tt-passkey', origin: 'https://app.local' }, configurable: true, writable: true })

  let loginCalls = 0
  const posts: Array<{ path: string; body: Record<string, unknown> }> = []
  const callApi = async (path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
    if (path.endsWith('/impact')) throw Object.assign(new Error('not found'), { status: 404 })
    if (path === '/me/passkey') return { registered: true }
    if (path === '/truyen-thong/theo-ho-so/pi-tt-passkey') {
      return {
        bai: {
          id: 'bai-pk',
          phuong_an_chon: 'A',
          ban_a: 'Caption phương án A hợp lệ',
          ban_b: 'Caption phương án B hợp lệ',
          poster_key: null,
          poster_nguon: 'svg',
          poster_sha256: null,
          kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
          trang_thai: 'cho-duyet',
          che_do: 'sandbox',
          san_pham_snapshot: [],
          cap_nhat_luc: '2026-12-20T00:00:00Z',
        },
        cauHinh: { che_do: 'sandbox', page_name: 'Fanpage Thử' },
      }
    }
    if (init.method === 'POST') posts.push({ path, body: init.body ?? {} })
    return {}
  }

  try {
    // 1) Pre-step-up: user selects variant B and submits -> redirects to Keycloak after saving pending decision
    kc.tokenParsed = { sub: 'u-tp-1', acr: 'pw', auth_time: Math.floor(Date.now() / 1000) - 60 }
    kc.login = (async () => { loginCalls += 1 }) as typeof kc.login
    const before = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
    await before.click('fb-pick-b')
    await pick(before, 'f-decision', 'Duyệt')
    await before.press('Xác nhận')
    assert.equal(loginCalls, 1, 'should trigger passkey step-up login')
    assert.equal(posts.length, 0, 'must not POST before passkey step-up finishes')
    before.unmount()

    // 2) Return from Keycloak with fresh passkey token -> auto-submits with restored phuongAnChon: 'B'
    kc.tokenParsed = { sub: 'u-tp-1', acr: 'passkey', auth_time: Math.floor(Date.now() / 1000) }
    const after = await mountSfc('features/requests/TaskDetail.vue', { task, busy: '', callApi } as Parameters<typeof mountSfc>[1]) as MountedPage
    await after.settle()
    assert.equal(posts.length, 1, 'must auto-submit restored decision after passkey step-up')
    assert.equal(posts[0].path, '/tasks/task-tt-passkey')
    assert.equal(posts[0].body.phuongAnChon, 'B', 'must restore chosen variant B across passkey step-up')
    assert.equal((posts[0].body.values as Record<string, unknown>).decision, 'duyet')
    after.unmount()
  } finally {
    kc.tokenParsed = origTokenParsed
    kc.login = origLogin
    if (origStorageDesc) Object.defineProperty(globalThis, 'sessionStorage', origStorageDesc)
    else delete (globalThis as Record<string, unknown>).sessionStorage
    if (origLocationDesc) Object.defineProperty(globalThis, 'location', origLocationDesc)
    else delete (globalThis as Record<string, unknown>).location
  }
})
