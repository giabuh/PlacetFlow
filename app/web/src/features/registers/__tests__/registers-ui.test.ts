// SPDX-License-Identifier: Apache-2.0
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { registerMemory } from '../../../../dev/register-memory.ts'
import { NAVIGATE, REFRESH, ROUTE } from '../../../core/run.ts'
import { noAnswer } from '../../../core/api-error.ts'
import { PAGE } from '../../workspace/context.ts'
import type { Actor, Entry, Field } from '../../../../../server/registers/model.ts'
import { changeWords } from '../history.ts'
import { kept, NEW, rowOf } from '../kept.ts'
import { showDay, today } from '../../../../../server/workflow/day.ts'
import { toasts } from '../../../ui/toast.ts'

// Asked before the hooks of mount-sfc: the calls of the screen go to the function below.
register('data:text/javascript,' + encodeURIComponent(`export const load = (url, context, next) => url.endsWith('/web/src/core/api.ts')
  ? { format: 'module', shortCircuit: true, source: 'export const api = (...args) => globalThis.answerApi(...args)' } : next(url, context)`))
const server = globalThis as unknown as { answerApi: (path: string, opts?: { method?: string; body?: unknown }) => Promise<unknown> }

const ROLES = [{ ma: 'ctsv', ten: 'Cán bộ Công tác sinh viên', phong_ban: '' }, { ma: 'kho', ten: 'Tổ kho (quản trị)', phong_ban: '' }]
const TEAMS = [{ id: 'ctsv', name: 'Cán bộ Công tác sinh viên' }, { id: 'kho', name: 'Tổ kho' }]
const ID = '00000001-0000-4000-8000-000000000000'
const OWNER = { id: 'me', roles: ['quan-tri-quy-trinh'] }
const FIELDS: Field[] = [{ name: 'Số lượng', type: 'number', required: true }, { name: 'Ngày nhập', type: 'date', required: false }, { name: 'Ghi chú', type: 'text', required: false }]
// Phúc heads Phòng Kho; An is one of its people.
const UNITS = [{ id: 'kv', name: 'Phòng Kho vận', head: 'tp-kho' }]
const STAFF: Record<string, string> = { phuc: 'kv', an: 'kv' }
const HEAD = { id: 'me', username: 'phuc', roles: ['tp-kho'], heads: UNITS }
const AN = { id: 'an', username: 'an', roles: ['nhan-vien'], unit: 'kv' }
const row = (n: number, fields: Entry['fields']): Entry => ({ id: `0000000${n}-0000-4000-9000-000000000000`, code: 'K' + n, linked: null, fields })
beforeEach(() => kept.clear())

// The real rules of the server over registers in memory. before: what happens on the server ahead of the answer to the next change.
function serve(fields = FIELDS, rows: Entry[] = [], who: Actor = OWNER) {
  const memory = registerMemory(() => TEAMS, () => UNITS, () => STAFF)
  memory.books.push({ id: ID, owner: 'me', name: 'Kho', parent: null, readers: ['ctsv'], editor: null, revision: 1, fields: structuredClone(fields) })
  memory.rows.set(ID, rows)
  const hold = { before: undefined as undefined | (() => void), calls: [] as string[] }
  const went: [string, Record<string, unknown>?][] = []
  server.answerApi = async (path, { method = 'GET', body } = {}) => {
    hold.calls.push(method + ' ' + path)
    const [route, query] = path.split('?'), [, , id, part, item, last] = route!.split('/')
    if (route === '/registers/notices') return memory.notices(who)
    if (method === 'POST') { hold.before?.(); hold.before = undefined }
    if (last === 'cases') return { cases: [], more: false }
    if (last === 'checked') return memory.checked(id!, item!, body as { due: string; next: string }, who)
    if (part === 'history') return memory.history(id!, who, new URLSearchParams(query).get('row'))
    if (part === 'workflows') return []
    if (part === 'inspection') return memory.inspection(memory.books.find((b) => b.id === id)!, item, body as never)
    return structuredClone(await memory.ask(who, id, body && JSON.parse(JSON.stringify(body))))
  }
  const provide = { [NAVIGATE]: (name: string, params?: Record<string, unknown>) => { went.push([name, params]) }, [ROUTE]: ref({ name: 'register', params: { id: ID }, query: {} }), [REFRESH]: async () => {} }
  const mount = async (file: string, props: object = {}) => { const page = await mountSfc('features/registers/' + file, { provide, id: ID, roles: ROLES, admin: true, create: true, dues: memory.notices(who), ...props }); await settle(page); return page }
  return { memory, went, hold, mount, now: () => memory.rows.get(ID)! }
}
const settle = async (page: MountedPage) => { for (let i = 0; i < 14; i++) await page.settle() }
const press = async (page: MountedPage, label: string) => { await page.press(label); await settle(page) }
const click = async (page: MountedPage, id: string) => { await page.click(id); await settle(page) }
const words = (n: MountedElement): string => n.text + n.children.map(words).join('')
// v-model hears a browser event; here its handler is called with what was typed.
const type = async (page: MountedPage, id: string, value: string) => {
  const { props } = page.need(id)
  const model = props['onUpdate:modelValue'] as ((v: string) => void) | undefined
  if (model) model(value)
  else await page.input(id, value)
  await settle(page)
}
const choose = async (page: MountedPage, id: string, label: string) => {
  await click(page, id)
  const option = page.find((p) => p.role === 'listbox')!.children.find((n) => words(n).trim() === label)
  assert.ok(option, label)
  ;(option.props.onClick as () => void)()
  await settle(page)
}
const addReader = async (page: MountedPage, group: string) => { ;(page.need('readers-q').props.onFocus as () => void)(); await settle(page); await click(page, 'readers-o-' + group) }
const menu = async (page: MountedPage, label: string) => { await click(page, 'register-menu'); await press(page, label) }

test('the list says what each register holds and what this person may do with it; a retired one stands apart', async () => {
  const { memory, mount } = serve(FIELDS, [row(1, [1, '', ''])])
  memory.books.push({ ...memory.books[0]!, id: 'cu', name: 'Sổ cũ', retired_at: '2026-01-01' })
  const page = await mount('Registers.vue')
  assert.match(page.text, /Kho[\s\S]*1 dòng · Bạn quản lý/)
  assert.ok(page.find((p) => p.href === '#/so-du-lieu/' + ID))
  assert.match(page.text, /Đã ngừng dùng \(1\)/)
})

test('an empty list leads the administrator to Excel and tells others how a register reaches them', async () => {
  const { memory, mount } = serve()
  memory.books.length = 0
  assert.match((await mount('Registers.vue')).text, /Tạo sổ từ bảng Excel/)
  const other = await mount('Registers.vue', { admin: false, create: false })
  assert.match(other.text, /chưa có sổ nào được chia sẻ với bạn/i)
  assert.doesNotMatch(other.text, /Tạo sổ/)
})

test('a pasted sheet shows thousands, decimals and days as they were written, and names the column it leaves out', async () => {
  const { mount, now, went } = serve()
  const page = await mount('RegisterImport.vue')
  await type(page, 'paste', 'Ghi chú 2;Mã;Ngày nhập;Số lượng\nx;K1;15/03/2025;1.200\ny;K2;5/1/2025;1,5')
  await click(page, 'paste-next')
  assert.match(page.text, /Không nhập cột “Ghi chú 2”/)
  for (const shown of ['1.200', '1,5', '15/03/2025', '05/01/2025']) assert.ok(page.text.includes(shown), shown)
  await press(page, 'Nhập 2 dòng')
  assert.deepEqual(now().map((r) => r.fields), [[1200, '2025-03-15', ''], [1.5, '2025-01-05', '']])
  assert.deepEqual(went, [['register', { id: ID }]])
  assert.equal(kept.size, 0)
})

test('a number that an English Excel may have written is pointed out, and does not stop the import', async () => {
  const { mount, now } = serve()
  const page = await mount('RegisterImport.vue')
  await type(page, 'paste', 'Mã\tSố lượng\nK1\t1,200\nK2\t5')
  await click(page, 'paste-next')
  assert.match(page.text, /Có 1 số cần xem lại/)
  assert.match(page.text, /Số lượng: “1,200” được đọc là 1,2\. Nếu ý bạn là 1200, hãy viết 1\.200/)
  await press(page, 'Nhập 2 dòng')
  assert.deepEqual(now().map((r) => r.fields[0]), [1.2, 5])
})

test('a missing required column is named and can be pointed at', async () => {
  const { mount, now } = serve()
  const page = await mount('RegisterImport.vue')
  await type(page, 'paste', 'Mã\tSL\nK1\t1.200')
  await click(page, 'paste-next')
  assert.match(page.text, /Chưa thấy cột “Số lượng”/)
  assert.ok(page.need('import').props.disabled)
  await choose(page, 'match-1', 'SL')
  assert.doesNotMatch(page.text, /Chưa thấy cột/)
  await press(page, 'Nhập 1 dòng')
  assert.deepEqual(now().map((r) => r.fields), [[1200, '', '']])
})

test('wrong cells come first, are corrected in place, and the good rows go in without the rest', async () => {
  const { mount, now } = serve()
  const page = await mount('RegisterImport.vue')
  await type(page, 'paste', 'Mã\tSố lượng\tNgày nhập\nK1\t5\t31/02/2025\nK2\tnhiều\t\nK3\t7\t')
  await click(page, 'paste-next')
  assert.match(page.text, /2 dòng cần sửa/)
  assert.ok(page.el('fix-2-2') && page.el('fix-3-1') && !page.el('fix-2-1'), 'only the wrong cells are asked')
  await page.change('fix-2-2', '28/02/2025'); await settle(page)
  assert.match(page.text, /1 dòng cần sửa/)
  assert.ok(page.el('fix-2-2'), 'the corrected row stays where it was')
  await press(page, 'Nhập 2 dòng đúng, bỏ 1 dòng lỗi')
  assert.deepEqual(now().map((r) => [r.code, r.fields[1]]), [['K1', '2025-02-28'], ['K3', '']])
})

test('leaving in the middle of an import loses nothing: the register says so and leads back', async () => {
  const { mount } = serve()
  const first = await mount('RegisterImport.vue')
  await type(first, 'paste', 'Mã\tSố lượng\nK1\t5')
  await click(first, 'paste-next')
  first.unmount()
  assert.ok((await mount('RegisterPage.vue')).el('import-waiting'))
  assert.match((await mount('RegisterImport.vue')).text, /1 dòng đúng/)
})

test('a register is made out of a pasted table: the types are guessed, the code is found, the rows go in', async () => {
  const { memory, mount, went } = serve()
  const page = await mount('RegisterNew.vue')
  await type(page, 'paste', 'STT\tSố hiệu\tTên\tNgày mua\tGiá\tĐiện thoại\tNhóm\n1\tM1\tMáy in\t05/01/2025\t1.200.000\t0901234567\tTổ kho\n2\tM2\tMáy chiếu\t\t2.000\t0907654321\tCán bộ Công tác sinh viên')
  await click(page, 'paste-next')
  await press(page, 'Tạo sổ với 2 dòng')
  assert.match(page.text, /Đặt tên cho sổ/)
  assert.equal(memory.books.length, 1)
  await type(page, 'book-name', 'Thiết bị')
  await page.check('take-0', true); await settle(page) // the running number
  await press(page, 'Tạo sổ với 2 dòng')
  const made = memory.books[1]!
  assert.deepEqual(made.fields.map((f) => [f.name, f.type]), [['Tên', 'text'], ['Ngày mua', 'date'], ['Giá', 'number'], ['Điện thoại', 'text'], ['Nhóm', 'team']])
  assert.deepEqual(memory.rows.get(made.id)!.map((r) => [r.code, ...r.fields]), [['M1', 'Máy in', '2025-01-05', 1200000, '0901234567', 'kho'], ['M2', 'Máy chiếu', '', 2000, '0907654321', 'ctsv']])
  assert.deepEqual(went, [['register', { id: made.id }]])
})

test('a wrong cell or a code written twice does not hide what a column is: the rows to put right are shown', async () => {
  const { memory, mount } = serve()
  const page = await mount('RegisterNew.vue')
  await type(page, 'paste', 'Mã HĐ\tKhách hàng\tNgày hết hạn\tGiá trị\nHD-01\tAn Bình\t31/12/2026\t125.000.000\nHD-02\tBách Việt\t15/1/2027\t48,5 triệu\nHD-02\tCửu Long\t30/2/2027\t20000000')
  await click(page, 'paste-next')
  assert.match(page.text, /2 dòng cần sửa/)
  await type(page, 'book-name', 'Hợp đồng')
  await press(page, 'Tạo sổ với 1 dòng')
  const made = memory.books[1]!
  assert.deepEqual(made.fields.map((f) => [f.name, f.type]), [['Khách hàng', 'text'], ['Ngày hết hạn', 'date'], ['Giá trị', 'number']])
  assert.deepEqual(memory.rows.get(made.id)!.map((r) => r.code), ['HD-01'])
})

test('a table without a code gets numbers', async () => {
  const { memory, mount } = serve()
  const page = await mount('RegisterNew.vue')
  await type(page, 'paste', 'Tên\tMàu\nBút\tĐỏ\nBút\tĐỏ')
  await click(page, 'paste-next')
  assert.match(page.text, /sẽ mang mã 1, 2, 3/)
  await type(page, 'book-name', 'Bút')
  await press(page, 'Tạo sổ với 2 dòng')
  assert.deepEqual(memory.rows.get(memory.books[1]!.id)!.map((r) => r.code), ['1', '2'])
})

test('an empty register is made from its columns; a missing name is told at its field', async () => {
  const { memory, mount } = serve()
  const page = await mount('RegisterNew.vue')
  await click(page, 'new-empty')
  await type(page, 'book-name', 'Hợp đồng')
  await press(page, 'Tạo sổ')
  assert.match(page.text, /Đặt tên cho cột này/)
  await type(page, 'column-0', 'Bên ký')
  await press(page, 'Tạo sổ')
  assert.deepEqual(memory.books[1]!.fields.map((f) => f.name), ['Bên ký'])
  assert.equal(kept.has(NEW), false)
})

test('one row is added from its form: mistakes at their fields, a code in use leads to its row, what was typed stays', async () => {
  const { mount, now, went } = serve(FIELDS, [row(1, [1, '', ''])])
  const page = await mount('RegisterPage.vue')
  await click(page, 'add-row')
  await type(page, 'row-0', 'k1')
  await press(page, 'Lưu dòng')
  assert.match(page.text, /Mã K1 đã có trong sổ/)
  assert.match(page.text, /Cần điền Số lượng/)
  await press(page, 'Mở dòng K1')
  assert.equal(went.at(-1)![0], 'registerRow')
  assert.equal(kept.get(rowOf(ID))!.cells![0], 'k1', 'kept while the sheet is closed')
  await click(page, 'add-row')
  await type(page, 'row-0', 'K2')
  await type(page, 'row-1', '1.200')
  await press(page, 'Lưu dòng')
  assert.deepEqual(now().map((r) => [r.code, r.fields[0]]), [['K1', 1], ['K2', 1200]])
  assert.equal(kept.size, 0)
})

test('a row is saved although somebody else changed the register meanwhile', async () => {
  const { memory, hold, mount, now } = serve(FIELDS, [row(1, [1, '', ''])])
  const page = await mount('RegisterPage.vue')
  await click(page, 'add-row')
  await type(page, 'row-0', 'K2')
  await type(page, 'row-1', '2')
  hold.before = () => { memory.books[0]!.revision++ }
  await press(page, 'Lưu dòng')
  assert.equal(now().length, 2)
})

test('one cell is corrected in the same words, and a refusal keeps what was typed', async () => {
  const { mount, now } = serve(FIELDS, [row(1, [1.2, '', ''])])
  const page = await mount('RegisterPage.vue', { row: row(1, []).id })
  await click(page, 'edit-0')
  await type(page, 'cell-value', '0.125')
  await press(page, 'Lưu')
  assert.match(page.text, /Số lượng phải là số, ví dụ 1\.200\.000 hoặc 1,5/)
  await type(page, 'cell-value', '1.200')
  await press(page, 'Lưu')
  assert.deepEqual(now()[0]!.fields, [1200, '', ''])
  assert.equal(page.el('cell-value'), null)
})

test('the owner corrects a code, and deletes a row only when nothing uses it', async () => {
  const { memory, hold, mount, now } = serve(FIELDS, [row(1, [1, '', '']), row(2, [2, '', ''])])
  const page = await mount('RegisterPage.vue', { row: row(1, []).id })
  await click(page, 'edit--1')
  await type(page, 'cell-value', 'K2')
  await press(page, 'Lưu')
  assert.match(page.text, /Mã này đã có trong sổ/)
  await type(page, 'cell-value', 'K9')
  await press(page, 'Lưu')
  assert.equal(now()[0]!.code, 'K9')
  memory.used.add(now()[0]!.id)
  await click(page, 'remove-row')
  hold.calls.length = 0
  await press(page, 'Xóa dòng')
  assert.match(page.text, /Chưa xóa được vì hồ sơ “Máy in tầng 2 kẹt giấy liên tục” đang dùng dòng này/)
  assert.equal(hold.calls.filter((c) => c.startsWith('POST')).length, 1, 'a refusal with a reason is not sent again')
  memory.used.clear()
  await press(page, 'Xóa dòng')
  assert.deepEqual(now().map((r) => r.code), ['K2'])
})

test('columns are renamed, hidden and added in one change; the rows keep what a hidden one holds', async () => {
  const { memory, mount, now } = serve(FIELDS, [row(1, [1, '', 'giữ lại'])])
  const page = await mount('RegisterPage.vue')
  await menu(page, 'Sửa cột')
  await type(page, 'name-0', 'Tồn kho')
  ;(page.need('hide-2').props['onUpdate:modelValue'] as (v: boolean) => void)(true)
  await click(page, 'add-column')
  await type(page, 'name-3', 'Vị trí')
  await press(page, 'Lưu')
  assert.deepEqual(memory.books[0]!.fields.map((f) => [f.name, !!f.hidden]), [['Tồn kho', false], ['Ngày nhập', false], ['Ghi chú', true], ['Vị trí', false]])
  assert.deepEqual(now()[0]!.fields, [1, '', 'giữ lại', ''])
  assert.doesNotMatch(page.text, /Ghi chú|giữ lại/)
  await menu(page, 'Lịch sử thay đổi')
  assert.match(page.text, /Thêm cột “Vị trí”\. Đổi tên cột “Số lượng” thành “Tồn kho”\. Ẩn cột “Ghi chú”/)
})

test('unsaved columns are not thrown away on a slip', async () => {
  const { mount } = serve()
  const page = await mount('RegisterPage.vue')
  await menu(page, 'Sửa cột')
  await type(page, 'name-0', 'Tồn kho')
  await press(page, 'Hủy')
  assert.match(page.text, /Bạn chưa lưu các thay đổi/)
  await press(page, 'Bỏ thay đổi')
  assert.equal(page.el('name-0'), null)
})

test('a register is taken out of use and brought back; what stands in the way is said', async () => {
  const { memory, mount } = serve(FIELDS, [row(1, [1, '', ''])])
  memory.open.set(ID, [{ key: 'a', name: 'A', columns: [], allowedAt: '' }])
  const page = await mount('RegisterPage.vue')
  await menu(page, 'Ngừng dùng sổ')
  await press(page, 'Ngừng dùng sổ')
  assert.match(page.text, /đang ghi vào sổ\. Mở “Chia sẻ”/)
  memory.open.clear()
  await press(page, 'Ngừng dùng sổ')
  assert.ok(memory.books[0]!.retired_at)
  assert.equal(page.el('add-row'), null)
  await click(page, 'reopen')
  assert.equal(memory.books[0]!.retired_at, null)
})

test('the header says in words who sees the register; a reader gets no way to change it', async () => {
  assert.match((await serve().mount('RegisterPage.vue')).text, /Cán bộ Công tác sinh viên được xem/)
  const reader = await serve(FIELDS, [row(1, [1, '', ''])], { id: 'binh', roles: ['ctsv'] }).mount('RegisterPage.vue', { row: row(1, []).id })
  assert.match(reader.text, /Bạn chỉ xem/)
  for (const id of ['share', 'register-menu', 'add-row', 'edit-0', 'remove-row']) assert.equal(reader.el(id), null, id)
})

const DUE: Field[] = [{ name: 'Tên', type: 'text', required: true }, { name: 'Phụ trách', type: 'team', required: false }, { name: 'Kiểm tra', type: 'date', required: false }]
test('the owner turns on reminders in one sentence, gives the blank rows to a group, and that group sees them', async () => {
  const { memory, mount } = serve(DUE, [row(1, ['Máy in', 'ctsv', '2020-01-20']), row(2, ['Máy chiếu', '', '2020-01-21']), row(3, ['Quạt', 'ctsv', '2999-01-01'])])
  const page = await mount('RegisterPage.vue')
  await menu(page, 'Nhắc đến hạn')
  assert.equal(page.el('reminder-preview'), null, 'nothing is due before a day was chosen')
  await press(page, 'Lưu')
  assert.match(page.text, /Chọn cột ghi ngày cần nhắc/)
  await choose(page, 'inspection-date', 'Kiểm tra')
  assert.match(page.text, /Hôm nay sẽ nhắc 1 dòng/)
  assert.match(page.text, /1 dòng chưa có nhóm phụ trách/)
  await choose(page, 'everybody', 'Cán bộ Công tác sinh viên')
  await press(page, 'Giao 1 dòng')
  assert.match(page.text, /Hôm nay sẽ nhắc 2 dòng/)
  await choose(page, 'inspection-time', '00:00')
  await press(page, 'Lưu')
  assert.match(page.text, /Đang nhắc nhóm phụ trách lúc 00:00, khi đến ngày trong cột “Kiểm tra”\./, 'the page says that it is on')
  assert.deepEqual(memory.notices({ id: 'binh', roles: ['ctsv'] }).map((n) => n.label), ['Máy in', 'Máy chiếu'])
  assert.deepEqual(memory.notices({ id: 'x', roles: ['kho'] }), [])
})

test('a reminder set some days ahead tells the row before its day, and it is late only after it', async () => {
  const in10 = new Date(Date.parse(today()) + 10 * 864e5).toISOString().slice(0, 10), ago14 = new Date(Date.parse(today()) - 14 * 864e5).toISOString().slice(0, 10)
  const { memory, mount, now } = serve(DUE, [row(1, ['Hợp đồng vệ sinh', 'ctsv', in10]), row(2, ['Bình chữa cháy', 'ctsv', ago14])], { id: 'me', roles: ['quan-tri-quy-trinh', 'ctsv'] })
  const page = await mount('RegisterPage.vue')
  await menu(page, 'Nhắc đến hạn')
  await choose(page, 'inspection-date', 'Kiểm tra')
  await choose(page, 'inspection-before', '7 ngày')
  assert.match(page.text, /Hôm nay sẽ nhắc 1 dòng/)
  await choose(page, 'inspection-before', '14 ngày')
  assert.match(page.text, /Hôm nay sẽ nhắc 2 dòng/)
  await choose(page, 'inspection-time', '00:00')
  await press(page, 'Lưu')
  assert.match(page.text, /lúc 00:00, 14 ngày trước ngày trong cột “Kiểm tra”\./)
  assert.deepEqual(memory.notices({ id: 'me', roles: ['quan-tri-quy-trinh', 'ctsv'] }).map((n) => n.label), ['Bình chữa cháy', 'Hợp đồng vệ sinh'], 'the longest late first')

  const seen = await mount('RegisterPage.vue')
  assert.match(seen.text, /2 dòng chờ bạn kiểm tra, 1 dòng quá hạn[\s\S]*quá 14 ngày[\s\S]*còn 10 ngày/)
  const red: string[] = []
  seen.find((p) => { if (/text-red-deep/.test(String(p.class))) red.push('x'); return false })
  assert.equal(red.length, 1, 'only the one that is late is red')
  // Done before the day: the next time counts from that day, not from today.
  await click(seen, 'checked-' + now()[0]!.id)
  assert.match(seen.text, new RegExp(`Hạn lần này: ${String(showDay(in10))}, còn 10 ngày[\\s\\S]*tính từ ${String(showDay(in10))}`))
  await press(seen, '+12 tháng')
  await press(seen, 'Lưu')
  assert.equal(String(now()[0]!.fields[2]).slice(0, 4), String(Number(in10.slice(0, 4)) + 1))
})

test('a register without the columns for it says so and offers them', async () => {
  const { memory, mount } = serve()
  const page = await mount('RegisterPage.vue')
  await menu(page, 'Nhắc đến hạn')
  await click(page, 'reminder-columns')
  assert.ok('data-autofocus' in page.need('name-3').props && page.need('name-0').props['data-autofocus'] === undefined, 'opened at the new column, not at the first old one')
  await press(page, 'Lưu')
  assert.deepEqual(memory.books[0]!.fields.slice(3).map((f) => [f.name, f.type]), [['Nhóm phụ trách', 'team']])
  assert.ok(page.el('inspection-team'), 'straight back to the reminder')
})

test('"Đã kiểm tra" asks for the next day and writes it, also for somebody who may only read', async () => {
  const { memory, mount, now } = serve(DUE, [row(1, ['Máy in', 'ctsv', '2020-01-20'])], { id: 'binh', roles: ['ctsv'] })
  memory.inspection(memory.books[0]!, undefined, { config: { due: 2, team: 1, api: null, webhook: null, plugin: null, data: true, workflow: false, schedule: null } })
  memory.sweep(memory.books[0]!, 'schedule')
  const page = await mount('RegisterPage.vue')
  assert.match(page.text, /1 dòng chờ bạn kiểm tra, 1 dòng quá hạn/)
  await click(page, 'checked-' + now()[0]!.id)
  await press(page, 'Lưu')
  assert.match(page.text, /Chọn một ngày sau hôm nay/)
  await press(page, '+12 tháng')
  await press(page, 'Lưu')
  assert.ok(String(now()[0]!.fields[2]) > new Date().toISOString().slice(0, 10))
})

test('an answer that was lost is not sent again: the register is read and the person looks first', async () => {
  const { memory, hold, mount, now } = serve(FIELDS, [row(1, [1, '', ''])])
  const page = await mount('RegisterPage.vue')
  await click(page, 'add-row')
  await type(page, 'row-0', 'K2')
  await type(page, 'row-1', '2')
  const real = server.answerApi
  server.answerApi = async (path, opts) => { const answer = await real(path, opts); if (opts?.method === 'POST') throw noAnswer(true); return answer }
  hold.calls.length = 0
  await press(page, 'Lưu dòng')
  assert.match(page.text, /Mất kết nối khi đang lưu/)
  assert.match(page.text, /Mã K2 đã có trong sổ/, 'it did arrive, and the form says so')
  assert.equal(now().length, 2)
  assert.equal(hold.calls.filter((c) => c.startsWith('POST')).length, 1)
  assert.equal(memory.books[0]!.revision, 2)
})

test('the block of an application leads to its own register, leaves out hidden columns and names groups', async () => {
  const sheet = { id: ID, name: 'Thiết bị', revision: 1, parent: null, manage: false, edit: false, links: [], teams: TEAMS, rows: [row(1, ['Máy in', 'kho', '2020-01-20'])], fields: [DUE[0]!, DUE[1]!, { ...DUE[2]!, hidden: true }] }
  const page = await mountSfc('features/workspace/blocks/RegisterBlock.vue', { block: { id: 'b', type: 'register', register: ID }, provide: { [PAGE]: ref({ device: 'desktop', data: { register: async () => sheet } }) } })
  await settle(page)
  assert.ok(page.find((p) => p.href === '#/so-du-lieu/' + ID))
  assert.match(page.text, /Máy in[\s\S]*Tổ kho/)
  assert.doesNotMatch(page.text, /Kiểm tra/)
})

test('on the phone a day of the calendar says which row waits, and shows no empty state or time', async () => {
  const line = (id: string, taskId: string | null) => ({ id, title: id, startedAt: '', taskId, values: { ngay: today() } })
  const page = await mountSfc('features/workspace/blocks/RecordCalendar.vue', { found: { rows: [line('ML-01', 'ML-01'), line('ML-02', null)] }, fields: [{ id: 'ngay', name: 'Hạn', type: 'date' }], provide: { [PAGE]: ref({ device: 'phone' }) } })
  assert.equal(page.text.match(/Chờ bạn xử lý/g)?.length, 1)
  assert.equal(page.find((p) => 'datetime' in p), null)
  assert.equal(page.find((p) => /size-2|rounded-pill/.test(String(p.class))), null)
})

test('the head of a unit opens a register to everybody in it, lets another group read, and is told who sees it now', async () => {
  const { memory, mount } = serve(FIELDS, [row(1, [1, '', ''])], HEAD)
  Object.assign(memory.books[0]!, { readers: [] })
  const page = await mount('RegisterPage.vue')
  await click(page, 'share')
  assert.equal(page.el('editor'), null, 'editing does not leave the unit, so it is not offered')
  await choose(page, 'unit', 'Được xem và sửa')
  await addReader(page, 'kho')
  await addReader(page, 'ctsv')
  await press(page, 'Lưu')
  assert.match(words(page.need('share-result')), /Đã chia sẻ Kho[\s\S]*Mọi người trong Phòng Kho vận được sửa: 1 người khác\.[\s\S]*Cán bộ Công tác sinh viên được xem: 2 người\.[\s\S]*Tổ kho được xem: 2 người\.[\s\S]*sẽ thấy sổ ở mục “Dữ liệu đối chiếu”/)
  const { readers, editor, unit, unit_edit } = memory.books[0]!
  assert.deepEqual({ readers, editor, unit, unit_edit }, { readers: ['ctsv', 'kho'], editor: null, unit: 'kv', unit_edit: true })
  assert.match(page.text, /1 dòng\. Mọi người trong Phòng Kho vận được sửa, Cán bộ Công tác sinh viên và Tổ kho được xem\./)
  assert.equal((await memory.ask(AN) as unknown[]).length, 1)
  await menu(page, 'Lịch sử thay đổi')
  assert.equal(page.el('share-result'), null)
  assert.match(page.text, /Chia sẻ: Mọi người trong Phòng Kho vận được sửa, Cán bộ Công tác sinh viên và Tổ kho được xem/)
  assert.equal(changeWords({ action: 'share', details: { reader: 'kho', editor: null } }, [], TEAMS), 'Chia sẻ: Tổ kho được xem', 'as it was kept while there was one')
  // Taking one away: it loses the register, the other keeps it.
  await click(page, 'share')
  ;(page.find((p) => /^Bỏ Tổ kho/.test(String(p['aria-label'])))!.props.onClick as (e: Event) => void)({ stopPropagation() {} } as Event)
  await settle(page)
  await press(page, 'Lưu')
  assert.deepEqual([(await memory.ask({ id: 'k', roles: ['kho'] }) as unknown[]).length, (await memory.ask({ id: 'c', roles: ['ctsv'] }) as unknown[]).length], [0, 1])
})

test('sharing with a group that holds nobody else is not told as a success', async () => {
  const { memory, mount } = serve(FIELDS, [], HEAD)
  Object.assign(memory.books[0]!, { readers: [] })
  STAFF.an = 'khac'
  try {
    const page = await mount('RegisterPage.vue')
    await click(page, 'share')
    await choose(page, 'unit', 'Được xem')
    await press(page, 'Lưu')
    assert.match(words(page.need('share-result')), /chưa có ai khác xem được sổ này[\s\S]*hiện chỉ có bạn trong nhóm này/)
  } finally { STAFF.an = 'kv' }
})

test('a register with a day says that reminding is off; the head turns it on for everybody in the unit', async () => {
  const { memory, mount } = serve([DUE[0]!, DUE[2]!], [row(1, ['Kệ', '2020-01-20']), row(2, ['Xe nâng', '2020-01-21']), row(3, ['Cân', '2999-01-01'])], HEAD)
  Object.assign(memory.books[0]!, { readers: [] })
  const page = await mount('RegisterPage.vue')
  assert.match(words(page.need('reminder-off')), /Sổ có ngày cần nhắc không\?/)
  assert.doesNotMatch(page.text, /đến hạn mà/, 'the day of a past count is no deadline')
  await click(page, 'reminder-on')
  assert.match(page.text, /một cột ghi nhóm nào lo dòng đó/)
  await click(page, 'reminder-columns')
  await press(page, 'Lưu')
  await choose(page, 'inspection-date', 'Kiểm tra')
  assert.match(words(page.need('reminder-preview')), /^\s*2 dòng cần nhắc nhưng chưa có nhóm phụ trách\.\s*$/, 'not "nothing today"')
  await choose(page, 'everybody', 'Mọi người trong Phòng Kho vận')
  assert.match(page.text, /Mọi người trong Phòng Kho vận cũng sẽ xem được sổ này/)
  await press(page, 'Giao 3 dòng')
  assert.match(page.text, /Hôm nay sẽ nhắc 2 dòng/)
  assert.match(toasts.at(-1)!.message!, /Mọi người trong Phòng Kho vận giờ cũng xem được sổ này/, 'the answer says that it opened the register')
  await choose(page, 'inspection-time', '00:00')
  await press(page, 'Lưu')
  assert.equal(page.el('reminder-off'), null)
  assert.deepEqual(memory.notices(AN).map((n) => n.label), ['Kệ', 'Xe nâng'])
  assert.equal(memory.notices(HEAD).length, 2)
  assert.deepEqual(memory.notices({ ...AN, unit: 'khac' }), [])
  assert.equal(memory.books[0]!.unit_edit, false)
})

test('a register whose only day is of another meaning gets a column for the reminder', async () => {
  const { memory, mount } = serve([DUE[0]!, DUE[1]!, { name: 'Ngày kiểm kê', type: 'date', required: false }], [row(1, ['Kệ', '', '2020-01-20'])])
  const page = await mount('RegisterPage.vue')
  await click(page, 'reminder-on')
  await click(page, 'reminder-date-column')
  await press(page, 'Lưu')
  assert.deepEqual(memory.books[0]!.fields.slice(3).map((f) => [f.name, f.type]), [['Ngày cần nhắc', 'date']])
  assert.ok(page.el('inspection-date'), 'straight back to the reminder')
})

test('who wants no reminders says so once', async () => {
  const { mount } = serve(DUE)
  await press(await mount('RegisterPage.vue'), 'Không cần nhắc')
  assert.equal((await mount('RegisterPage.vue')).el('reminder-off'), null)
  assert.equal((await serve().mount('RegisterPage.vue')).el('reminder-off') !== null, true, 'any register with a day')
  assert.equal((await serve([FIELDS[0]!]).mount('RegisterPage.vue')).el('reminder-off'), null)
})

test('the history says what a cell held and holds; a change from before that was kept reads as it did', async () => {
  const { mount, now } = serve(FIELDS, [row(1, [1250, '', ''])])
  const page = await mount('RegisterPage.vue', { row: row(1, []).id })
  await click(page, 'edit-0')
  await type(page, 'cell-value', '1.200')
  await press(page, 'Lưu')
  await click(page, 'edit-1')
  await type(page, 'cell-value', '15/03/2025')
  await press(page, 'Lưu')
  assert.equal(now()[0]!.fields[0], 1200)
  assert.match(page.text, /Ngày nhập: \(trống\) → 15\/03\/2025/)
  assert.match(page.text, /Số lượng: 1\.250 → 1\.200/)
  const say = (details: Record<string, unknown>) => changeWords({ action: 'edit', details }, DUE, TEAMS)
  assert.equal(say({ column: 0 }), 'Sửa “Tên”')
  assert.equal(say({ column: 1, before: '', after: 'kho', reason: 'đổi ca' }), 'Phụ trách: (trống) → Tổ kho. Lý do: đổi ca')
  assert.equal(say({ column: 0, before: 'x'.repeat(200), after: 'y' }), 'Tên: ' + 'x'.repeat(80) + '… → y')
})
