// SPDX-License-Identifier: Apache-2.0
// One open step as the person on it works: what they read, which buttons they have, and what is sent.
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { impact, taskDetail } from '../../../../dev/fixtures.ts'
import { stepSamples } from '../../../../dev/steps.mock.ts'
import { forgetForms } from '../keep-forms.ts'
import { answersOf, closedStep, keepAnswers } from '../step-answers.ts'
import { done } from '../done.ts'
import { assistantHere } from '../../tro-ly/ask.ts'
import { apiError, noAnswer } from '../../../core/api-error.ts'
import { savePending } from '../step-up.ts'

beforeEach(() => { forgetForms(); done.value = null; closedStep.value = '' })

type Post = { path: string; values: Record<string, unknown>; daXem?: unknown; troLy?: unknown }
type Props = Record<string, unknown>
const failedRule = (task: ReturnType<typeof taskDetail>) => ({ ...task, rule: { ok: false, reasons: ['Số tiền vượt định mức còn lại của đơn vị'] } })
async function open(props: Props, answer: (path: string, opts?: { method?: string }) => unknown = () => ({})) {
  const posts: Post[] = []
  const page = await mountSfc('features/requests/TaskDetail.vue', { busy: '', impact: impact('task-tp1'), callApi: async (path: string, o: { method?: string; body?: Omit<Post, 'path'> } = {}) => {
    const found = await answer(path, o)
    if (o.method === 'POST' && !path.endsWith('/clarification')) posts.push({ path, ...o.body! })
    return found
  }, ...props } as Parameters<typeof mountSfc>[1]) as MountedPage
  await page.settle()
  const textOf = (n: MountedElement): string => n.text + n.children.map(textOf).join('')
  const sheet = () => page.find((p) => p.role === 'dialog')
  return Object.assign(page, {
    posts, sheet, said: () => { const s = sheet(); return s ? textOf(s) : '' },
    choose: async (id: string) => { await page.click('quyet-dinh-' + id); await page.settle() },
    write: async (id: string, text: string) => { (page.need('f-' + id).props['onUpdate:modelValue'] as (v: string) => void)(text); await page.settle() },
    send: async () => { (sheet()!.props.onSubmit as (e: object) => void)({ preventDefault() {} }); for (let i = 0; i < 4; i++) await page.settle() },
    buttons: () => { const out: string[] = []; const walk = (n: MountedElement) => { if (n.tag === 'button' && String(n.props.id).startsWith('quyet-dinh-')) out.push(textOf(n).trim()); n.children.forEach(walk) }; let top = page.need('case-details'); while (top.parent) top = top.parent; walk(top); return out },
  })
}

test('a step opened again names the files and captures to add again', async () => {
  const task = { ...taskDetail('task-1'), id: 'task-anh', mode: 'staff', form: [{ id: 'ghi', name: 'Ghi nhận', type: 'string', writable: true, value: '' }, { id: 'anh', name: 'Ảnh hiện trường', type: 'string', device: 'photo', writable: true, value: '' }] }
  keepAnswers(task as unknown as Parameters<typeof keepAnswers>[0], { ghi: 'Đã đo', anh: '["a/b.jpg"]' })
  const page = await mountSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' } as Parameters<typeof mountSfc>[1]) as MountedPage
  assert.equal(page.need('f-ghi').value, 'Đã đo')
  assert.match(page.text, /bạn cần thêm lại: Ảnh hiện trường\./)
  page.unmount()
  assert.deepEqual([...answersOf('task-anh')!.again], ['anh'], 'still named after leaving again')
})

test('the sheet of the approval says the gravest point again; refusing and asking do not', async () => {
  const page = await open({ task: failedRule(taskDetail('task-tp1')) })
  await page.choose('duyet')
  assert.match(page.said(), /Số tiền vượt định mức còn lại của đơn vị[\s\S]*Vì sao vẫn duyệt/)
  await page.press('Đóng')
  await page.choose('tu-choi')
  assert.equal(page.el('diem-nang-nhat'), null)
  page.unmount()
})

test('a review has one button for each decision, the refusal first and the main one last; nothing is sent by opening one', async () => {
  const page = await open({ task: taskDetail('task-tp1') })
  assert.deepEqual(page.buttons(), ['Từ chối', 'Yêu cầu bổ sung', 'Duyệt'])
  assert.equal(page.sheet(), null)
  await page.choose('duyet')
  assert.match(page.said(), /Tờ trình mua máy chiếu phòng B2\.04 · 12\.500\.000\sđ · Đỗ Minh Hải/, 'the case is named where it is decided')
  assert.match(page.said(), /Ý kiến \(không bắt buộc\)/)
  assert.match(page.said(), /không rút lại được/)
  assert.doesNotMatch(page.said(), /Vì sao vẫn duyệt/)
  assert.equal(page.posts.length, 0)
  await page.send()
  assert.deepEqual(page.posts.map((p) => [p.path, p.values.decision, p.values.comment]), [['/tasks/task-tp1', 'duyet', '']])
  assert.equal(done.value!.text, 'Đã duyệt “Tờ trình mua máy chiếu phòng B2.04”')
  page.unmount()
})

test('a refusal and a question need their own words; what was written for one is never sent with another', async () => {
  const page = await open({ task: taskDetail('task-tp1') })
  await page.choose('tu-choi')
  assert.match(page.said(), /Người gửi sẽ đọc lý do này/)
  await page.send()
  assert.equal(page.posts.length, 0)
  assert.match(page.said(), /Vui lòng điền/)
  await page.write('comment', 'Chưa cần mua')
  await page.press('Đóng')
  assert.equal(page.sheet(), null)
  assert.match(page.text, /Bạn đang viết dở: Từ chối\./)
  await page.choose('bo-sung')
  assert.equal(page.need('f-comment').value, '')
  await page.write('comment', 'Bạn gửi thêm báo giá')
  await page.send()
  assert.deepEqual(page.posts.map((p) => [p.values.decision, p.values.comment]), [['bo-sung', 'Bạn gửi thêm báo giá']])
  page.unmount()
})

test('what was written for each decision is there again after leaving the step', async () => {
  const first = await open({ task: taskDetail('task-tp1') })
  await first.choose('tu-choi')
  await first.write('comment', 'Chưa cần mua')
  first.unmount()
  const again = await open({ task: taskDetail('task-tp1') })
  await again.choose('duyet')
  assert.equal(again.need('f-comment').value, '')
  await again.press('Đóng')
  await again.choose('tu-choi')
  assert.equal(again.need('f-comment').value, 'Chưa cần mua')
  again.unmount()
})

test('approving a case that failed its rules needs a word on why, and only then', async () => {
  const page = await open({ task: failedRule(taskDetail('task-tp1')) })
  await page.choose('duyet')
  assert.match(page.said(), /Vì sao vẫn duyệt\?/)
  await page.send()
  assert.equal(page.posts.length, 0)
  await page.write('exceptionNote', 'Thiết bị hỏng giữa học kỳ')
  await page.press('Đóng')
  await page.choose('tu-choi')
  assert.doesNotMatch(page.said(), /Vì sao vẫn duyệt/)
  await page.write('comment', 'Chưa cần mua')
  await page.send()
  assert.equal(page.posts[0]!.values.exceptionNote || '', '', 'the note of an approval stays with it')
  page.unmount()
  const approve = await open({ task: failedRule(taskDetail('task-tp1')) })
  await approve.choose('duyet')
  await approve.write('exceptionNote', 'Thiết bị hỏng giữa học kỳ')
  await approve.send()
  assert.equal(approve.posts[0]!.values.exceptionNote, 'Thiết bị hỏng giữa học kỳ')
  approve.unmount()
})

test('a drafted question goes after what the reviewer wrote, and drafting again replaces only the draft', async () => {
  const drafts = ['Bổ sung báo giá.', 'Bổ sung hợp đồng.']
  const page = await open({ task: taskDetail('task-tp1') }, (path) => (path.endsWith('/clarification') ? { comment: drafts.shift() } : {}))
  await page.choose('bo-sung')
  await page.write('comment', 'Tôi đã gọi điện.')
  await page.click('soan-giup')
  await page.settle()
  assert.equal(page.need('f-comment').value, 'Tôi đã gọi điện.\nBổ sung báo giá.')
  await page.click('soan-giup')
  await page.settle()
  assert.equal(page.need('f-comment').value, 'Tôi đã gọi điện.\nBổ sung hợp đồng.')
  page.unmount()
})

test('without a model the review offers no drafted question and says nothing of AI', async () => {
  const { config } = await import('../../../core/terms.ts')
  const before = config.value
  config.value = { ...before, ai: false }
  try {
    const page = await open({ task: { ...taskDetail('task-tp1'), ai: { verdict: 'hop-le', review: 'Đủ điều kiện theo quy tắc của quy trình.', by: 'luat' } }, presentation: 'dialog' })
    await page.choose('bo-sung')
    assert.doesNotMatch(page.text, /\bAI\b|trợ lý/i)
    assert.equal(page.el('soan-giup'), null)
    page.unmount()
  } finally { config.value = before }
})

test('a decision the assistant filled opens its sheet with the text, waits for the person, and carries its mark only while it is that one', async () => {
  const { dien } = await import('../../tro-ly/lam-giup.ts')
  const troLy = { viec: 'soan-y-kien', cau: 'trả lại, thiếu báo giá' }
  for (const other of [false, true]) {
    forgetForms()
    dien.value = { taskId: 'task-tp1', decision: 'bo-sung', comment: 'Đề nghị bổ sung báo giá.', troLy, at: 1 }
    const page = await open({ task: taskDetail('task-tp1') })
    assert.equal(dien.value, null, 'taken once')
    assert.ok(page.el('tro-ly-da-dien'))
    assert.equal(page.need('f-comment').value, 'Đề nghị bổ sung báo giá.')
    assert.equal(page.posts.length, 0)
    if (other) { await page.press('Đóng'); await page.choose('duyet') }
    await page.send()
    assert.deepEqual([page.posts[0]!.values.decision, page.posts[0]!.troLy], other ? ['duyet', undefined] : ['bo-sung', troLy])
    page.unmount()
  }
  // A fill meant for another task is left for it.
  dien.value = { taskId: 'khac', decision: 'tu-choi', comment: 'x', troLy, at: 2 }
  const page = await open({ task: taskDetail('task-tp1') })
  assert.equal(page.sheet(), null)
  assert.equal(dien.value!.taskId, 'khac')
  dien.value = null
  page.unmount()
})

test('a decision names the impact that was on the screen, or says there was none yet', async () => {
  const seen = async (answer: () => unknown) => {
    forgetForms()
    const page = await open({ task: taskDetail('task-tp1'), impact: undefined }, (path) => (path.endsWith('/impact') ? answer() : path.endsWith('/tuong-tu') ? { items: [], search: 'off' } : {}))
    await page.choose('duyet')
    await page.send()
    page.unmount()
    return page.posts[0]!
  }
  assert.deepEqual((await seen(() => impact('task-tp1'))).daXem, { tacDong: impact('task-tp1').dau })
  assert.deepEqual((await seen(() => new Promise(() => {}))).daXem, { tacDong: null }, 'still working it out')
  assert.deepEqual((await seen(() => { throw apiError(503, { message: 'Chưa tính được tác động' }) })).daXem, { tacDong: null }, 'it failed')
  assert.equal('daXem' in await seen(() => { throw apiError(404, { message: 'x' }) }), false, 'a process without an impact')
})

test('back from the fingerprint, the decision the person took is sent by itself', async () => {
  const held = new Map<string, string>(), before = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => held.set(k, v), removeItem: (k: string) => held.delete(k) } })
  const { kc } = await import('../../../core/api.ts')
  kc.tokenParsed = { sub: 'u1', acr: 'passkey', auth_time: Date.now() / 1000 }
  savePending(globalThis.sessionStorage, { taskId: 'task-tp1', sub: 'u1', decision: 'tu-choi', comment: 'Chưa cần mua', values: { decision: 'tu-choi', comment: 'Chưa cần mua' } })
  try {
    const page = await open({ task: { ...taskDetail('task-tp1'), needsPasskey: true } })
    for (let i = 0; i < 4; i++) await page.settle()
    assert.deepEqual(page.posts.map((p) => [p.path, p.values.decision, p.values.comment]), [['/tasks/task-tp1', 'tu-choi', 'Chưa cần mua']])
    page.unmount()
  } finally {
    kc.tokenParsed = undefined
    if (before) Object.defineProperty(globalThis, 'sessionStorage', before)
    else delete (globalThis as { sessionStorage?: unknown }).sessionStorage
  }
})

test('the figures stand while a model writes; its sentence comes after them', async () => {
  const page = await open({ task: taskDetail('task-tp1'), impact: undefined }, (path) => (path.endsWith('/impact') ? { ...impact('task-tp1'), dangViet: true } : path.endsWith('/impact/tom-tat') ? { dau: impact('task-tp1').dau, summary: { text: 'Câu của AI.', by: 'ai' } } : { items: [], search: 'off' }))
  assert.match(page.text, /sẽ dùng 62% nếu duyệt: từ 18,5 tr lên 31 tr trên 50 tr/)
  assert.match(page.text, /Câu của AI\./)
  page.unmount()
})

test('the review page leads with what to look at, and marks the places the assistant can point at', async () => {
  const html = await renderSfc('features/requests/TaskDetail.vue', { task: failedRule(taskDetail('task-tp1')), impact: impact('task-tp1'), busy: '', callApi: async () => ({}) })
  assert.ok(html.indexOf('Cần xem trước khi quyết định') < html.indexOf('id="case-details"'))
  for (const id of ['case-details', 'goi-y-tro-ly', 'chuoi-budget.usage', 'kiem-tra-luat', 'mo-yeu-to-khac']) assert.match(html, new RegExp(`id="${id}"`), id)
  assert.match(html, /Không đạt quy tắc của quy trình/)
})

test('a purchase without its quotation says so above the decision and in the content, and an empty field leaves no label with nothing under it', async () => {
  const page = await open({ task: taskDetail('task-tp3'), impact: impact('task-tp3') })
  const text = page.text, at = (s: string) => { const i = text.indexOf(s); assert.ok(i >= 0, s); return i }
  assert.ok(at('chưa gửi kèm: Báo giá.') < at('Nội dung đề nghị'))
  assert.ok(at('Nội dung đề nghị') < at('Chưa có: Thuyết minh, Báo giá.'))
  assert.equal(text.match(/Thuyết minh/g)!.length, 2)
  page.unmount()
})

test('"Hỏi thêm" is offered only where there is an assistant to open', async () => {
  const html = () => renderSfc('features/requests/TaskDetail.vue', { task: taskDetail('task-tp1'), impact: impact('task-tp1'), busy: '', callApi: async () => ({}) })
  assert.doesNotMatch(await html(), /Hỏi thêm/)
  assistantHere.value = true
  try { assert.match(await html(), /Hỏi thêm về hồ sơ này/) } finally { assistantHere.value = false }
})

test('text that an AI outside wrote says that the case left the server', async () => {
  const task = (ai: object) => ({ ...taskDetail('task-1'), rule: null, ai: { review: 'Xem lại đơn giá.', by: 'ai', ...ai } })
  for (const verdict of ['can-luu-y', 'hop-le']) {
    assert.match(await renderSfc('features/requests/TaskDetail.vue', { task: task({ verdict, aiNgoai: true }), busy: '' }), /Dùng AI ngoài/, verdict)
    assert.doesNotMatch(await renderSfc('features/requests/TaskDetail.vue', { task: task({ verdict }), busy: '' }), /Dùng AI ngoài/, verdict)
  }
})

test('approving says in its sheet what it changes in the data of a department', async () => {
  const page = await open({ task: { ...taskDetail('task-tp1'), ghi: [{ nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', thaoTac: 'them' }, { nguon: 'Đối tượng thanh toán', phongBan: 'Phòng Kế toán', thaoTac: 'sua' }] } })
  await page.choose('duyet')
  assert.match(page.said(), /Duyệt xong, hồ sơ sẽ thêm một dòng vào dữ liệu Nhà cung cấp của Phòng Mua hàng\./)
  assert.match(page.said(), /Duyệt xong, hồ sơ sẽ sửa một dòng trong dữ liệu Đối tượng thanh toán của Phòng Kế toán\./)
  await page.press('Đóng')
  await page.choose('tu-choi')
  assert.doesNotMatch(page.said(), /Duyệt xong/)
  page.unmount()
})

const sendSheet = async (page: MountedPage) => { (page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: object) => void)({ preventDefault() {} }); for (let i = 0; i < 4; i++) await page.settle() }
const kind = (id: string) => { const s = stepSamples().find((x) => x.row.id === id)!; return { task: s.detail, impact: undefined, proposal: s.proposal } }
const asSample = (id: string) => { const { proposal, ...props } = kind(id); return open(props, (path) => (path.endsWith('/lien-thong') ? proposal : {})) }

test('more than three choices: two buttons and the rest behind "Quyết định khác"; a field of the step is asked before the sheet opens', async () => {
  const page = await asSample('task-mau-nhieu')
  assert.deepEqual(page.buttons(), ['Quyết định khác', 'Yêu cầu bổ sung', 'Duyệt'])
  await page.choose('duyet')
  assert.equal(page.sheet(), null, 'the number of the decision is missing')
  assert.match(page.text, /Vui lòng/)
  await page.write('soQuyetDinh', 'QĐ-12')
  await page.click('quyet-dinh-khac')
  assert.match(page.said(), /Từ chối[\s\S]*Chuyển hội đồng xét[\s\S]*Tạm hoãn đến kỳ sau/)
  await page.choose('tam-hoan')
  assert.match(page.said(), /Tạm hoãn đến kỳ sau/)
  await page.send()
  assert.deepEqual([page.posts[0]!.values.decision, page.posts[0]!.values.soQuyetDinh], ['tam-hoan', 'QĐ-12'])
  page.unmount()
})

test('a step with one possible answer is sent by its one button', async () => {
  const { proposal, ...props } = kind('task-mau-mot')
  const posts: unknown[] = []
  const page = await mountSfc('features/requests/TaskDetail.vue', { ...props, busy: '', callApi: async (path: string, o: { method?: string; body?: { values: unknown } } = {}) => { if (o.method === 'POST') posts.push(o.body!.values); return path.endsWith('/lien-thong') ? proposal : {} } } as Parameters<typeof mountSfc>[1]) as MountedPage
  await page.settle()
  await page.press('Tôi đã sửa xong')
  for (let i = 0; i < 4; i++) await page.settle()
  assert.deepEqual(posts, [{ decision: 'da-sua' }])
  page.unmount()
})

test('a confirmation asks for the choice it is about, on the page, before its answer can be given', async () => {
  const { proposal, ...props } = kind('task-mau-gop')
  const posts: unknown[] = []
  const page = await mountSfc('features/requests/TaskDetail.vue', { ...props, busy: '', callApi: async (path: string, o: { method?: string; body?: { values: unknown } } = {}) => { if (o.method === 'POST') posts.push(o.body!.values); return path.endsWith('/lien-thong') ? proposal : {} } } as Parameters<typeof mountSfc>[1]) as MountedPage
  await page.settle()
  assert.doesNotMatch(page.text, /undefined|Ảnh hưởng|Cần xem trước/)
  assert.equal(page.el('f-ungVien'), null, 'the page offers the candidates, not a text box')
  await page.click('quyet-dinh-dong-y')
  assert.match(page.text, /Hãy chọn đúng nhà cung cấp trước\./)
  assert.deepEqual(posts, [])
  const radio = page.find((p) => p.type === 'radio' && p.value === 'Vendor:mst:9900100001')!
  ;(radio.props.onChange as (e: object) => void)({ target: radio })
  await page.settle()
  assert.doesNotMatch(page.text, /Hãy chọn đúng nhà cung cấp trước\./)
  await page.click('quyet-dinh-dong-y')
  await sendSheet(page)
  assert.deepEqual(posts, [{ decision: 'dong-y', ungVien: 'Vendor:mst:9900100001' }])
  page.unmount()
})

test('a change of data that is agreed to offers to let the next ones through; one that is not needs a reason', async () => {
  const { proposal, ...props } = kind('task-mau-phieu')
  const start = async () => {
    const page = await mountSfc('features/requests/TaskDetail.vue', { ...props, busy: '', callApi: async (path: string) => (path.endsWith('/lien-thong') ? proposal : {}) } as Parameters<typeof mountSfc>[1]) as MountedPage
    await page.settle()
    return page
  }
  const page = await start()
  await page.click('quyet-dinh-ap-dung')
  await sendSheet(page)
  assert.deepEqual(done.value!.applyNow, { view: 'ngoai_van_phong_pham', ticket: 44 })
  assert.match(`${done.value!.text} ${done.value!.detail}`, /dữ liệu chưa đổi.*Bạn cần tự sửa trong tệp “Văn phòng phẩm”/, 'the answer says who corrects it (D75)')
  page.unmount()
  done.value = null
  const no = await start()
  await no.click('quyet-dinh-tu-choi')
  assert.match(no.text, /Lý do không đồng ý/)
  assert.equal(done.value, null)
  no.unmount()
})

test('a reviewer who sent the case reads who decides it, and has no button and no form', async () => {
  const page = await open({ task: { ...taskDetail('task-1'), ownRequest: true, ownRequestNote: 'Người khác trong nhóm sẽ duyệt.' } })
  assert.match(page.text, /người gửi hồ sơ này nên không tự duyệt được\. Người khác trong nhóm sẽ duyệt\./)
  assert.deepEqual(page.buttons(), [])
  page.unmount()
})

test('the sender of a supplement reads the question first, sees no check, and is asked once when nothing was changed', async () => {
  const page = await open({ task: taskDetail('task-supp'), impact: undefined, busy: '' })
  assert.ok(page.text.indexOf('Bạn ghi rõ phường cư trú hiện tại.') < page.text.indexOf('Nội dung cần bổ sung'))
  assert.doesNotMatch(page.text, /trợ lý AI|Kiểm tra tự động|Cần xem trước/)
  const press = async () => { const form = page.find((p) => !!p.novalidate || p.novalidate === '')!; (form.props.onSubmit as (e: object) => void)({ preventDefault() {} }); await page.settle() }
  await press()
  assert.equal(page.posts.length, 0)
  assert.match(page.text, /Bạn chưa sửa mục nào/)
  await page.press('Vẫn gửi')
  for (let i = 0; i < 4; i++) await page.settle()
  assert.equal(page.posts.length, 1)
  assert.match(done.value!.text, /^Đã gửi bổ sung “/)
  page.unmount()
})

test('a staff step starts with what to fill in, has one button, and no decision', async () => {
  const task = { ...taskDetail('task-tp1'), mode: 'staff', form: [{ id: 'ghiChuPhong', name: 'Ghi chú của phòng', type: 'string', writable: true, value: '' }] }
  const html = await renderSfc('features/requests/TaskDetail.vue', { task, impact: impact('task-tp1'), busy: '' })
  assert.match(html, />Hoàn thành</)
  assert.doesNotMatch(html, /quyet-dinh-/)
  const cls = html.match(/<section id="case-details"[^>]*class="([^"]*)"|<section[^>]*class="([^"]*)"[^>]*id="case-details"/)!
  assert.match(cls[1] ?? cls[2]!, /order-last/)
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

test('a lost answer is told in the open sheet, and nothing can be sent again before asking', async () => {
  let lost = true
  const page = await open({ task: taskDetail('task-tp1') }, (path, o) => { if (o?.method === 'POST' && lost) throw noAnswer(true); return path === '/tasks/task-tp1' ? taskDetail('task-tp1') : {} })
  await page.choose('duyet')
  await page.send()
  assert.match(page.said(), /Chưa rõ lần gửi vừa rồi đã được nhận chưa/)
  assert.equal(page.need('gui-quyet-dinh').props.disabled, true)
  lost = false
  await page.press('Kiểm tra lại')
  await page.settle()
  assert.match(page.said(), /Bước này vẫn đang chờ bạn/)
  await page.send()
  assert.equal(page.posts.length, 1)
  page.unmount()
})

test('a decision on a request its sender just took back says so, and what was typed is not called received', async () => {
  for (const status of [404, 409]) {
    let back = 0
    const page = await open({ task: taskDetail('task-tp1'), onBack: () => { back++ } }, (_, o) => { if (o?.method === 'POST') throw apiError(status, { code: 'CASE_WITHDRAWN', message: 'Người gửi đã rút lại hồ sơ này nên không cần xử lý nữa.' }); return {} })
    await page.choose('duyet')
    await page.send()
    assert.equal(back, 1)
    assert.match(closedStep.value!, /^Người gửi đã rút lại hồ sơ này nên bước “.+” không cần xử lý nữa\.$/)
    page.unmount()
  }
})

test('a reminder stands at the top of the task', async () => {
  const open = async (id: string) => await mountSfc('features/requests/TaskDetail.vue', { task: taskDetail(id), impact: impact(id), busy: '', callApi: async () => ({ items: [] }) } as Parameters<typeof mountSfc>[1]) as MountedPage
  const page = await open('task-tp3')
  assert.ok(page.el('nhac-viec'))
  assert.match(page.text, /^\s*Ban Giám đốc nhắc lúc \d\d:\d\d.*Việc này đã quá hạn\./)
  assert.equal((await open('task-tp1')).el('nhac-viec'), null)
})
