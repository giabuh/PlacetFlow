// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { LY_DO, coHang, docQuay, duocBaoVang, ghiQuay, tongCho } from '../hang-cho.ts'
import { LY_DO_UU_TIEN } from '../../../../../server/hang-cho/routes.ts'
import type { DangGoi, HangCho } from '../../../../../server/dich-vu/types.ts'

const goi = (over: Partial<DangGoi> = {}): DangGoi => ({ taskId: 't1', so: 'A-014', tieuDe: 'Hộ tịch', buoc: 'Tiếp nhận', quay: 'Quầy 3', goiLuc: '2026-12-07T02:41:00.000Z', goiLai: 0, uuTien: false, coPhieu: true, doiChieu: null, chuyenToi: [], ...over })
const hang = (over: Partial<HangCho> = {}): HangCho => ({ nhom: [{ ma: 'quay-ho-tich', cho: 3, uuTien: 1 }], dangGoi: null, cho: [{ so: 'A-015', tieuDe: 'Hộ tịch', uuTien: true, taoLuc: '2026-12-07T02:30:00.000Z' }], ...over })
const ROLES = [{ ma: 'quay-ho-tich', ten: 'Quầy hộ tịch' }, { ma: 'quay-tu-phap', ten: 'Quầy tư pháp' }]
const ve = (props: Record<string, unknown>) => renderSfc('features/hang-cho/QuayGoi.vue', { hang: hang(), quay: 'Quầy 3', roles: ROLES, ...props })
// The filled blue button of the design system: one per state.
const chinh = (html: string): number => html.split('border-blue bg-blue ').length - 1

test('the counter name is kept on this machine, trimmed and at most 40 characters', () => {
  const m = new Map<string, string>()
  const kho = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } as unknown as Storage
  assert.equal(docQuay(kho), '')
  assert.equal(ghiQuay(kho, '  Quầy 3  '), 'Quầy 3')
  assert.equal(docQuay(kho), 'Quầy 3')
  assert.equal(ghiQuay(kho, 'x'.repeat(60)).length, 40)
  assert.equal(docQuay(null), '')
})

test('who has a line, how many wait, when "did not come" is offered, which reasons a priority takes', () => {
  assert.equal(tongCho(hang({ nhom: [{ ma: 'a', cho: 3, uuTien: 1 }, { ma: 'b', cho: 2, uuTien: 0 }] })), 5)
  assert.equal(coHang(null), false)
  assert.equal(coHang(hang({ nhom: [] })), false)
  assert.equal(coHang(hang({ nhom: [], dangGoi: goi() })), true)
  assert.equal(coHang(hang({ nhom: [{ ma: 'a', cho: 0, uuTien: 0 }] })), true, 'an empty line is still a line')
  assert.equal(duocBaoVang(goi()), false, 'call again once first')
  assert.equal(duocBaoVang(goi({ goiLai: 1 })), true)
  assert.equal(duocBaoVang(goi({ goiLai: 2, coPhieu: false })), false, 'an internal task has no number to close')
  assert.deepEqual(Object.fromEntries(LY_DO), LY_DO_UU_TIEN, 'the list is the server\'s: it refuses any other reason')
})

test('first the page asks which counter this is', async () => {
  const html = await ve({ quay: '' })
  assert.ok(html.includes('id="hc-quay"'))
  assert.ok(!html.includes('Gọi số tiếp theo'))
  assert.equal(chinh(html), 1)
})

test('nobody called: one main button, how many wait, who is next', async () => {
  const html = await ve({})
  assert.ok(html.includes('Gọi số tiếp theo') && html.includes('3 người đang chờ'))
  assert.ok(html.includes('Quầy hộ tịch') && html.includes('A-015') && html.includes('Ưu tiên'))
  assert.ok(!html.includes('Xong'))
  assert.equal(chinh(html), 1)
  assert.ok((await ve({ hang: hang({ nhom: [{ ma: 'quay-ho-tich', cho: 0, uuTien: 0 }], cho: [] }) })).includes('Chưa có ai chờ'))
})

test('a number at the counter: "Xong" is the one main button; calling the next waits for it', async () => {
  const html = await ve({ hang: hang({ dangGoi: goi() }), viec: { id: 't1', details: [{ id: 'hoTen', name: 'Họ và tên', value: 'N. V. An' }], form: [{ id: 'ketQua', name: 'Kết quả', type: 'string', writable: true }] } })
  assert.ok(html.includes('A-014') && html.includes('Tiếp nhận') && html.includes('09:41'))
  assert.ok(html.includes('Họ và tên') && html.includes('N. V. An') && html.includes('id="f-ketQua"'))
  assert.ok(html.includes('Xong') && html.includes('Gọi lại') && html.includes('Trả về hàng') && html.includes('Đánh dấu ưu tiên') && html.includes('Đối chiếu căn cước'))
  assert.ok(!html.includes('Gọi số tiếp theo'))
  assert.ok(!html.includes('Không đến') && !html.includes('Chuyển sang nơi khác'))
  assert.equal(chinh(html), 1)
})

test('"Xong" sends an amount as digits, as the form reads it', async () => {
  const sent: unknown[] = []
  const page = await mountSfc('features/hang-cho/QuayGoi.vue', { hang: hang({ dangGoi: goi() }), quay: 'Quầy 3', roles: ROLES, onXong: (v: unknown) => sent.push(v),
    viec: { id: 't1', details: [], form: [{ id: 'lePhi', name: 'Lệ phí', type: 'long', writable: true, value: '12.500.000' }, { id: 'ma', name: 'Mã', type: 'string', writable: true, value: '1.200' }] } })
  await page.press('Xong')
  assert.deepEqual(sent, [{ lePhi: '12500000', ma: '1.200' }])
})

test('what depends on the number: absent after a repeat call, transfer when there is somewhere to send, checks only for a public number', async () => {
  const lai = await ve({ hang: hang({ dangGoi: goi({ goiLai: 1, chuyenToi: ['quay-tu-phap'], uuTien: true, doiChieu: 'khop' }) }) })
  assert.ok(lai.includes('Không đến') && lai.includes('Chuyển sang nơi khác') && lai.includes('đã gọi lại 1 lần') && lai.includes('Căn cước khớp'))
  assert.ok(!lai.includes('Đánh dấu ưu tiên'), 'already a priority')
  const noiBo = await ve({ hang: hang({ dangGoi: goi({ so: null, tieuDe: 'Máy in hỏng', coPhieu: false, goiLai: 3 }) }) })
  assert.ok(noiBo.includes('Máy in hỏng'))
  assert.ok(!noiBo.includes('Không đến') && !noiBo.includes('Đối chiếu căn cước'))
})
