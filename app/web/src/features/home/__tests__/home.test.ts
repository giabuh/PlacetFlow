// SPDX-License-Identifier: Apache-2.0
// Trang chính: what each kind of person finds first.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { reactive } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { applyConfig } from '../../../core/terms.ts'
import { drafts, newDraft } from '../../requests/start.ts'

const list = <T,>(value: T[], over: object = {}) => ({ value, loaded: true, failed: '', load: async () => {}, ...over })
const PROCESSES = [{ key: 'giay', name: 'Giấy xác nhận', description: 'Xin giấy vay vốn', department: 'CTSV', congKhai: null }, { key: 'nghi', name: 'Đơn nghỉ', description: '', department: '', congKhai: null }]
const REQUEST = { process_instance_id: 'pi-1', title: 'Giấy vay vốn', process: 'Giấy xác nhận', process_key: 'giay', created_at: '2026-12-20T02:00:00Z', status: 'Phòng CTSV duyệt', done: false, running: false, taskId: null }
const task = (id: string, over: object = {}) => ({ id, title: 'Tờ trình ' + id, name: 'Trưởng phòng duyệt', process: 'Tờ trình', mode: 'review', initiator: 'nv.an', createTime: new Date().toISOString(), ...over })
const app = (key: string, waiting = 0) => ({ key, name: 'Ứng dụng ' + key, subject: 'Phiếu', create: 'Tạo phiếu', palette: 'teal', waiting, canStart: true, manage: false })
const mount = (over: Record<string, unknown> = {}, context: object = {}) => mountSfc('features/home/Home.vue', { context: { roles: ['nhan-vien'], reviewer: false, ...context }, tasks: list([]), requests: list([]), processes: list(PROCESSES), apps: list([]), dues: list([]), told: list([]), ...over })
afterEach(() => drafts.clear())

test('a first visit asks what to send, with at most six choices that open their form', async () => {
  const page = await mount({ processes: list(Array.from({ length: 9 }, (_, i) => ({ ...PROCESSES[0], key: 'p' + i, name: 'Loại ' + i }))) })
  assert.match(page.text, /Bạn muốn gửi gì\?/)
  assert.ok(page.find((p) => p.href === '#/quy-trinh/p5'))
  assert.equal(page.find((p) => p.href === '#/quy-trinh/p6'), null)
  assert.match(page.text, /Xem tất cả 9 lựa chọn/)
})

test('a row says what is asked: what came back first, with the words of the reviewer, then the work of others', async () => {
  const page = await mount({ tasks: list([task('t1'), task('t2', { mode: 'supplement', title: 'Giấy vay vốn', question: 'Ghi rõ phường' })]), requests: list([{ ...REQUEST, taskId: 't2' }, { ...REQUEST, process_instance_id: 'pi-2', title: 'Đơn khác' }]) })
  assert.match(page.text, /Giấy vay vốn[\s\S]*Cần bạn bổ sung: Ghi rõ phường[\s\S]*Tờ trình t1[\s\S]*Trưởng phòng duyệt · Tờ trình · nv\.an gửi/)
  assert.equal(page.need('need-t2').props.href, '#/de-nghi/pi-1?tu=home', 'answered on the page of the request')
  assert.equal(page.need('need-t1').props.href, '#/viec/t1?tu=home')
  assert.match(page.text, /Đề nghị gần đây[\s\S]*Đơn khác/)
  assert.doesNotMatch(page.text, /Bạn muốn gửi gì/)
})

test('home warns of a case in the words of the list', async () => {
  const page = await mount({ tasks: list([task('t1', { aiVerdict: 'khong-du-dieu-kien', aiBy: 'luat', ruleWhy: 'Vượt định mức còn lại' }), task('t2', { impactWhy: 'Ngân sách 101% sau khoản này' })]) })
  assert.match(page.text, /Tờ trình t1[\s\S]*Không đủ điều kiện: Vượt định mức còn lại[\s\S]*Tờ trình t2[\s\S]*Ngân sách 101% sau khoản này/)
})

test('how long something waits reads as a length of time', async () => {
  const page = await mount({ tasks: list([task('t1', { createTime: new Date(Date.now() - 3 * 3600e3).toISOString() }), task('t2', { createTime: new Date(Date.now() - 24 * 3600e3).toISOString() })]) })
  assert.match(page.text, /Tờ trình t2[\s\S]*chờ 1 ngày[\s\S]*Tờ trình t1[\s\S]*chờ 3 giờ/, 'in the words and the order of Việc cần làm: the longest wait first')
})

test('a reminder stands under the work it is about', async () => {
  const page = await mount({ tasks: list([task('t1', { reminder: { by: 'Ban Giám đốc', at: '2020-01-02T06:58:00Z' } }), task('t2')]) })
  assert.match(page.need('nhac-t1').text + page.text, /Ban Giám đốc nhắc lúc 13:58 ngày 02\/01/)
  assert.equal(page.el('nhac-t2'), null)
})

test('five rows, then the way to all of them', async () => {
  const page = await mount({ tasks: list(Array.from({ length: 12 }, (_, i) => task('t' + i))) })
  assert.ok(page.el('need-t4') && !page.el('need-t5'))
  assert.match(page.text, /Xem tất cả 12 việc/)
})

test('a register row that is due waits in the same list, opens its row and is not hidden behind "nothing to do"', async () => {
  const due = { book: 'b1', name: 'Thiết bị', item: 'i1', code: 'TB-01', label: 'Máy in', due: '2020-01-20', recipient: 'ctsv' }
  const page = await mount({ dues: list([due]) })
  assert.match(page.text, /Máy in · TB-01[\s\S]*Đến hạn 20\/01\/2020, quá \d+ ngày · Sổ Thiết bị/)
  assert.ok(page.el('checked-i1') && page.find((p) => p.href === '#/so-du-lieu/b1/dong/i1'))
  assert.equal(page.el('needs-none'), null)
  assert.match(String(page.find((p) => /text-red-deep/.test(String(p.class)))?.text), /quá \d+ ngày/)
  const lost = await mount({ dues: list([], { loaded: false, failed: 'Mất kết nối' }) })
  assert.match(lost.text, /Chưa tải được các dòng đến hạn trong sổ dữ liệu: Mất kết nối/)
  assert.equal(lost.el('needs-none'), null)
})

test('a register row that is late stands above work that can wait; one that is only near stays below it', async () => {
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
  const due = (item: string, days: number) => ({ book: 'b1', name: 'Thiết bị', item, code: item, label: null, due: day(days), recipient: 'ctsv' })
  const page = await mount({ tasks: list([task('moi'), task('tre', { overdue: true, createTime: new Date(Date.now() - 5 * 864e5).toISOString() }), task('ve', { mode: 'supplement' })]), dues: list([due('BC-14', -14), due('HD-20', 20)]) })
  assert.match(page.text, /trình tre[\s\S]*BC-14[\s\S]*quá 1[45] ngày[\s\S]*trình ve[\s\S]*trình moi[\s\S]*HD-20[\s\S]*còn (19|20) ngày/)
})

test('a half-filled form leads back to where it was, and is let go only after a question', async () => {
  newDraft({ id: 'giay:1', key: 'giay', fields: [] })
  assert.doesNotMatch((await mount()).text, /điền dở/, 'nothing was typed')
  drafts.get('giay')!.values.note = 'Em ở phường 7'
  const page = await mount()
  assert.match(page.text, /Giấy xác nhận[\s\S]*đang điền dở/)
  assert.equal(page.need('draft-giay').props.href, '#/quy-trinh/giay')
  await page.press('Bỏ phần đang điền của Giấy xác nhận')
  assert.equal(drafts.size, 1)
  assert.match(page.text, /sẽ bị xóa/)
})

test('a list that did not load is never read as nothing to do; the others stay', async () => {
  const page = await mount({ tasks: list([], { loaded: false, failed: 'Mất kết nối' }), requests: list([REQUEST]), apps: list([app('kho', 2)], { failed: 'Mất kết nối' }) })
  assert.match(page.text, /Chưa tải được việc đang chờ bạn: Mất kết nối/)
  assert.doesNotMatch(page.text, /Không có việc nào/)
  assert.match(page.text, /Giấy vay vốn/)
  assert.match(page.text, /Chưa cập nhật được ứng dụng của bạn[\s\S]*Ứng dụng kho/)
  const waiting = await mount({ tasks: list([], { loaded: false }), requests: list([], { loaded: false }) })
  assert.doesNotMatch(waiting.text, /Không có việc nào|Bạn muốn gửi gì/)
})

test('applications with waiting work come first; eight tiles, then all of them', async () => {
  const page = await mount({ apps: list([...Array.from({ length: 15 }, (_, i) => app('a' + String(i).padStart(2, '0'))), app('gap', 4)]) })
  assert.ok(page.el('app-gap') && page.el('app-a06') && !page.el('app-a07'))
  assert.equal(page.need('app-gap').props.href, '#/ung-dung/gap')
  await page.click('apps-all')
  assert.ok(page.el('app-a14'))
})

test('whoever manages finds their first step: the overview, the people, the first process', async () => {
  const lead = await mount({}, { roles: ['ban-giam-doc'] })
  assert.equal(lead.need('door-overview').props.href, '#/tong-quan')
  const admin = await mount({ processes: list([]) }, { roles: ['quan-tri-quy-trinh'] })
  assert.equal(admin.need('door-first-process').props.href, '#/khung-ve')
  assert.equal((await mount({}, { roles: ['quan-tri-quy-trinh'] })).el('door-first-process'), null)
  assert.equal((await mount({ processes: list([]) }, { roles: ['quan-tri-he-thong'] })).need('door-users').props.href, '#/nguoi-dung')
  // A template asks who sends and who approves: on the first day the people come before the first process.
  const first = await mount({ processes: list([]) }, { roles: ['quan-tri-quy-trinh', 'quan-tri-he-thong'] })
  assert.ok(first.text.indexOf('Người và đơn vị') < first.text.indexOf('Tổ chức chưa có quy trình nào'))
  assert.match(first.text, /Nên khai báo trước khi tạo quy trình/)
})

test('the system administrator is reminded while the organization has no telephone number', async () => {
  const door = async (phone: string, role: string) => { applyConfig({ orgName: 'Công ty Mẫu', phone }); return (await mount({}, { roles: [role] })).el('door-phone')?.props.href }
  assert.equal(await door('', 'quan-tri-he-thong'), '#/cai-dat')
  assert.equal(await door('0236 000 0000', 'quan-tri-he-thong'), undefined)
  assert.equal(await door('', 'nhan-vien'), undefined)
  applyConfig({})
})

test('the head of a unit and whoever builds processes find their tools on the home page', async () => {
  const head = await mount({}, { roles: ['nhan-vien', 'truong-kho'], lienThong: true })
  assert.equal(head.need('door-data').props.href, '#/lien-thong')
  const admin = await mount({}, { roles: ['quan-tri-quy-trinh'], lienThong: true })
  assert.equal(admin.need('door-new-process').props.href, '#/khung-ve')
  assert.equal(admin.el('door-data'), null)
  assert.equal((await mount()).el('door-data'), null)
})

test('an account to which nothing is open is told when that changes', async () => {
  assert.match((await mount({ processes: list([]) })).text, /Chưa có gì mở cho bạn/)
})

const result = (id: string, over: object = {}) => ({ id, key: 'nghi', title: 'Nghỉ phép ' + id, process: 'Đơn nghỉ', sender: 'Nguyễn Văn An', outcome: 'approved', ending: 'Đã duyệt', endedAt: '2026-12-22T03:00:00Z', ...over })
test('"Để bạn biết": who sent what, the result and its day; "Đã đọc" takes it away, and a failure leaves it', async () => {
  let fail = true
  const asked: unknown[] = []
  const told = reactive(list([result('c1'), result('c2', { outcome: 'rejected', ending: 'Từ chối', sender: null })]))
  const page = await mountSfc('features/home/Told.vue', { list: told, callApi: async (path: string, o: { method?: string } = {}) => { asked.push([o.method, path]); if (fail) throw new Error('Mất kết nối') } })
  assert.match(page.text, /Để bạn biết[\s\S]*Nghỉ phép c1[\s\S]*Đã duyệt[\s\S]*Đơn nghỉ · Nguyễn Văn An gửi · xong ngày 22\/12\/2026[\s\S]*Nghỉ phép c2[\s\S]*Từ chối[\s\S]*Đơn nghỉ · xong ngày/)
  assert.ok(page.find((p) => p.href === '#/ung-dung/nghi/ho-so/c1?ve=home'))
  await page.click('read-c1')
  await page.settle()
  assert.match(page.text, /Chưa đánh dấu được “Nghỉ phép c1”: Mất kết nối/)
  assert.ok(page.el('read-c1'))
  fail = false
  await page.click('read-c1')
  await page.settle()
  assert.deepEqual(asked.at(-1), ['POST', '/told/c1/read'])
  assert.deepEqual([told.value.map((c) => c.id), !!page.el('read-c1')], [['c2'], false])
  assert.doesNotMatch(page.text, /Chưa đánh dấu/)
})

test('results stand on the home page: five, then all; none leaves no trace, and a lost list is said', async () => {
  const page = await mount({ told: list(Array.from({ length: 7 }, (_, i) => result('c' + i))) })
  assert.ok(page.el('read-c4') && !page.el('read-c5'))
  await page.click('told-all')
  assert.ok(page.el('read-c6'))
  assert.doesNotMatch((await mount()).text, /Để bạn biết/)
  assert.match((await mount({ told: list([], { loaded: false, failed: 'Mất kết nối' }) })).text, /Chưa tải được các kết quả báo cho bạn: Mất kết nối/)
  const only = await mount({ processes: list([]), told: list([result('c1')]) })
  assert.doesNotMatch(only.text, /Chưa có gì mở cho bạn/)
})

test('a row says the amount, and in the words of Việc cần làm that it is late', async () => {
  const page = await mount({ tasks: list([task('t1', { amount: 18_500_000, overdue: true, createTime: new Date(Date.now() - 97 * 3600e3).toISOString() }), task('t2', { amount: 2_000_000 })]) })
  assert.match(page.text, /Tờ trình t1[\s\S]*18\.500\.000\u00a0đ[\s\S]*quá hạn, chờ 4 ngày[\s\S]*Tờ trình t2[\s\S]*2\.000\.000/i)
  assert.equal(page.text.match(/quá hạn/gi)?.length, 1)
})
