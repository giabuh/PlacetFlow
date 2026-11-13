// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDeNghi, theoTuKhoa } from '../de-nghi.js'

const FIELDS = [
  { id: 'title', name: 'Tiêu đề', type: 'string', writable: true, required: true },
  { id: 'soTien', name: 'Số tiền', type: 'long', writable: true, required: true },
  { id: 'baoGia', name: 'Báo giá', type: 'string', writable: true, required: true },
]
const PROCESSES = [
  { id: 'mua-sam:3:a', key: 'mua-sam', name: 'Đề nghị mua sắm', description: 'Mua thiết bị, vật tư, laptop', fields: FIELDS,
    steps: [{ name: 'Trưởng phòng duyệt' }, { name: 'Kế toán kiểm tra' }] },
  { id: 'cong-tac:1:b', key: 'cong-tac', name: 'Đề nghị công tác', description: 'Đi công tác, đặt xe, khách sạn', fields: FIELDS, steps: [] },
]
const USER = { username: 'nv.mkt', roles: ['nhan-vien'] }

function harness({ pick, draft = async () => ({ title: 'Mua 5 laptop', soTien: 80_000_000 }), links = [{ ma: 'quy-che-chi', ref: 'Điều 5' }] } = {}) {
  const asked = []
  const gw = async (_t, path) => {
    asked.push(path)
    if (path.startsWith('/data/quy_che_lien_ket?')) return links
    if (path.startsWith('/data/quy_che_dieu?')) return [{ ma: 'quy-che-chi', ref: 'Điều 5', tieu_de: 'Thẩm quyền phê duyệt chi' }]
    throw new Error(`unexpected ${path}`)
  }
  const chat = async () => {
    if (pick instanceof Error) throw pick
    return { tool_calls: [{ function: { name: 'chon_quy_trinh', arguments: JSON.stringify(pick) } }] }
  }
  const deNghi = createDeNghi({ gw, bffToken: async () => 'svc', catalog: async () => PROCESSES, draftForm: draft, chat, log: { warn() {} } })
  return { deNghi, asked }
}

test('the model picks the process; the draft, what is missing, the review steps and the linked clause come with it', async () => {
  const { deNghi, asked } = harness({ pick: { ma: 'mua-sam', chac_chan: true } })
  const out = await deNghi.soan(USER, 'Mua 5 laptop cho phòng Marketing khoảng 80 triệu')
  assert.deepEqual(out, { processId: 'mua-sam:3:a', key: 'mua-sam', name: 'Đề nghị mua sắm', values: { title: 'Mua 5 laptop', soTien: 80_000_000 },
    conThieu: ['Báo giá'], buocDuyet: ['Trưởng phòng duyệt', 'Kế toán kiểm tra'], dieu: [{ ma: 'quy-che-chi', ref: 'Điều 5', tieuDe: 'Thẩm quyền phê duyệt chi' }], boi: 'ai' })
  assert.ok(asked[0].includes('quy_trinh=eq.mua-sam') && asked[0].includes('trang_thai=eq.dong-y'))
})

test('an unsure model, or none, leaves it to the words of the names; nothing fits: null', async () => {
  assert.equal((await harness({ pick: { ma: 'cong-tac', chac_chan: false } }).deNghi.soan(USER, 'Mua laptop')).key, 'mua-sam')
  const off = await harness({ pick: new Error('down') }).deNghi.soan(USER, 'Đặt xe đi công tác Đà Nẵng')
  assert.deepEqual([off.key, off.boi], ['cong-tac', 'tu-khoa'])
  assert.equal(await harness({ pick: { ma: '' } }).deNghi.soan(USER, 'Xin chào'), null)
  assert.equal(theoTuKhoa('xin chào', PROCESSES), null)
})

test('a draft the model cannot fill still opens, empty; unreadable links give no clause', async () => {
  const { deNghi } = harness({ pick: { ma: 'mua-sam' }, draft: async () => { throw new Error('busy') }, links: null })
  const out = await deNghi.soan(USER, 'Mua laptop')
  assert.deepEqual([out.values, out.conThieu, out.dieu], [{}, ['Tiêu đề', 'Số tiền', 'Báo giá'], []])
})

test('a draft the model says does not fit the form (422) opens the form empty', async () => {
  const { deNghi } = harness({ pick: { ma: 'mua-sam' }, draft: async () => { throw Object.assign(new Error('Mô tả chưa khớp biểu mẫu'), { status: 422 }) } })
  const out = await deNghi.soan(USER, 'Mua laptop')
  assert.deepEqual([out.key, out.values], ['mua-sam', {}])
})
