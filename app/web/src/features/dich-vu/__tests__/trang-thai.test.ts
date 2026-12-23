// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canhCua, gioPhut, theoDoi, type MoiTruong } from '../trang-thai.ts'
import type { PhieuTrangThai } from '../../../../../server/dich-vu/types.ts'

const p = (over: Partial<PhieuTrangThai>): PhieuTrangThai => ({ so: 'A-014', ma: 'ho-tich', dichVu: 'Hộ tịch', trangThai: 'cho', uuTien: false, capNhat: '2026-12-07T02:41:00.000Z', ...over })

test('one sentence per state', () => {
  assert.equal(canhCua(p({ truoc: 6 })).cau, 'Còn 6 người trước bạn')
  assert.equal(canhCua(p({ truoc: 0 })).cau, 'Sắp đến lượt bạn')
  assert.equal(canhCua(p({})).cau, 'Bạn đang trong hàng chờ')
  assert.deepEqual(canhCua(p({ truoc: 6, uocTinhPhut: 20 })).phu, ['Chờ khoảng 20 phút', 'Giữ trang này mở để được báo khi đến lượt. Nếu đang ở nơi khác, hãy có mặt trước khi đến lượt.'])
  assert.equal(canhCua(p({ trangThai: 'duoc-goi', quay: 'Quầy 3' })).cau, 'Mời bạn đến Quầy 3')
  assert.equal(canhCua(p({ trangThai: 'dang-xu-ly' })).cau, 'Hồ sơ đang được xử lý. Mời bạn ngồi chờ, số của bạn sẽ được gọi lại.')
  assert.deepEqual(canhCua(p({ trangThai: 'dang-xu-ly', truoc: 3, uocTinhPhut: 10 })).phu, [], 'no figure while the file is being handled')
  for (const t of ['xong', 'vang', 'huy', 'het-gio', 'tu-choi'] as const) {
    const c = canhCua(p({ trangThai: t }))
    assert.equal(c.conHieuLuc, false, t)
    assert.equal(c.nen, 'het', t)
    assert.ok(c.cau.length > 10 && !/token|hash/i.test(c.cau), t)
  }
})

test('cancelling is offered only while waiting; the step shows only when the server sends it', () => {
  assert.equal(canhCua(p({ truoc: 2 })).huyDuoc, true)
  assert.equal(canhCua(p({ trangThai: 'duoc-goi', quay: 'Quầy 3' })).huyDuoc, false)
  assert.equal(canhCua(p({ trangThai: 'dang-xu-ly' })).huyDuoc, false)
  assert.ok(canhCua(p({ truoc: 2, buoc: { ten: 'Khám', thu: 2, tong: 4 } })).phu.includes('Bước 2 trên 4: Khám'))
})

test('the clock is Vietnam time', () => assert.equal(gioPhut('2026-12-07T02:41:00.000Z'), '09:41'))

// A page whose timers and visibility the test drives by hand.
function trang() {
  let viec: (() => void) | null = null, an = false, hien: (() => void) | null = null
  const tre: number[] = []
  const moiTruong: MoiTruong = { hen: (f, ms) => { viec = f; tre.push(ms); return 1 }, huyHen: () => { viec = null }, an: () => an, khiHien: (f) => { hien = f; return () => { hien = null } } }
  const yen = () => new Promise((r) => setImmediate(r))
  return { moiTruong, tre, yen, hen: () => viec !== null, tick: async () => { const f = viec; viec = null; f?.(); await yen() }, an: (v: boolean) => { an = v }, hienLai: async () => { hien?.(); await yen() } }
}

test('it asks at once, then at the given pace', async () => {
  const t = trang(), nhan: unknown[] = []
  let n = 0
  theoDoi(async () => ++n, (kq) => { nhan.push(kq) }, { ms: 15_000, moiTruong: t.moiTruong })
  await t.yen()
  await t.tick()
  assert.deepEqual(nhan, [{ duLieu: 1 }, { duLieu: 2 }])
  assert.deepEqual(t.tre, [15_000, 15_000])
})

test('a failure keeps asking, slower each time up to the cap, and a success restores the pace', async () => {
  const t = trang()
  let hong = true, loi = 0
  theoDoi(async () => { if (hong) throw new Error('offline'); return 1 }, (kq) => { if ('loi' in kq) loi++ }, { ms: 15_000, toiDa: 60_000, moiTruong: t.moiTruong })
  await t.yen(); await t.tick(); await t.tick(); await t.tick()
  hong = false
  await t.tick()
  assert.equal(loi, 4)
  assert.deepEqual(t.tre, [30_000, 60_000, 60_000, 60_000, 15_000])
})

test('a final answer ends the asking; so does dung()', async () => {
  const a = trang()
  theoDoi(async () => 1, () => false, { moiTruong: a.moiTruong })
  await a.yen()
  assert.equal(a.hen(), false)
  const b = trang()
  const d = theoDoi(async () => 1, () => {}, { moiTruong: b.moiTruong })
  await b.yen()
  d.dung()
  assert.equal(b.hen(), false)
})

test('a hidden page asks nothing and asks at once when it is shown again', async () => {
  const t = trang()
  let n = 0
  t.an(true)
  theoDoi(async () => ++n, () => {}, { moiTruong: t.moiTruong })
  await t.yen()
  assert.equal(n, 0)
  assert.equal(t.hen(), false)
  t.an(false)
  await t.hienLai()
  assert.equal(n, 1)
  assert.equal(t.hen(), true)
})
