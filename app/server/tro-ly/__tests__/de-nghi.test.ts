// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDeNghi, mucOf, theoTuKhoa, nhanSuaNhap } from '../de-nghi.ts'
import type { DraftFormFn } from '../types.ts'

const FIELDS = [
  { id: 'title', name: 'Tiêu đề', type: 'string', writable: true, required: true },
  { id: 'soTien', name: 'Số tiền', type: 'long', writable: true, required: true },
  { id: 'baoGia', name: 'Báo giá', type: 'string', writable: true, required: true },
]
const MUA_SAM_FIELDS = [
  { id: 'title', name: 'Nội dung đề nghị', type: 'string', writable: true, required: true },
  { id: 'loaiChi', name: 'Loại chi', type: 'enum', writable: true, required: true, enumValues: [{ id: 'van-phong-pham', name: 'Văn phòng phẩm' }, { id: 'thiet-bi', name: 'Thiết bị' }] },
  { id: 'soTien', name: 'Số tiền (đồng)', type: 'long', writable: true, required: true },
  { id: 'mstNcc', name: 'Mã số thuế nhà cung cấp', type: 'string', writable: true, required: true },
  { id: 'note', name: 'Thuyết minh', type: 'string', writable: true, required: false },
  { id: 'attachment', name: 'Báo giá', type: 'file', writable: true, required: false },
]
const TWO_TEXT_FIELDS = [
  { id: 'title', name: 'Tiêu đề', type: 'string', writable: true, required: true },
  { id: 'lyDo', name: 'Lý do', type: 'string', writable: true, required: false },
  { id: 'ghiChu', name: 'Ghi chú', type: 'string', writable: true, required: false },
  { id: 'soTien', name: 'Số tiền', type: 'long', writable: true, required: true },
]
const PROCESSES = [
  { id: 'mua-sam:3:a', key: 'mua-sam', name: 'Đề nghị mua sắm', description: 'Mua thiết bị, vật tư, laptop', fields: FIELDS,
    steps: [{ name: 'Trưởng phòng duyệt' }, { name: 'Kế toán kiểm tra' }] },
  { id: 'cong-tac:1:b', key: 'cong-tac', name: 'Đề nghị công tác', description: 'Đi công tác, đặt xe, khách sạn', fields: FIELDS, steps: [] },
]
const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/ // what POST /api/requests takes
const USER = { username: 'nv.mkt', roles: ['nhan-vien'] }

function harness({ pick, draft = async () => ({ title: 'Mua 5 laptop', soTien: 80_000_000 }), links = [{ ma: 'quy-che-chi', ref: 'Điều 5' }] }: {
  pick?: Record<string, unknown> | Error
  draft?: DraftFormFn
  links?: Array<{ ma: string; ref: string }> | null
} = {}) {
  const asked: string[] = []
  const gw = async (_t: string, path: string) => {
    asked.push(path)
    if (path.startsWith('/data/quy_che_lien_ket?')) return links
    if (path.startsWith('/data/quy_che_dieu?')) return [{ ma: 'quy-che-chi', ref: 'Điều 5', tieu_de: 'Thẩm quyền phê duyệt chi' }]
    throw new Error(`unexpected ${path}`)
  }
  const chat = async () => {
    if (pick instanceof Error) throw pick
    return { tool_calls: [{ function: { name: 'chon_quy_trinh', arguments: JSON.stringify(pick) } }] }
  }
  const deNghi = createDeNghi<typeof USER>({ gw, bffToken: async () => 'svc', catalog: async () => PROCESSES, draftForm: draft, chat, log: { warn() {} } })
  return { deNghi, asked }
}

test('the model picks the process; the draft, what is missing, the review steps and the linked clause come with it', async () => {
  const { deNghi, asked } = harness({ pick: { ma: 'mua-sam', chac_chan: true } })
  const { requestId, ...out } = (await deNghi.soan(USER, 'Mua 5 laptop cho phòng Marketing khoảng 80 triệu'))!
  assert.match(requestId, UUID)
  assert.deepEqual(out, { processId: 'mua-sam:3:a', key: 'mua-sam', name: 'Đề nghị mua sắm', values: { title: 'Mua 5 laptop', soTien: 80_000_000 },
    muc: [{ id: 'title', ten: 'Tiêu đề', giaTri: 'Mua 5 laptop' }, { id: 'soTien', ten: 'Số tiền', giaTri: '80.000.000 đ' }],
    conThieu: ['Báo giá'], buocDuyet: ['Trưởng phòng duyệt', 'Kế toán kiểm tra'], dieu: [{ ma: 'quy-che-chi', ref: 'Điều 5', tieuDe: 'Thẩm quyền phê duyệt chi' }], boi: 'ai' })
  assert.ok(asked[0].includes('quy_trinh=eq.mua-sam') && asked[0].includes('trang_thai=eq.dong-y'))
})

test('an unsure model, or none, leaves it to the words of the names; nothing fits: null', async () => {
  assert.equal((await harness({ pick: { ma: 'cong-tac', chac_chan: false } }).deNghi.soan(USER, 'Mua laptop'))!.key, 'mua-sam')
  const off = await harness({ pick: new Error('down') }).deNghi.soan(USER, 'Đặt xe đi công tác Đà Nẵng')
  assert.deepEqual([off!.key, off!.boi], ['cong-tac', 'tu-khoa'])
  assert.equal(await harness({ pick: { ma: '' } }).deNghi.soan(USER, 'Xin chào'), null)
  assert.equal(theoTuKhoa('xin chào', PROCESSES), null)
})

test('a draft the model cannot fill still opens, empty and flags loiModel; unreadable links give no clause', async () => {
  const { deNghi } = harness({ pick: { ma: 'mua-sam' }, draft: async () => { throw new Error('busy') }, links: null })
  const out = await deNghi.soan(USER, 'Mua laptop')
  assert.deepEqual([out!.values, out!.conThieu, out!.dieu, out!.loiModel], [{}, ['Tiêu đề', 'Số tiền', 'Báo giá'], [], true])
})

test('what the sentence says is in the draft without a model: the amount, never a price for each item or a choice between two', async () => {
  const { deNghi } = harness({ pick: { ma: 'mua-sam' }, draft: async () => { throw new Error('no model') } })
  const values = async (cau: string) => (await deNghi.soan(USER, cau))!.values
  const out = await deNghi.soan(USER, 'Mua 5 laptop cho phòng Marketing khoảng 80 triệu')
  assert.deepEqual([out!.values, out!.conThieu], [{ soTien: 80_000_000 }, ['Tiêu đề', 'Báo giá']])
  assert.deepEqual(await values('Mua 5 laptop, mỗi cái 16 triệu'), {})
  assert.deepEqual(await values('Mua laptop 16 triệu hoặc 20 triệu'), {})
  const kept = harness({ pick: { ma: 'mua-sam' }, draft: async () => ({ title: 'Mua laptop', soTien: 75_000_000 }) })
  assert.equal((await kept.deNghi.soan(USER, 'Mua laptop khoảng 80 triệu'))!.values.soTien, 75_000_000, 'what the model filled stays')
})

test('nhanSuaNhap distinguishes draft edits from new needs, data queries, and reviewer actions', () => {
  const active = { key: 'mua-sam', values: { title: 'Mua 4 hộp mực cho Kho', soTien: 1_500_000 } }
  assert.equal(nhanSuaNhap('Bổ sung lý do là kho chỉ còn một hộp dự phòng', active), true)
  assert.equal(nhanSuaNhap('Đổi số tiền thành 2 triệu', active), true)
  assert.equal(nhanSuaNhap('Mã số thuế nhà cung cấp là 0301234567', active), true)
  assert.equal(nhanSuaNhap('Đổi loại chi thành Thiết bị', active), true)
  assert.equal(nhanSuaNhap('Xóa thuyết minh', active), true)
  assert.equal(nhanSuaNhap('Cập nhật mục "Thuyết minh" thành: cần gấp trước thứ 6', active), true)

  // No active draft -> never treated as edit
  assert.equal(nhanSuaNhap('Bổ sung lý do là kho chỉ còn một hộp dự phòng', null), false)

  // Distinct new business needs -> start a separate draft, never overwrite current draft
  assert.equal(nhanSuaNhap('Mua 5 laptop cho phòng Marketing khoảng 80 triệu', active), false)
  assert.equal(nhanSuaNhap('Tạm ứng 5 triệu đi công tác Hà Nội', active), false)
  assert.equal(nhanSuaNhap('Tạo đề nghị mới mua 2 máy in 10 triệu', active), false)

  // Data queries and reviewer actions -> stay on their own flows
  assert.equal(nhanSuaNhap('Ngân sách phòng mình còn bao nhiêu?', active), false)
  assert.equal(nhanSuaNhap('duyệt giúp các hồ sơ hợp lệ', active), false)
  assert.equal(nhanSuaNhap('trả lại, thiếu báo giá', active), false)
  assert.equal(nhanSuaNhap('yêu cầu bổ sung báo giá', active), false)
})

test('sua updates only the requested field on the active draft while preserving 1.500.000 đ and all other fields', async () => {
  const procs = [{ id: 'mua-sam:3:a', key: 'mua-sam', name: 'Đề nghị mua sắm', description: 'Mua vật tư', fields: MUA_SAM_FIELDS, steps: [{ name: 'Trưởng phòng duyệt' }] }]
  const deNghi = createDeNghi<typeof USER>({ gw: async () => [], bffToken: async () => 'svc', catalog: async () => procs, draftForm: async () => { throw new Error('offline') }, chat: async () => { throw new Error('offline') }, log: { warn() {} } })
  const base = { key: 'mua-sam', processId: 'mua-sam:3:a', name: 'Đề nghị mua sắm', values: { title: 'Mua 4 hộp mực cho Kho', loaiChi: 'van-phong-pham', soTien: 1_500_000 } }

  // 1) "Bổ sung lý do là kho chỉ còn một hộp dự phòng" -> updates `note` (Thuyết minh) and preserves title, loaiChi, soTien
  const r1 = await deNghi.sua(USER, base, 'Bổ sung lý do là kho chỉ còn một hộp dự phòng')
  assert.equal(r1.hoiLai, undefined)
  assert.equal(r1.deNghi!.key, 'mua-sam')
  assert.equal(r1.deNghi!.values.title, 'Mua 4 hộp mực cho Kho')
  assert.equal(r1.deNghi!.values.loaiChi, 'van-phong-pham')
  assert.equal(r1.deNghi!.values.soTien, 1_500_000)
  assert.equal(r1.deNghi!.values.note, 'Kho chỉ còn một hộp dự phòng')
  assert.deepEqual(r1.deNghi!.daCapNhat, ['note'])
  assert.deepEqual(r1.deNghi!.conThieu, ['Mã số thuế nhà cung cấp'])
  assert.ok(r1.deNghi!.muc.some((m) => m.id === 'soTien' && m.giaTri === '1.500.000 đ'))
  assert.ok(r1.deNghi!.muc.some((m) => m.id === 'note' && m.giaTri === 'Kho chỉ còn một hộp dự phòng'))

  // 2) Add MST -> conThieu becomes empty while keeping note & soTien
  const r2 = await deNghi.sua(USER, r1.deNghi!, 'Mã số thuế là 0301234567')
  assert.equal(r2.deNghi!.values.mstNcc, '0301234567')
  assert.match(r2.deNghi!.requestId, UUID)
  assert.notEqual(r2.deNghi!.requestId, r1.deNghi!.requestId, 'an edited draft is another request, so it is never taken for the one before it')
  assert.equal(r2.deNghi!.values.soTien, 1_500_000)
  assert.equal(r2.deNghi!.values.note, 'Kho chỉ còn một hộp dự phòng')
  assert.deepEqual(r2.deNghi!.conThieu, [])

  // 3) Change enum and amount independently
  const r3 = await deNghi.sua(USER, r2.deNghi!, 'Đổi loại chi thành Thiết bị')
  assert.equal(r3.deNghi!.values.loaiChi, 'thiet-bi')
  assert.equal(r3.deNghi!.values.soTien, 1_500_000)
  const r4 = await deNghi.sua(USER, r3.deNghi!, 'Đổi số tiền thành 2 triệu')
  assert.equal(r4.deNghi!.values.soTien, 2_000_000)
  assert.equal(r4.deNghi!.values.title, 'Mua 4 hộp mực cho Kho')

  // 4) "Bổ sung lý do..." when note already has original detail preserves BOTH original detail and appended reason, while "Sửa lý do..." replaces
  const withNote = { key: 'mua-sam', cau: 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu', values: { title: 'Mua mực cho Kho', soTien: 1_500_000, note: 'Mua 4 hộp mực cho Kho' } }
  const appended = await deNghi.sua(USER, withNote, 'Bổ sung lý do là kho chỉ còn một hộp dự phòng')
  assert.equal(appended.deNghi!.values.note, 'Mua 4 hộp mực cho Kho. Kho chỉ còn một hộp dự phòng')
  assert.equal(appended.deNghi!.values.soTien, 1_500_000)
  assert.match(appended.deNghi!.moTa!, /Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu\. Bổ sung lý do/)
  const replaced = await deNghi.sua(USER, appended.deNghi!, 'Sửa lý do thành thay hộp mực hỏng')
  assert.equal(replaced.deNghi!.values.note, 'Thay hộp mực hỏng')
})

test('sua asks back with clickable choices when an edit can match multiple fields, then applies the chosen field', async () => {
  const procs = [{ id: 'p:1:a', key: 'chi-phi', name: 'Đề nghị chi phí', description: '', fields: TWO_TEXT_FIELDS, steps: [] }]
  const deNghi = createDeNghi<typeof USER>({ gw: async () => [], bffToken: async () => 'svc', catalog: async () => procs, draftForm: async () => { throw new Error('offline') }, chat: async () => { throw new Error('offline') }, log: { warn() {} } })
  const base = { key: 'chi-phi', values: { title: 'Mua mực in', soTien: 1_500_000 } }

  // Ambiguous: does not specify Lý do vs Ghi chú
  const ask = await deNghi.sua(USER, base, 'Bổ sung thêm: cần giao trước thứ 6')
  assert.equal(ask.deNghi, null)
  assert.equal(ask.hoiLai!.can, 'truong_nhap')
  assert.ok(ask.luaChon!.length >= 2)
  assert.ok(ask.luaChon!.some((c) => c.nhan === 'Lý do'))
  assert.ok(ask.luaChon!.some((c) => c.nhan === 'Ghi chú'))

  // Choosing one option updates only that field and preserves soTien & title
  const chosen = ask.luaChon!.find((c) => c.nhan === 'Lý do')
  const done = await deNghi.sua(USER, base, chosen!.cau)
  assert.equal(done.deNghi!.values.lyDo, 'Cần giao trước thứ 6')
  assert.equal(done.deNghi!.values.ghiChu, undefined)
  assert.equal(done.deNghi!.values.soTien, 1_500_000)
  assert.equal(done.deNghi!.values.title, 'Mua mực in')
})

test('sua refuses if the signed-in user may not start the draft process', async () => {
  const deNghi = createDeNghi<typeof USER>({ gw: async () => [], bffToken: async () => 'svc', catalog: async () => [], draftForm: async () => ({}), chat: async () => ({}), log: { warn() {} } })
  const r = await deNghi.sua(USER, { key: 'mua-sam', values: { title: 'A' } }, 'Bổ sung lý do là cần gấp')
  assert.equal(r.deNghi, null)
  assert.match(r.answer.text, /không có quyền|không tìm thấy/i)
})

test('a date in a draft is typed as people write it, kept as YYYY-MM-DD and shown as dd/mm/yyyy', async () => {
  const fields = [FIELDS[0], { id: 'tuNgay', name: 'Từ ngày', type: 'date', writable: true, required: true }]
  const deNghi = createDeNghi<typeof USER>({ gw: async () => [], bffToken: async () => 'svc', catalog: async () => [{ ...PROCESSES[0], fields }] as never, draftForm: async () => ({}), chat: async () => ({}), log: { warn() {} } })
  const base = { processId: 'mua-sam:3:a', key: 'mua-sam', name: 'Đề nghị', values: { title: 'Nghỉ phép' }, muc: [], conThieu: [], buocDuyet: [], dieu: [], boi: 'ai' } as never
  const r = await deNghi.sua(USER, base, 'Đổi từ ngày thành 5/1/2027')
  assert.equal(r.deNghi!.values.tuNgay, '2027-01-05')
  assert.equal(r.deNghi!.muc.find((m) => m.id === 'tuNgay')!.giaTri, '05/01/2027')
  const bad = await deNghi.sua(USER, base, 'Đổi từ ngày thành 30/2/2027')
  assert.match(bad.answer.text, /Từ ngày.*25\/12\/2026/)
})

test('the draft card reads an amount as the server will', () => {
  const fields = [{ id: 'tien', name: 'Số tiền', type: 'long' }, { id: 'sl', name: 'Số lượng', type: 'long' }] as never
  assert.deepEqual(mucOf(fields, { tien: '12.000', sl: '1.200' }), mucOf(fields, { tien: 12000, sl: 1200 }))
})
