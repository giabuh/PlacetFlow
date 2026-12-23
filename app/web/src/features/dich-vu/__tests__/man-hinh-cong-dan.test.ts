// SPDX-License-Identifier: Apache-2.0
// The citizen screens as HTML strings: labels, sentences and what must never be there. Sizes, scrolling and clicks are
// checked in a browser (web/dev/shots.mts, section cong-dan).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mts'
import type { PhieuTrangThai, TruongCongKhai } from '../../../../../server/dich-vu/types.ts'

const CCCD: TruongCongKhai = { id: 'cccd', ten: 'Số căn cước công dân', kieu: 'string', batBuoc: true, goiY: '12 số trên thẻ căn cước', caNhan: { kind: 'cccd', chars: 'digits', min: 12, max: 12 } }
const TEN: TruongCongKhai = { id: 'hoTen', ten: 'Họ và tên', kieu: 'string', batBuoc: true, caNhan: {} }
const viec = (n: number): TruongCongKhai => ({ id: 'viec', ten: 'Việc cần làm', kieu: 'enum', batBuoc: false, giaTri: Array.from({ length: n }, (_, i) => ({ id: `v${i}`, ten: `Việc ${i + 1}` })) })
const form = (props: Record<string, unknown> = {}) => renderSfc('features/dich-vu/LaySoForm.vue', { truong: [CCCD, TEN], nhanNut: 'Lấy số thứ tự', nhanDangGui: 'Đang lấy số thứ tự…', ...props })
const dem = (html: string, sub: string): number => html.split(sub).length - 1
const phieu = (over: Partial<PhieuTrangThai> = {}): PhieuTrangThai => ({ so: 'A-014', ma: 'ho-tich', dichVu: 'Hộ tịch', trangThai: 'cho', truoc: 6, uuTien: false, capNhat: '2026-12-07T02:41:00.000Z', ...over })
const the = (p: PhieuTrangThai, props: Record<string, unknown> = {}) => renderSfc('features/dich-vu/ThePhieu.vue', { phieu: p, capNhatLuc: '09:41', matMang: false, dangHuy: false, ...props })

test('every field has a visible label tied to it, a plain hint, and no placeholder', async () => {
  const html = await form()
  assert.ok(html.includes('for="cd-cccd"') && html.includes('Số căn cước công dân'))
  assert.ok(html.includes('for="cd-hoTen"') && html.includes('Họ và tên'))
  assert.ok(html.includes('12 số trên thẻ căn cước'))
  assert.equal(dem(html, 'placeholder='), 0)
})

test('the number field opens the numeric keypad, counts what was typed and is not remembered by the browser', async () => {
  const html = await form()
  const o = tagWith(html, 'id="cd-cccd"')
  assert.ok(o.includes('inputmode="numeric"'))
  assert.ok(o.includes('autocomplete="off"'))
  assert.ok(html.includes('0/12 số'))
  assert.ok(!tagWith(html, 'id="cd-hoTen"').includes('inputmode'))
})

test('the button is never greyed out; while sending it says so', async () => {
  const idle = await form()
  assert.ok(idle.includes('Lấy số thứ tự'))
  assert.equal(dem(idle, 'disabled'), 0)
  const busy = await form({ dangGui: true })
  assert.ok(busy.includes('Đang lấy số thứ tự…') && busy.includes('aria-busy="true"'))
  assert.equal(dem(busy, 'disabled'), 0)
})

test('an error of the server sits under its own field', async () => {
  const html = await form({ loiMayChu: { cccd: 'Số căn cước công dân cần đủ 12 số.' } })
  assert.ok(tagWith(html, 'id="cd-cccd"').includes('aria-invalid="true"'))
  assert.ok(tagWith(html, 'id="cd-cccd-loi"').includes('role="alert"'))
  assert.ok(!tagWith(html, 'id="cd-hoTen"').includes('aria-invalid="'))
})

test('a short choice is a list of large rows, a long one a native picker; an optional field says so', async () => {
  const it = await form({ truong: [viec(3)] })
  assert.equal(dem(it, 'type="radio"'), 3)
  assert.equal(dem(it, '<select'), 0)
  assert.ok(it.includes('(không bắt buộc)'))
  const nhieu = await form({ truong: [viec(9)] })
  assert.equal(dem(nhieu, 'type="radio"'), 0)
  assert.equal(dem(nhieu, '<option'), 10)
})

test('the list of services: one large row each, linking to its page, with one state, the ones to use now first', async () => {
  const gio = { gioMo: '07:30', gioDong: '17:00' }
  const html = await renderSfc('features/dich-vu/DanhSach.vue', { luc: '18:00', dichVu: [
    { ma: 'tu-phap', ten: 'Tư pháp', moCua: false, conTuXa: 20, ...gio }, { ma: 'dat-dai', ten: 'Đất đai', moCua: true, conTuXa: 0, ...gio }, { ma: 'ho-tich', ten: 'Hộ tịch', moCua: true, conTuXa: 12, ...gio }] })
  assert.deepEqual([...html.matchAll(/href="\/dich-vu\/([\w-]+)"/g)].map((m) => m[1]), ['ho-tich', 'dat-dai', 'tu-phap'])
  assert.ok(html.includes('Đang nhận số') && html.includes('còn lấy tại quầy') && html.includes('Mở lại lúc 07:30'))
  assert.ok(!html.includes('Còn 20 số'), 'a closed service does not offer numbers')
  const rong = await renderSfc('features/dich-vu/DanhSach.vue', { dichVu: [] })
  assert.ok(rong.includes('Mời bạn đến trực tiếp'))
})

test('a form that asks for the identity number says what it is for', async () => {
  assert.ok((await form()).includes('để gọi đúng người tại quầy'))
  assert.ok(!(await form({ truong: [TEN] })).includes('Số căn cước dùng để'))
})

test('waiting: the number, one sentence, and a way to cancel', async () => {
  const html = await the(phieu())
  assert.ok(html.includes('A-014') && html.includes('Còn 6 người trước bạn') && html.includes('Cập nhật lúc 09:41'))
  assert.ok(html.includes('Hủy số này') && html.includes('Giữ số'))
  assert.ok(!html.includes('Lấy số mới'))
  assert.ok(html.includes('Đang chờ'), 'the state is a word, not a colour alone')
})

test('called: where to go, and no cancelling any more', async () => {
  const html = await the(phieu({ trangThai: 'duoc-goi', quay: 'Quầy 3', truoc: undefined }))
  assert.ok(html.includes('Mời bạn đến Quầy 3') && html.includes('Đến lượt bạn'))
  assert.ok(!html.includes('Hủy số này'))
})

test('ended: one sentence and one way back to the service page', async () => {
  const html = await the(phieu({ trangThai: 'vang', truoc: undefined }))
  assert.ok(html.includes('bạn không có mặt') && html.includes('href="/dich-vu/ho-tich"') && html.includes('Lấy số mới'))
  assert.ok(!html.includes('Hủy số này'))
})

test('without a network the last number stays and the page says it is trying', async () => {
  const html = await the(phieu(), { matMang: true })
  assert.ok(html.includes('A-014') && html.includes('Mất mạng, đang thử lại'))
  assert.ok(!html.includes('Cập nhật lúc'))
})
