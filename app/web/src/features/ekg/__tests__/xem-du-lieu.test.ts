// SPDX-License-Identifier: Apache-2.0
// The rows a unit put in, found again: who sees them, what they are used for, and what is said when they cannot be shown.
import { test } from 'node:test'
import { register } from 'node:module'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { apiError } from '../../../core/api-error.ts'
import { usesOf } from '../tep.ts'

register('./api-feed-hook.mts', import.meta.url) // after mount-sfc's hook, so it answers first

const col = (name: string, label: string) => ({ name, label, kieu: 'text' })
const FILE = { ten: 'Tồn kho', phongBan: 'Kho vận', docLuc: new Date().toISOString(), dangKy: 'hoat-dong', columns: [col('ten', 'Tên hàng'), col('ma', 'Mã'), col('sl', 'Số lượng')],
  rows: [['Giấy A4', 'G1', '1.250']], entry: { thuc_the: 'Asset', khai_niem: { ten: 'Asset.name' } }, cotNhanRa: 'ma', laTruong: true, nguoiTai: null as string | null, quyTrinh: [] as string[] | null }
async function mount(answer: unknown, props: Record<string, unknown> = {}) {
  const box = { answer, asked: [] as string[] }
  ;(globalThis as Record<string, unknown>).__api = async (path: string) => { box.asked.push(path); if (box.answer instanceof Error) throw box.answer; return structuredClone(box.answer) }
  const page = await mountSfc('features/ekg/XemDuLieu.vue', { slug: 'ton_kho', ...props })
  for (let i = 0; i < 4; i++) await page.settle()
  return { page, box }
}

test('every column is there, also those nothing uses, with who sees them and no promise about approvers', async () => {
  const { page } = await mount(FILE)
  assert.match(page.text, /Số lượng.*1\.250/)
  assert.match(page.text, /Mã.*Tên hàng.*Số lượng/, 'the column a row is known by comes first')
  assert.match(page.need('ai-xem').text, /^Chỉ bạn, trưởng Kho vận\.$/)
  assert.match(page.text, /chưa dùng để kiểm tra đề nghị nào/)
  assert.doesNotMatch(page.text, /người duyệt thấy/i)
})

test('a version somebody else sent names them; a process that looks a row up says its approver sees it; what is unknown is said', async () => {
  const { page } = await mount({ ...FILE, nguoiTai: 'Trần Quốc Bảo', quyTrinh: ['Mua sắm'] })
  assert.match(page.need('ai-xem').text, /^Chỉ bạn, trưởng Kho vận, và Trần Quốc Bảo, người đã tải bản này\.$/)
  assert.match(page.text, /Quy trình “Mua sắm” tra dữ liệu này: người duyệt thấy dòng khớp/)
  assert.match((await mount({ ...FILE, laTruong: false })).page.need('ai-xem').text, /trưởng Kho vận và bạn, người đã tải/)
  assert.match((await mount({ ...FILE, quyTrinh: null })).page.text, /Chưa kiểm tra được quy trình nào/)
})

test('the rows the software of the unit gave: read here, corrected there, no file to send', async () => {
  const { page, box } = await mount({ ...FILE, entry: { thuc_the: 'Vendor', khai_niem: { sl: 'Vendor.bankAccount' } } }, { slug: 'kt_dt', phanMem: true })
  assert.deepEqual(box.asked, ['/lien-thong/nguon/kt_dt/du-lieu'])
  assert.match(page.text, /Sửa trong phần mềm của Kho vận/)
  assert.match(page.text, /So với danh sách nhà cung cấp của phòng ban khác/)
  assert.equal(page.el('tai-ban-moi'), null)
})

test('a refusal says why and leads back; a failure can be tried again', async () => {
  const no = await mount(apiError(403, { message: 'Chỉ trưởng phòng và người đã tải bản đang dùng xem được các dòng.' }))
  assert.match(no.page.text, /Bạn không xem được dữ liệu này.*Chỉ trưởng phòng/)
  const down = await mount(new Error('Mất mạng'))
  assert.match(down.page.text, /Chưa tải được dữ liệu: Mất mạng/)
  down.box.answer = FILE
  await down.page.press('Thử lại'); await down.page.settle(); await down.page.settle()
  assert.match(down.page.text, /Giấy A4/)
})

test('what a file is used for: only what the rules do with it', () => {
  assert.deepEqual(usesOf(['Asset.name', 'Asset.expiresAt', 'Asset.vendorName']), [])
  assert.equal(usesOf(['Vendor.taxCode', 'Vendor.name']).length, 1)
  assert.match(usesOf(['Vendor.taxCode', 'Vendor.name', 'Vendor.phone'])[1]!, /cảnh báo/)
  assert.match(usesOf(['Person.id', 'Person.email'])[0]!, /cảnh báo/)
  assert.deepEqual(usesOf(['Vendor.phone', 'Person.unit']), [])
})
