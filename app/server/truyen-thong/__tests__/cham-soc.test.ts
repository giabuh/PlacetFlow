// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CUA_SO_24H_MS,
  NUT_UU_DAI,
  coLichDangCho,
  dangTrongLichDayDu,
  dungLichChamSoc,
  lichMau,
  loaiSangDb,
  loaiTuDb,
  noiDungBuoc,
  quyetDinhBuoc,
  taoLichChamSoc,
  trong24h,
} from '../cham-soc.ts'
import type { GwFn } from '../nguon-tri-thuc.ts'
import type { ChamSocBuocRow } from '../types.ts'

test('lichMau trả đúng danh sách bước cho lịch 24h và lịch đầy đủ', () => {
  const l24 = lichMau('24h')
  assert.deepEqual(l24, [
    { buoc: 'nhac-3h', sauPhut: 180, loai: 'nhac' },
    { buoc: 'uu-dai-20h', sauPhut: 1200, loai: 'uu-dai' },
  ])

  const lFull = lichMau('day-du')
  assert.deepEqual(lFull, [
    { buoc: 'uu-dai-20h', sauPhut: 1200, loai: 'uu-dai' },
    { buoc: 'goi-dien-n2', sauPhut: 2880, loai: 'goi-dien' },
    { buoc: 'uu-dai-n3', sauPhut: 4320, loai: 'uu-dai' },
    { buoc: 'uu-dai-n7', sauPhut: 10080, loai: 'uu-dai' },
    { buoc: 'uu-dai-n14', sauPhut: 20160, loai: 'uu-dai' },
  ])

  // Returned arrays must be defensive copies
  l24[0].sauPhut = 999
  assert.equal(lichMau('24h')[0].sauPhut, 180)
})

test('quyetDinhBuoc: tuChoi ưu tiên cao nhất → bo-qua', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  const recent = '2026-12-18T10:00:00Z'

  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'nhac' },
      khachNhanCuoi: recent,
      dongYUuDai: true,
      coSdt: true,
      tuChoi: true,
      coNguoiGiu: true,
      now,
    }),
    'bo-qua',
  )
  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'goi-dien' },
      khachNhanCuoi: recent,
      dongYUuDai: false,
      coSdt: true,
      tuChoi: true,
      coNguoiGiu: false,
      now,
    }),
    'bo-qua',
  )
})

test('quyetDinhBuoc: có người đang giữ việc → tam-dung', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  const recent = '2026-12-18T10:00:00Z'

  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'nhac' },
      khachNhanCuoi: recent,
      dongYUuDai: false,
      coSdt: true,
      tuChoi: false,
      coNguoiGiu: true,
      now,
    }),
    'tam-dung',
  )
  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'goi-dien' },
      khachNhanCuoi: '2026-12-16T10:00:00Z',
      dongYUuDai: true,
      coSdt: true,
      tuChoi: false,
      coNguoiGiu: true,
      now,
    }),
    'tam-dung',
  )
})

test('quyetDinhBuoc: bước goi-dien → có SĐT thì lap-ho-so-goi, không SĐT thì bo-qua', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  const recent = '2026-12-18T11:00:00Z'

  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'goi-dien' },
      khachNhanCuoi: recent,
      dongYUuDai: true,
      coSdt: true,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'lap-ho-so-goi',
  )
  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'goi-dien' },
      khachNhanCuoi: recent,
      dongYUuDai: true,
      coSdt: false,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'bo-qua',
  )
})

test('quyetDinhBuoc: trong 24h kể từ khachNhanCuoi → gui', () => {
  const now = Date.parse('2026-12-19T09:59:59Z')
  const justInside = '2026-12-18T10:00:00Z' // 23h59m59s ago

  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'nhac' },
      khachNhanCuoi: justInside,
      dongYUuDai: false,
      coSdt: false,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'gui',
  )
  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'uu-dai' },
      khachNhanCuoi: '2026-12-18T14:00:00Z', // ~20h ago
      dongYUuDai: false,
      coSdt: true,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'gui',
  )
})

test('quyetDinhBuoc: ngoài 24h và đã đồng ý ưu đãi → gui-token', () => {
  const now = Date.parse('2026-12-19T10:00:00Z')
  const exact24h = '2026-12-18T10:00:00Z' // exact 24h = outside window

  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'uu-dai' },
      khachNhanCuoi: exact24h,
      dongYUuDai: true,
      coSdt: true,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'gui-token',
  )
  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'uu-dai' },
      khachNhanCuoi: null,
      dongYUuDai: true,
      coSdt: false,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'gui-token',
  )
})

test('quyetDinhBuoc: ngoài 24h, chưa đồng ý ưu đãi → có SĐT thì lap-ho-so-goi, không SĐT thì bo-qua', () => {
  const now = Date.parse('2026-12-20T10:00:00Z')
  const oldMsg = '2026-12-18T09:00:00Z' // 49h ago

  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'uu-dai' },
      khachNhanCuoi: oldMsg,
      dongYUuDai: false,
      coSdt: true,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'lap-ho-so-goi',
  )
  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'uu-dai' },
      khachNhanCuoi: oldMsg,
      dongYUuDai: false,
      coSdt: false,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'bo-qua',
  )
  assert.equal(
    quyetDinhBuoc({
      buoc: { loai: 'nhac' },
      khachNhanCuoi: 'invalid-date',
      dongYUuDai: false,
      coSdt: false,
      tuChoi: false,
      coNguoiGiu: false,
      now,
    }),
    'bo-qua',
  )
})

test('loaiSangDb và loaiTuDb ánh xạ an toàn với CHECK api.cham_soc_buoc.loai', () => {
  assert.equal(loaiSangDb('nhac'), 'messenger')
  assert.equal(loaiSangDb('uu-dai'), 'uu-dai')
  assert.equal(loaiSangDb('goi-dien'), 'goi-dien')

  assert.equal(loaiTuDb('messenger'), 'nhac')
  assert.equal(loaiTuDb('nhac'), 'nhac')
  assert.equal(loaiTuDb('uu-dai'), 'uu-dai')
  assert.equal(loaiTuDb('goi-dien'), 'goi-dien')
})

test('trong24h kiểm tra đúng ngưỡng 24 giờ và dữ liệu rỗng/lỗi', () => {
  assert.equal(CUA_SO_24H_MS, 24 * 3_600_000)
  const now = Date.parse('2026-12-19T10:00:00Z')
  assert.equal(trong24h('2026-12-18T10:00:01Z', now), true)
  assert.equal(trong24h('2026-12-18T10:00:00Z', now), false)
  assert.equal(trong24h(null, now), false)
  assert.equal(trong24h('not-a-date', now), false)
})

test('NUT_UU_DAI và noiDungBuoc tạo nội dung đúng tên khách và sản phẩm', () => {
  assert.deepEqual(
    NUT_UU_DAI.map((n) => n.payload),
    ['QR_DANG_KY', 'QR_NHAN_UU_DAI', 'QR_DUNG_CHAM_SOC'],
  )
  const msg1 = noiDungBuoc({ buoc: 'nhac-3h', loai: 'nhac' }, { hoTen: 'Nguyễn Văn Vũ', sanPham: 'IELTS 6.5', pageName: 'EduFlow' })
  assert.match(msg1, /Vũ/)
  assert.match(msg1, /IELTS 6\.5/)
  assert.match(msg1, /EduFlow/)
  const msgCall = noiDungBuoc({ buoc: 'goi-dien-n2', loai: 'goi-dien' }, { hoTen: 'Lê An', sanPham: 'TOEIC' })
  assert.match(msgCall, /Gọi điện/)
  assert.match(msgCall, /TOEIC/)
})

test('taoLichChamSoc, dungLichChamSoc, coLichDangCho và dangTrongLichDayDu làm việc đúng với bảng cham_soc_buoc', async () => {
  const rows: ChamSocBuocRow[] = []
  let seq = 0

  const gw: GwFn = async (_svc, path, opts) => {
    if (path === '/data/cham_soc_buoc' && opts?.method === 'POST') {
      const incoming = opts.body as Array<Omit<ChamSocBuocRow, 'id'>>
      for (const r of incoming) {
        rows.push({ id: `cs-${++seq}`, ...r })
      }
      return incoming
    }
    if (path.startsWith('/data/cham_soc_buoc?') && opts?.method === 'PATCH') {
      const m = /sender_id=eq\.([^&]+)/.exec(path)
      const sid = m ? decodeURIComponent(m[1]) : ''
      const patch = opts.body as Partial<ChamSocBuocRow>
      for (const r of rows) {
        if (r.sender_id === sid && (r.trang_thai === 'cho' || r.trang_thai === 'tam-dung')) {
          Object.assign(r, patch)
        }
      }
      return []
    }
    if (path.startsWith('/data/cham_soc_buoc?')) {
      const m = /sender_id=eq\.([^&]+)/.exec(path)
      const sid = m ? decodeURIComponent(m[1]) : ''
      return rows.filter((r) => r.sender_id === sid && (r.trang_thai === 'cho' || r.trang_thai === 'tam-dung'))
    }
    return []
  }

  const now = Date.parse('2026-12-18T00:00:00Z')

  // 1) Create '24h' schedule -> 2 steps (buoc 1 messenger +3h, buoc 2 uu-dai +20h)
  await taoLichChamSoc(gw, 'svc', 's-1', '24h', { hoTen: 'Trần Bình', sanPham: 'IELTS 6.5', now })
  const active24 = rows.filter((r) => r.sender_id === 's-1' && r.trang_thai === 'cho')
  assert.equal(active24.length, 2)
  assert.equal(active24[0].buoc, 1)
  assert.equal(active24[0].loai, 'messenger')
  assert.equal(active24[0].gui_luc, '2026-12-18T03:00:00.000Z')
  assert.equal(active24[1].buoc, 2)
  assert.equal(active24[1].loai, 'uu-dai')
  assert.equal(active24[1].gui_luc, '2026-12-18T20:00:00.000Z')
  assert.equal(await coLichDangCho(gw, 'svc', 's-1'), true)
  assert.equal(await dangTrongLichDayDu(gw, 'svc', 's-1'), false)

  // 1b) Calling taoLichChamSoc with replace: false while cho steps exist must NOT duplicate
  await taoLichChamSoc(gw, 'svc', 's-1', '24h', { hoTen: 'Trần Bình', sanPham: 'IELTS 6.5', now, replace: false })
  const stillTwo = rows.filter((r) => r.sender_id === 's-1' && r.trang_thai === 'cho')
  assert.equal(stillTwo.length, 2, 'replace: false must not duplicate existing cho steps')

  // 2) Replace with 'day-du' schedule -> old 24h steps cancelled, 5 full steps inserted
  await taoLichChamSoc(gw, 'svc', 's-1', 'day-du', { hoTen: 'Trần Bình', sanPham: 'IELTS 6.5', now, replace: true })
  const cancelled = rows.filter((r) => r.sender_id === 's-1' && r.trang_thai === 'bo-qua')
  assert.equal(cancelled.length, 2)
  const activeFull = rows.filter((r) => r.sender_id === 's-1' && r.trang_thai === 'cho')
  assert.equal(activeFull.length, 5)
  assert.deepEqual(
    activeFull.map((r) => ({ buoc: r.buoc, loai: r.loai, gui_luc: r.gui_luc })),
    [
      { buoc: 2, loai: 'uu-dai', gui_luc: '2026-12-18T20:00:00.000Z' },
      { buoc: 3, loai: 'goi-dien', gui_luc: '2026-12-20T00:00:00.000Z' },
      { buoc: 4, loai: 'uu-dai', gui_luc: '2026-12-21T00:00:00.000Z' },
      { buoc: 5, loai: 'uu-dai', gui_luc: '2026-12-25T00:00:00.000Z' },
      { buoc: 6, loai: 'uu-dai', gui_luc: '2027-01-01T00:00:00.000Z' },
    ],
  )
  assert.equal(await dangTrongLichDayDu(gw, 'svc', 's-1'), true)

  // 3) Stop nurture -> no pending steps, no longer in day-du
  await dungLichChamSoc(gw, 'svc', 's-1', 'Khách nhắn lại')
  assert.equal(await coLichDangCho(gw, 'svc', 's-1'), false)
  assert.equal(await dangTrongLichDayDu(gw, 'svc', 's-1'), false)
  assert.ok(activeFull.every((r) => r.trang_thai === 'bo-qua' && r.ket_qua === 'Khách nhắn lại'))
})

test('dungLichChamSoc: mặc định nuốt lỗi PostgREST, còn strict=true phải ném lỗi để route báo 5xx', async () => {
  const failingGw: GwFn = async () => {
    throw new Error('PostgREST connection failed')
  }
  await assert.doesNotReject(() => dungLichChamSoc(failingGw, 'svc', 's-err', 'Dừng'))
  await assert.rejects(
    () => dungLichChamSoc(failingGw, 'svc', 's-err', 'Dừng', { strict: true }),
    /PostgREST connection failed/,
  )
})
