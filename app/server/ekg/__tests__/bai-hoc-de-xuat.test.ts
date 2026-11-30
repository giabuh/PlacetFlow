// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDeXuat, kiemDeXuat, lyDoMau } from '../bai-hoc-de-xuat.ts'
import type { LessonChange, LessonChangeProposed } from '../types.ts'

const PROPOSAL = { category: { field: 'loaiChi', id: 'thiet-bi', label: 'Thiết bị' }, amount: { field: 'soTien', min: 21_000_000 }, text: 'Thiếu báo giá', matched: 8, hits: 10 }
const LESSON = { ma: 'k', text: 'Thiết bị từ 20 triệu cần báo giá của hai nhà cung cấp', count: 10, requests: 10, tuChoi: 7, boSung: 3,
  categories: [{ id: 'thiet-bi', label: 'Thiết bị', count: 10 }], proposal: PROPOSAL }
const FIELDS = [
  { id: 'title', name: 'Tiêu đề', type: 'string', required: true },
  { id: 'soTien', name: 'Số tiền', type: 'long', required: true },
  { id: 'attachment', name: 'Tệp đính kèm', type: 'file', required: false },
]
const ctx = { lesson: LESSON, fields: FIELDS }

test('an existing field made required with a hint; a reason whose numbers are the lesson\'s is kept', () => {
  assert.deepEqual(kiemDeXuat({ loai: 'sua_muc', muc: 'attachment', bat_buoc: true, goi_y: '  Kèm báo giá của 2 nhà cung cấp ', ly_do: '10 đề nghị bị trả, 7 bị từ chối.' }, ctx),
    { loai: 'sua_muc', muc: 'attachment', ten: 'Tệp đính kèm', batBuoc: true, goiY: 'Kèm báo giá của 2 nhà cung cấp', lyDo: '10 đề nghị bị trả, 7 bị từ chối.' })
})

test('a reason with a number the lesson does not hold is replaced by the counts', () => {
  const out = kiemDeXuat({ loai: 'sua_muc', muc: 'attachment', goi_y: 'Kèm báo giá', ly_do: '40% đề nghị bị trả.' }, ctx) as Extract<LessonChange, { loai: 'sua_muc' }>
  assert.equal(out.lyDo, lyDoMau(LESSON))
  assert.equal(out.batBuoc, false)
  assert.equal(kiemDeXuat({ loai: 'sua_muc', muc: 'attachment', goi_y: 'x', ly_do: 'Đề nghị số 10 bị trả lại.' }, ctx)!.lyDo, lyDoMau(LESSON), 'a count read as an id')
})

test('what the form does not allow is dropped: unknown field, nothing to change, a second file field, a duplicate name, a rule without one', () => {
  assert.equal(kiemDeXuat({ loai: 'sua_muc', muc: 'khong-co', goi_y: 'x', ly_do: '' }, ctx), null)
  assert.equal(kiemDeXuat({ loai: 'sua_muc', muc: 'title', bat_buoc: true, ly_do: '' }, ctx), null, 'already required, no hint')
  assert.deepEqual(kiemDeXuat({ loai: 'muc_moi', ten: 'Báo giá', kieu: 'file', goi_y: 'Hai báo giá' }, ctx),
    { loai: 'sua_muc', muc: 'attachment', ten: 'Tệp đính kèm', batBuoc: true, goiY: 'Hai báo giá', lyDo: lyDoMau(LESSON) })
  assert.equal(kiemDeXuat({ loai: 'muc_moi', ten: 'số tiền', kieu: 'long' }, ctx), null)
  assert.equal(kiemDeXuat({ loai: 'muc_moi', ten: 'Mã báo giá', kieu: 'enum' }, ctx), null)
  assert.equal(kiemDeXuat({ loai: 'luat' }, { ...ctx, lesson: { ...LESSON, proposal: null } }), null)
  assert.deepEqual(kiemDeXuat({ loai: 'muc_moi', ten: 'Mã báo giá', kieu: 'string' }, ctx),
    { loai: 'muc_moi', ten: 'Mã báo giá', kieu: 'string', batBuoc: true, goiY: null, lyDo: lyDoMau(LESSON) })
})

test('the model off or unusable: the lesson\'s rule proposal, by rules; none: null', async () => {
  const off = createDeXuat({ chat: async () => { throw new Error('down') }, log: { warn() {} } })
  assert.deepEqual(await off.deXuat({ processName: 'Mua sắm', lesson: LESSON, fields: FIELDS }), { loai: 'luat', luat: PROPOSAL, lyDo: lyDoMau(LESSON), boi: 'luat' })
  assert.equal(await off.deXuat({ processName: 'Mua sắm', lesson: { ...LESSON, proposal: null }, fields: FIELDS }), null)
  const seen: Array<{ coLuat: boolean; bieuMau: Array<{ ma: string }> }> = []
  const on = createDeXuat({ chat: async (messages) => (seen.push(JSON.parse(messages[1].content)),
    { tool_calls: [{ function: { name: 'de_xuat_sua', arguments: JSON.stringify({ loai: 'sua_muc', muc: 'attachment', bat_buoc: true, goi_y: 'Kèm 2 báo giá', ly_do: 'x' }) } }] }) })
  const out = await on.deXuat({ processName: 'Mua sắm', lesson: LESSON, fields: FIELDS }) as Extract<LessonChangeProposed, { loai: 'sua_muc' }>
  assert.deepEqual([out.loai, out.boi, out.muc], ['sua_muc', 'ai', 'attachment'])
  assert.equal(seen[0].coLuat, true)
  assert.deepEqual(seen[0].bieuMau.map((f) => f.ma), ['title', 'soTien', 'attachment'])
})
