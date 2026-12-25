// SPDX-License-Identifier: Apache-2.0
// What an owner does with a register after making it: the words and the checks of the server. SQL 050 has its own test.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registers, type Care, type Change, type Store } from '../service.ts'
import type { Book, Entry, Field, Sheet, Summary } from '../model.ts'

const fields: Field[] = [{ name: 'Tên', type: 'text', required: true }, { name: 'Nhóm', type: 'team', required: false }, { name: 'Dùng', type: 'lifecycle', required: true }, { name: 'Giá mua', type: 'number', required: false, hidden: true }]
function fixture(answer = 'ok', more: Partial<Book> = {}) {
  const book: Book = { id: 'so', owner: 'chu', name: 'Máy', parent: null, readers: ['xem'], editor: 'sua', revision: 4, fields, ...more }
  const rows: Entry[] = [{ id: 'r1', code: 'M1', linked: null, fields: ['Máy in', '', 'Đang sử dụng', 900] }, { id: 'r2', code: 'M2', linked: null, fields: ['Quạt', 'kt', 'Đang sử dụng', 800] }]
  const done: Care[] = [], written: Change[] = []
  const store: Store = { books: async () => [structuredClone(book)], units: async () => [{ id: 'kho', name: 'Phòng Kho', head: 'tp-kho' }], unit: async () => null, sees: async () => [], sizes: async () => [{ book: 'so', size: 2 }], teams: async () => [{ id: 'kt', name: 'Tổ Kỹ thuật' }], rows: async () => structuredClone(rows), create: async () => book,
    care: async (_, __, care) => { done.push(care); return answer }, usedBy: async () => 'hồ sơ “Sửa máy in”', apply: async (_, __, change) => { written.push(change); return true } }
  const ask = (roles: string[], body?: Record<string, unknown>, id = 'so') => registers(store, { id: roles.includes('quan-tri-quy-trinh') ? 'chu' : 'ai', roles }, id, body && { revision: 4, ...body })
  return { ask, done, written, owner: (body?: Record<string, unknown>) => ask(['quan-tri-quy-trinh'], body) }
}
test('only the owner changes the register itself', async () => {
  const { ask, done } = fixture()
  for (const body of [{ action: 'rename', name: 'X' }, { action: 'columns', fields }, { action: 'code', id: 'r1', code: 'X' }, { action: 'fill', column: 1, value: 'kt' }, { action: 'remove', id: 'r1', confirm: true }, { action: 'retire', confirm: true }])
    await assert.rejects(ask(['sua'], body), { status: 403 }, body.action)
  assert.deepEqual(done, [])
})
test('columns are renamed, hidden and added; what there is keeps its type, and a new one may stay empty', async () => {
  const { owner, done } = fixture()
  await owner({ action: 'columns', fields: [{ name: 'Tên máy', type: 'number', required: false }, { name: 'Nhóm', hidden: true }, { name: 'Dùng' }, { name: 'Giá mua' }, { name: 'Nơi đặt', type: 'text', required: true }] })
  assert.deepEqual(done, [{ action: 'columns', data: { fields: [{ name: 'Tên máy', type: 'text', required: true }, { name: 'Nhóm', type: 'team', required: false, hidden: true }, fields[2], { name: 'Giá mua', type: 'number', required: false }, { name: 'Nơi đặt', type: 'text', required: false }] } }])
  await assert.rejects(owner({ action: 'columns', fields: fields.slice(1) }), /chỉ ẩn/)
  await assert.rejects(owner({ action: 'columns', fields: fields.map((f) => ({ ...f, hidden: true })) }), /luôn hiện/)
  await assert.rejects(owner({ action: 'columns', fields: [fields[0], { ...fields[1], name: 'tên' }, ...fields.slice(2)] }), /trùng/)
})
test('a code is corrected, unless another row has it', async () => {
  const { owner, done } = fixture()
  await owner({ action: 'code', id: 'r1', code: ' M-01 ' })
  await owner({ action: 'code', id: 'r1', code: 'm1' })
  assert.deepEqual(done.map((c) => c.data), [{ id: 'r1', code: 'M-01' }, { id: 'r1', code: 'm1' }])
  await assert.rejects(owner({ action: 'code', id: 'r1', code: 'm2' }), { status: 409, code: 'taken' })
  await assert.rejects(owner({ action: 'code', id: 'r1', code: '' }), /Mã cần/)
  await assert.rejects(owner({ action: 'code', id: 'khac', code: 'X' }), /không còn/)
})
test('one group for every row without one, by its name', async () => {
  const { owner, done } = fixture()
  await owner({ action: 'fill', column: 1, value: 'tổ kỹ thuật' })
  assert.deepEqual(done, [{ action: 'fill', data: { column: 1, value: 'kt' } }])
  await assert.rejects(owner({ action: 'fill', column: 0, value: 'x' }), /không còn ô trống/)
  await assert.rejects(owner({ action: 'fill', column: 2, value: 'x' }), /Chọn cột/)
})
test('a refusal says what stands in the way, and nothing is destroyed without a yes', async () => {
  await assert.rejects(fixture('used').owner({ action: 'remove', id: 'r1', confirm: true }), { status: 409, code: 'row-used', message: 'Chưa xóa được vì hồ sơ “Sửa máy in” đang dùng dòng này.' })
  await assert.rejects(fixture('open').owner({ action: 'retire', confirm: true }), { status: 409, code: 'open' })
  await assert.rejects(fixture('stale').owner({ action: 'rename', name: 'X' }), { status: 409, message: /Tải lại/ })
  const { owner, done } = fixture()
  await assert.rejects(owner({ action: 'remove', id: 'r1' }), /Xác nhận/)
  await assert.rejects(owner({ action: 'retire' }), /Xác nhận/)
  assert.deepEqual(done, [])
})
test('a register out of use is read and brought back by its owner, and by nobody else', async () => {
  const { ask, owner, done } = fixture('ok', { retired_at: '2026-12-01T00:00:00Z' })
  assert.equal((await owner() as Sheet).retired, true)
  await assert.rejects(owner({ action: 'rename', name: 'X' }), { status: 403 })
  await assert.rejects(ask(['sua']), { status: 404 })
  await owner({ action: 'reopen', confirm: true })
  assert.deepEqual(done, [{ action: 'reopen', data: {} }])
})
test('what a hidden column holds is kept from readers and editors, and survives their edits', async () => {
  const { ask, owner, written } = fixture()
  assert.deepEqual((await ask(['sua']) as Sheet).rows.map((r) => r.fields[3]), ['', ''])
  assert.deepEqual((await owner() as Sheet).rows.map((r) => r.fields[3]), [900, 800])
  await ask(['sua'], { action: 'edit', id: 'r1', column: 0, value: 'Máy in màu' })
  assert.deepEqual((written[0].data as { fields: unknown[] }).fields, ['Máy in màu', '', 'Đang sử dụng', 900])
  await assert.rejects(ask(['sua'], { action: 'edit', id: 'r1', column: 3, value: '1' }), /Chọn ô/)
})
test('the good rows of a sheet go in without the wrong ones, when the person says so', async () => {
  const { ask, written } = fixture()
  const text = 'Mã\tTên\tNhóm\nM3\tĐèn\tTổ Kỹ thuật\nM1\tTrùng\t\nM4\tBàn\tTổ lạ'
  await assert.rejects(ask(['sua'], { action: 'insert', text, confirm: true }), /hợp lệ/)
  await ask(['sua'], { action: 'insert', text, confirm: true, good: true })
  assert.deepEqual((written[0].data as Entry[]).map((r) => [r.code, r.fields[1]]), [['M3', 'kt']])
  await assert.rejects(ask(['sua'], { action: 'insert', text: 'Mã\tTên\nM1\tx', confirm: true, good: true }), /hợp lệ/)
})
test('the list says how many rows each register holds', async () => {
  const { ask } = fixture()
  assert.deepEqual((await ask(['xem'], undefined, '') as Summary[]).map((b) => [b.name, b.size, b.edit, b.manage]), [['Máy', 2, false, false]])
})
test('the head of a unit makes registers and opens them for changes only to groups they head; nobody else does', async () => {
  const made: string[] = [], written: Change[] = []
  const book: Book = { id: 'so', owner: 'truong', name: 'Bình chữa cháy', parent: null, readers: [], editor: null, revision: 1, fields }
  let asked = 0
  const store: Store = { books: async () => [structuredClone(book)], sizes: async () => [], teams: async () => [{ id: 'tp-kho', name: 'Trưởng Kho' }, { id: 'kt', name: 'Tổ Kỹ thuật' }], rows: async () => [],
    units: async () => { asked++; return [{ id: 'kho', name: 'Phòng Kho', head: 'tp-kho' }] }, unit: async () => null, sees: async () => [],
    create: async (def) => { made.push(def.owner); return { ...book, ...def, id: 'moi', revision: 1 } as Book }, care: async () => 'ok', usedBy: async () => '', apply: async (_, __, change) => { written.push(change); return true } }
  const head = { id: 'truong', roles: ['nhan-vien', 'tp-kho'] }, moi = { name: 'Bình chữa cháy', parent: null, fields }
  await registers(store, head, undefined, moi)
  await assert.rejects(registers(store, { id: 'ai', roles: ['nhan-vien'] }, undefined, moi), { status: 403, message: /trưởng đơn vị/i })
  await assert.rejects(registers(store, { id: 'gd', roles: ['ban-giam-doc'] }, undefined, moi), { status: 403 })
  assert.deepEqual(made, ['truong'])
  const sheet = await registers(store, head, 'so') as Sheet
  assert.deepEqual([sheet.manage, sheet.head, sheet.units?.map((u) => u.id)], [true, true, ['kho']])
  await registers(store, head, 'so', { revision: 1, action: 'share', readers: ['tp-kho'], editor: null })
  await assert.rejects(registers(store, head, 'so', { revision: 1, action: 'share', readers: [], editor: 'kt' }), /Quyền sửa/)
  assert.equal(written.length, 1)
  // Whoever no longer heads the unit, or whose register was opened to others while they administered processes, does not manage it.
  await assert.rejects(registers(store, { id: 'truong', roles: ['nhan-vien'] }, 'so'), { status: 404 })
  book.editor = 'kt'
  await assert.rejects(registers(store, head, 'so'), { status: 404 })
  // Nobody else costs the extra read.
  asked = 0
  await registers(store, { id: 'ai', roles: ['kt'] }, 'so')
  await registers(store, { id: 'gd', roles: ['quan-tri-quy-trinh'] })
  assert.equal(asked, 0)
})
