// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RUN } from '../../../core/run.ts'
import { apiError } from '../../../core/api-error.ts'
import { parseRoute } from '../../../core/router.ts'
import { toasts } from '../../../ui/toast.ts'
import { sendAgain, startFrom } from '../start.ts'
import { justSent } from '../state.ts'

const field = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, type: 'string', required: false, readable: true, writable: true, ...over })
const FIELDS = [field('title', 'Tên'), field('ma', 'Mã khách'), field('hoTen', 'Họ tên'), field('loai', 'Loại', { type: 'enum', enumValues: [{ id: 'k1', name: 'Mới' }, { id: 'k2', name: 'Cũ' }] })]
const BOOK = { register: 'so-1', code: 'ma', fields: ['hoTen', 'loai'] }
type Body = { processId: string; code?: string; requestId?: string; values?: Record<string, unknown>; fields?: Record<string, unknown>; rulesOnly?: boolean }
type Reply = (path: string, body: Body) => unknown
// Each test uses its own process key: an unfinished form is kept for the whole browser tab.
async function open(key: string, reply: Reply = () => ({}), props: Record<string, unknown> = {}) {
  const sent: { path: string; body: Body }[] = [], checks: Body[] = []
  const went: string[] = []
  const typed: Record<string, string>[] = []
  const process = { id: key + ':1', key, name: 'Xuất kho', fields: FIELDS, steps: [], starters: [], description: '', department: '', document: null, congKhai: null }
  const mount = async () => {
    const m = await mountSfc('features/requests/NewRequest.vue', { processKey: key, processes: [process], loaded: true, busy: '', onValues: (v: Record<string, string>) => { typed.push(v) },
      callApi: async (path: string, o?: { body?: Body }) => { if (path === '/agent/preflight') { checks.push(structuredClone(o?.body) as Body); return reply(path, o?.body as Body) } sent.push({ path, body: structuredClone(o?.body) as Body }); return reply(path, o?.body as Body) }, ...props,
      provide: { [NAVIGATE]: (name: string, params = {}) => { went.push(name + ' ' + JSON.stringify(params)) }, [REFRESH]: async () => {}, [RUN]: async (_: string, fn: () => unknown) => { try { await fn() } catch { /* App.vue shows it */ } } } })
    await m.settle()
    return m
  }
  return { mount, process, sent, checks, went, typed }
}
type Page = Awaited<ReturnType<Awaited<ReturnType<typeof open>>['mount']>>
async function type(m: Page, id: string, value: string) {
  const el = m.need('f-' + id)
  el.value = value
  ;(el.props['onUpdate:modelValue'] as (v: string) => void)(value)
  await m.settle()
}
async function leave(m: Page, id: string) {
  const box = m.find((p) => p['data-field'] === id)!
  ;(box.props.onFocusout as () => void)()
  for (let i = 0; i < 4; i++) await m.settle()
}

test('an unfinished form is there again after leaving, and sending it again after a lost answer repeats the same request', async () => {
  let fail = true
  const { mount, sent } = await open('giu', (path) => { if (path === '/requests' && fail) throw apiError(502, { code: 'start-uncertain', message: 'Chưa rõ' }); return {} })
  const first = await mount()
  await type(first, 'hoTen', 'Lê An')
  await first.press('Gửi đề nghị')
  first.unmount()
  const again = await mount()
  assert.equal(again.need('f-hoTen').value, 'Lê An')
  fail = false
  await again.press('Gửi đề nghị')
  await again.settle()
  assert.match(sent[0]!.body.requestId!, /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  assert.equal(sent[1]!.body.requestId, sent[0]!.body.requestId)
  assert.ok(!again.need('f-hoTen').value, 'a form that was sent starts empty')
  await again.press('Gửi đề nghị')
  assert.notEqual(sent[2]!.body.requestId, sent[0]!.body.requestId)
  again.unmount()
})

test('only a refusal about an earlier try offers to check that try', async () => {
  let code = 'record-conflict'
  const { mount } = await open('da-nhan', (path) => { if (path === '/requests' && code) throw apiError(409, { code, message: 'Đã nhận' }); return {} })
  const m = await mount()
  const offered = () => m.text.includes('Kiểm tra lại')
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.ok(offered())
  code = 'record-full'
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.ok(!offered())
  m.unmount()
})

test('a form started from a record names it, stays editable, sends only its own fields and leads back', async () => {
  const { mount, process, sent, went } = await open('tu-ho-so')
  startFrom(process, { id: '7', title: 'Lô 7', values: { kh: 'Lê An', nhom: 'Cũ' } }, { hoTen: 'kh', loai: 'nhom' }, {}, parseRoute('#/ung-dung/nhap/ho-so/7'))
  const m = await mount()
  assert.ok(m.text.includes('Lô 7') && m.text.includes('Họ tên, Loại'))
  await type(m, 'hoTen', 'Lê Bình')
  await m.press('Quay lại')
  assert.deepEqual(went, ['appCase {"key":"nhap","id":"7"}'])
  await m.press('Gửi đề nghị')
  assert.deepEqual(sent.at(-1)!.body.values, { hoTen: 'Lê Bình', loai: 'k2' })
  m.unmount()
})

test('what is typed is told as it changes, for the page around the form', async () => {
  const { mount, typed } = await open('dang-go')
  const m = await mount()
  await type(m, 'hoTen', 'Lê')
  assert.equal(typed.at(-1)!.hoTen, 'Lê')
  m.unmount()
})

test('leaving the code field shows rows the register already has; one fills the form, or the person goes on', async () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({ code: 'KH-0' + (i + 1), fields: { hoTen: 'Người ' + (i + 1), loai: 'k2' } }))
  const { mount, sent, typed } = await open('so', (path) => path.endsWith('/match') ? rows : {}, { record: BOOK })
  const m = await mount()
  await leave(m, 'ma')
  assert.equal(sent.length, 0, 'nothing to ask about an empty code')
  await type(m, 'hoTen', 'Người')
  await type(m, 'ma', 'kh1')
  await leave(m, 'hoTen')
  assert.equal(sent.length, 0)
  await leave(m, 'ma')
  assert.deepEqual(sent[0], { path: '/registers/so-1/match', body: { processId: 'so:1', code: 'kh1', fields: { hoTen: 'Người' } } })
  assert.ok(m.text.includes('Đã có trong sổ') && m.text.includes('KH-05') && m.text.includes('Cũ') && !m.text.includes('KH-06'))
  await leave(m, 'ma')
  assert.equal(sent.length, 1, 'the same code is asked once')
  const row = m.find((p) => p['data-match'] === 'KH-02')!
  ;(row.props.onClick as () => void)()
  await m.settle()
  assert.deepEqual(typed.at(-1), { hoTen: 'Người 2', ma: 'KH-02', loai: 'k2' })
  assert.ok(!m.text.includes('Đã có trong sổ'))
  await type(m, 'ma', 'kh3')
  await leave(m, 'ma')
  await m.press('Đây là dòng mới')
  assert.equal(m.need('f-ma').value, 'kh3')
  assert.ok(!m.text.includes('Đã có trong sổ'))
  m.unmount()
})

test('a refused or unanswered look-up says nothing and never stops the form from being sent; a late answer is dropped', async () => {
  let answer = (_: unknown) => {}
  const { mount, sent } = await open('so-cham', (path) => { if (!path.endsWith('/match')) return {}; if (sent.length === 1) throw apiError(403, null); return new Promise((r) => { answer = r }) }, { record: BOOK })
  const m = await mount()
  await type(m, 'ma', 'a')
  await leave(m, 'ma')
  assert.ok(!m.text.includes('Đã có trong sổ'))
  await type(m, 'ma', 'b')
  await leave(m, 'ma')
  await m.press('Gửi đề nghị')
  assert.equal(sent.at(-1)!.path, '/requests')
  answer([{ code: 'B', fields: {} }])
  await m.settle()
  assert.ok(!m.text.includes('Đã có trong sổ'))
  m.unmount()
})

test('after sending the person stands on the page of the request; one that went back to its work list keeps the way there', async () => {
  const made = (path: string) => path === '/requests' ? { process_instance_id: 'pi-9' } : null
  const plain = await open('den-trang', made)
  const m = await plain.mount()
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.deepEqual(plain.went, ['track {"id":"pi-9"}'])
  assert.equal(justSent.value, 'pi-9')
  m.unmount()
  const app = await open('trong-app', made, { subject: 'Đơn nghỉ' })
  const own = await app.mount()
  await own.press('Gửi')
  await own.settle()
  assert.deepEqual(app.went, ['track {"id":"pi-9"}'], 'the application opens it as one of its own cases')
  own.unmount()
})

const UNMET = { missing: [], rule: { ok: false, reasons: ['Đã hết hạn mức học kỳ này'] }, ai: null, verdict: 'khong-du-dieu-kien', review: '', by: 'luat', nextSteps: ['Hãy liên hệ phòng.'] }
test('conditions that are not met are said before sending: correct them, or send anyway', async () => {
  const { mount, sent, checks } = await open('dieu-kien', (path) => path === '/agent/preflight' ? UNMET : {})
  const m = await mount()
  await type(m, 'hoTen', 'Lê An')
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.deepEqual([sent.length, checks.length, checks[0]!.rulesOnly], [0, 1, true])
  assert.match(m.text, /Đã hết hạn mức học kỳ này[\s\S]*Hãy liên hệ phòng/)
  await m.press('Sửa lại')
  assert.match(m.text, /Đã hết hạn mức/, 'a reason about no field of the form has no other place')
  assert.equal(m.focused, 'f-title')
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.equal(checks.length, 2)
  await m.press('Vẫn gửi')
  await m.settle()
  assert.deepEqual([checks.length, sent.length, sent[0]!.body.values], [2, 1, { hoTen: 'Lê An' }])
  m.unmount()
})

test('correcting leads to the field the reason is about, and the reason stands there until its value changes', async () => {
  const { mount, sent } = await open('sua-dung-cho', (path) => path === '/agent/preflight' ? { ...UNMET, about: { [UNMET.rule.reasons[0]!]: 'hoTen' } } : {})
  const m = await mount()
  await type(m, 'hoTen', 'Lê An')
  await m.press('Gửi đề nghị')
  await m.settle()
  await m.press('Sửa lại')
  await m.settle()
  assert.equal(m.focused, 'f-hoTen')
  assert.doesNotMatch(m.text, /Chưa gửi: nội dung này chưa đạt/)
  assert.match(m.text, /Đã hết hạn mức học kỳ này/)
  await type(m, 'ma', 'KH-1')
  assert.match(m.text, /Đã hết hạn mức học kỳ này/, 'another field changed')
  await type(m, 'hoTen', 'Lê Bình')
  assert.doesNotMatch(m.text, /Đã hết hạn mức/)
  assert.equal(sent.length, 0)
  m.unmount()
})

test('a form made from an earlier request says that its file is the old one, until it is changed', async () => {
  const { mount, process } = await open('tep-cu')
  process.fields = [...FIELDS, field('attachment', 'Báo giá')]
  sendAgain(process, { id: 'pi-1', title: 'Mua 5 máy', form: { definition: process.id, fields: process.fields.map(({ id, name, type }) => ({ id, name, type })), values: { hoTen: 'Lê An', attachment: 'k/bao-gia.pdf' }, again: [] } }, parseRoute('#/de-nghi/pi-1'))
  const m = await mount()
  assert.match(m.text, /bao-gia\.pdf[\s\S]*Tệp của đề nghị cũ\. Đổi tệp nếu/)
  await m.press('Xóa tệp')
  assert.doesNotMatch(m.text, /Tệp của đề nghị cũ/)
  m.unmount()
})

test('a request only its sender could approve is not sent, and sending anyway is not offered', async () => {
  const { mount, sent } = await open('mot-minh', (path) => path === '/agent/preflight' ? { ...UNMET, blocked: 'Chưa gửi được: chỉ có bạn duyệt được.' } : {})
  const m = await mount()
  await type(m, 'hoTen', 'Lê An')
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.match(m.text, /chỉ có bạn duyệt được/)
  assert.doesNotMatch(m.text, /Vẫn gửi/)
  assert.equal(sent.length, 0)
  assert.equal(m.need('f-hoTen').value, 'Lê An')
  m.unmount()
})

test('a check that cannot answer stops nobody, and a try that was already sent is not checked again', async () => {
  let lost = true
  const { mount, sent, checks } = await open('kiem-tra-hong', (path) => { if (path === '/agent/preflight') throw apiError(429, { message: 'Quá nhiều lần' }); if (path === '/requests' && lost) throw apiError(502, { code: 'start-uncertain', message: 'Chưa rõ' }); return {} })
  const m = await mount()
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.deepEqual([checks.length, sent.length], [1, 1])
  assert.doesNotMatch(m.text, /Quá nhiều lần/)
  lost = false
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.deepEqual([checks.length, sent.length], [1, 2])
  m.unmount()
})

test('an empty form names every box, sends nothing and asks nobody', async () => {
  const { mount, sent, checks, process } = await open('trong')
  process.fields = [field('ten', 'Tên', { required: true }), field('loai', 'Loại giấy', { type: 'enum', required: true, enumValues: [{ id: 'a', name: 'A' }] })]
  const m = await mount()
  await m.press('Gửi đề nghị')
  await m.settle()
  assert.match(m.text, /Vui lòng điền tên\./)
  assert.match(m.text, /Hãy chọn loại giấy\./)
  assert.match(m.text, /Còn 2 mục cần điền hoặc sửa/)
  assert.equal(m.focused, 'f-ten')
  assert.deepEqual([sent.length, checks.length], [0, 0])
  m.unmount()
})

test('before sending the form says which requests go to a higher level, by the rule and without a figure', async () => {
  const { mount, process } = await open('len-cap')
  const review = (id: string, who: string, when?: string) => ({ id, name: id, state: 'maybe', who, review: true, ...(when && { when }) })
  Object.assign(process, { document: 'Phiếu', steps: [review('a', 'Trưởng đơn vị của bạn'), review('b', 'Ban Giám đốc', 'khi vượt phần ngân sách còn lại của đơn vị')] })
  const m = await mount()
  assert.match(m.text, /bạn nhận Phiếu\. Ban Giám đốc duyệt khi vượt phần ngân sách còn lại của đơn vị\. Bạn không cần làm gì thêm\./)
  m.unmount()
})

test('what approvers often ask stands at its own field', async () => {
  const m = await mountSfc('features/requests/Fields.vue', { fields: FIELDS, modelValue: {}, asked: { ma: 'Người duyệt hay hỏi mục này.' } })
  assert.match(m.text, /Mã khách[\s\S]*Người duyệt hay hỏi mục này\.[\s\S]*Họ tên/)
  assert.equal(m.text.split('hay hỏi').length, 2)
  m.unmount()
})

test('inside an application the form speaks of its own work', async () => {
  const { mount } = await open('loi-rieng', () => ({}), { subject: 'Đơn nghỉ' })
  const m = await mount()
  assert.ok(!m.text.includes('Gửi đề nghị'))
  await type(m, 'title', 'Việc nhà')
  await m.press('Gửi')
  await m.settle()
  assert.deepEqual([toasts.at(-1)!.title, toasts.at(-1)!.message], ['Đã gửi đơn nghỉ “Việc nhà”', 'Bạn theo dõi ở danh sách.'])
  m.unmount()
})

const SUPPLIERS = [field('title', 'Nội dung'), field('soTien', 'Số tiền (đồng)', { type: 'long' }), field('mstNcc', 'Nhà cung cấp', { supplier: { department: 'Phòng Mua hàng', nameField: 'tenNcc' } }), field('tenNcc', 'Tên nhà cung cấp')]
const NOT_LISTED = 'Nhà cung cấp chưa có trong danh sách', BUDGET = 'Đơn vị chưa có định mức'
async function purchase(key: string, reasons: string[], about: Record<string, string>) {
  const p = await open(key, (path) => path === '/agent/preflight' ? { missing: [], rule: { ok: !reasons.length, reasons }, nextSteps: [], about } : path === '/requests' ? { process_instance_id: 'p1' } : [])
  p.process.fields = SUPPLIERS as typeof p.process.fields
  const m = await p.mount()
  await type(m, 'title', 'Máy tính')
  return { ...p, m }
}

test('a purchase whose supplier is not in the list is sent without a warning about it; another reason is still said', async () => {
  const one = await purchase('mua-1', [NOT_LISTED], { [NOT_LISTED]: 'mstNcc' })
  await one.m.press('Gửi đề nghị')
  assert.equal(one.sent.length, 0)
  assert.match(one.m.text, /Chọn một nhà cung cấp trong danh sách, hoặc bấm “Chưa chọn, hoặc không thấy trong danh sách”/)
  await one.m.press('Chưa chọn, hoặc không thấy trong danh sách')
  await one.m.press('Gửi đề nghị')
  assert.equal(one.sent.length, 0, 'the approver needs a name')
  await type(one.m, 'tenNcc', 'Cửa hàng Minh')
  await one.m.press('Gửi đề nghị')
  assert.deepEqual(one.sent.at(-1)!.body.values, { title: 'Máy tính', mstNcc: '', tenNcc: 'Cửa hàng Minh' })
  one.m.unmount()

  const two = await purchase('mua-2', [BUDGET, NOT_LISTED], { [NOT_LISTED]: 'mstNcc' })
  await two.m.press('Chưa chọn, hoặc không thấy trong danh sách')
  await type(two.m, 'tenNcc', 'Cửa hàng Minh')
  await two.m.press('Gửi đề nghị')
  assert.equal(two.sent.length, 0)
  assert.match(two.m.text, new RegExp(BUDGET))
  assert.doesNotMatch(two.m.text, new RegExp(NOT_LISTED))
  two.m.unmount()
})

test('a process put into use a moment ago is looked for once more before the person is refused, and the way out is the general page', async () => {
  let asked = 0, arrive = () => {}
  const { mount, process } = await open('vua-dung', undefined, { processes: [] })
  const m = await mountSfc('features/requests/NewRequest.vue', { processKey: 'vua-dung', processes: [], loaded: true, busy: '',
    provide: { [NAVIGATE]: () => {}, [REFRESH]: () => { asked++; return new Promise<void>((r) => { arrive = r }) }, [RUN]: async (_: string, fn: () => unknown) => { await fn() } } } as Parameters<typeof mountSfc>[1])
  await m.settle()
  assert.equal(asked, 1)
  assert.doesNotMatch(m.text, /Bạn không gửi được/)
  await m.give({ processes: [process] })
  arrive()
  await m.settle()
  assert.ok(m.el('f-title'))
  m.unmount()
  const none = await mount()
  await none.settle()
  assert.match(none.text, /Bạn không gửi được/)
  assert.ok(none.find((p) => p.href === '#/quy-trinh'))
  none.unmount()
})
