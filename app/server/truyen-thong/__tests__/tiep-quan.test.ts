// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canGapNguoi, chonNguoiGiu, hetHanGiu, laDongYUuDai, laTuChoiChamSoc, quyenGuiTin } from '../tiep-quan.ts'
import { LICH_MAC_DINH, quyetDinhBuoc, taoLichChamSoc, trong24h } from '../cham-soc.ts'
import { laTinNhanVienTuAppFb, ghiNhanMidBot } from '../facebook.ts'
import { buildApp } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import type { HoiThoaiRow } from '../types.ts'

test('canGapNguoi detects requests for a real person and complaints, ignores ordinary price questions', () => {
  assert.equal(canGapNguoi('Cho mình gặp người tư vấn trực tiếp được không'), 'Khách xin gặp người tư vấn')
  assert.equal(canGapNguoi('cho minh noi chuyen voi nhan vien'), 'Khách xin gặp người tư vấn')
  assert.equal(canGapNguoi('Mình chuyển khoản rồi mà chưa thấy xác nhận'), 'Khách hỏi xác nhận chuyển khoản')
  assert.match(String(canGapNguoi('Tôi muốn khiếu nại')), /phàn nàn/)
  assert.equal(canGapNguoi('Khóa IELTS học phí bao nhiêu vậy?'), null)
  assert.equal(laTuChoiChamSoc('Dừng'), true)
  assert.equal(laTuChoiChamSoc('Không nhận nữa'), true)
  assert.equal(laTuChoiChamSoc('Dừng lại cho mình hỏi giá'), true)
  assert.equal(laTuChoiChamSoc('Học phí bao nhiêu'), false)
  assert.equal(laDongYUuDai('Nhận ưu đãi qua Messenger'), true)
  assert.equal(laDongYUuDai('x', 'QR_NHAN_UU_DAI'), true)
})

test('chonNguoiGiu prefers previous consultant, then same branch with least load, and respects availability + cap', () => {
  const roster = [
    { username: 'thanh', chiNhanh: 'Bình Thạnh' },
    { username: 'hung', chiNhanh: 'Quận 1' },
    { username: 'lan', chiNhanh: 'Quận 1' },
  ]
  const sanSang = new Set(['thanh', 'hung', 'lan'])
  const dangGiu = new Map([['hung', 3], ['lan', 1], ['thanh', 5]])
  assert.equal(chonNguoiGiu({ roster, sanSang, dangGiu, chiNhanh: 'Quận 1', gioiHan: 5 }), 'lan')
  assert.equal(chonNguoiGiu({ roster, sanSang, dangGiu, chiNhanh: 'Quan 1', nguoiCu: 'hung', gioiHan: 5 }), 'hung')
  // previous consultant is full (5/5) -> fall back to branch pool
  assert.equal(chonNguoiGiu({ roster, sanSang, dangGiu, chiNhanh: 'Bình Thạnh', nguoiCu: 'thanh', gioiHan: 5 }), 'lan')
  // nobody available
  assert.equal(chonNguoiGiu({ roster, sanSang: new Set(), dangGiu, gioiHan: 5 }), '')
})

test('quyenGuiTin lets only the holder type; hetHanGiu hands back after silence', () => {
  assert.equal(quyenGuiTin({ trang_thai: 'nhan-vien', nguoi_giu: 'thanh' }, 'thanh').duocGui, true)
  const other = quyenGuiTin({ trang_thai: 'nhan-vien', nguoi_giu: 'hung' }, 'thanh')
  assert.equal(other.duocGui, false)
  assert.match(other.lyDo, /hung đang tư vấn/)
  assert.equal(quyenGuiTin({ trang_thai: 'tu-dong', nguoi_giu: '' }, 'thanh').duocGui, false)
  const now = Date.parse('2026-12-18T10:00:00Z')
  assert.equal(hetHanGiu({ trang_thai: 'nhan-vien', nguoi_giu: 'thanh', nv_tra_loi_cuoi: '2026-12-18T09:20:00Z', giao_luc: '2026-12-18T09:00:00Z' }, 30, now), true)
  assert.equal(hetHanGiu({ trang_thai: 'nhan-vien', nguoi_giu: 'thanh', nv_tra_loi_cuoi: '2026-12-18T09:45:00Z', giao_luc: null }, 30, now), false)
})

test('nurture schedule has 6 steps and respects the 24h window, opt-in, holder and phone availability', () => {
  const now = Date.parse('2026-12-18T00:00:00Z')
  const steps = taoLichChamSoc('psid_1', { hoTen: 'Nguyễn Văn Vũ', sp: null, pageName: 'EduFlow' }, now)
  assert.equal(steps.length, LICH_MAC_DINH.length)
  assert.equal(steps[0].gui_luc, '2026-12-18T03:00:00.000Z')
  assert.match(steps[0].noi_dung, /Vũ/)
  const base = { trang_thai: 'tu-dong' as const, tu_choi_cham_soc: false, dong_y_uu_dai: false }
  const inWindow = { ...base, khach_nhan_cuoi: new Date(now - 2 * 3_600_000).toISOString() }
  const outWindow = { ...base, khach_nhan_cuoi: new Date(now - 30 * 3_600_000).toISOString() }
  assert.equal(trong24h(inWindow.khach_nhan_cuoi, now), true)
  assert.deepEqual(quyetDinhBuoc({ loai: 'messenger' }, inWindow, false, now), { hanhDong: 'gui', kenh: 'trong-24h' })
  assert.equal(quyetDinhBuoc({ loai: 'uu-dai' }, outWindow, false, now).hanhDong, 'bo-qua')
  assert.equal(quyetDinhBuoc({ loai: 'uu-dai' }, outWindow, true, now).hanhDong, 'viec')
  assert.deepEqual(quyetDinhBuoc({ loai: 'uu-dai' }, { ...outWindow, dong_y_uu_dai: true }, false, now), { hanhDong: 'gui', kenh: 'uu-dai-da-dong-y' })
  assert.equal(quyetDinhBuoc({ loai: 'messenger' }, { ...inWindow, trang_thai: 'nhan-vien' }, false, now).hanhDong, 'hoan')
  assert.equal(quyetDinhBuoc({ loai: 'messenger' }, { ...inWindow, tu_choi_cham_soc: true }, false, now).hanhDong, 'bo-qua')
  assert.equal(quyetDinhBuoc({ loai: 'goi-dien' }, inWindow, true, now).hanhDong, 'viec')
})

test('laTinNhanVienTuAppFb ignores echoes of our own sends (mid or app_id) and flags Page-app replies', () => {
  ghiNhanMidBot('m_bot_1')
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_bot_1', app_id: 263902037430900 }, '1261207806131710'), false)
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_x', app_id: 1261207806131710 }, '1261207806131710'), false)
  assert.equal(laTinNhanVienTuAppFb({ mid: 'm_staff', app_id: 263902037430900 }, '1261207806131710'), true)
})

function user(username: string, roles: string[] = ['nhan-vien']): AuthUser {
  return {
    id: `u-${username}`, token: `tok-${username}`, username, name: username,
    exp: Math.floor(Date.now() / 1000) + 3600, azp: 'placetflow-web', roles,
    email: `${username}@example.com`, firstName: username, lastName: '', acr: null, authTime: null, sid: null,
  }
}

test('inbox claim is first-click-wins (409 for the second) and only the holder can send', async (t) => {
  const state: HoiThoaiRow = {
    sender_id: 'psid_42', ho_ten: 'Đỗ Hà', bai_id: null, san_pham: '', chi_nhanh: '', che_do: 'sandbox',
    trang_thai: 'cho-nguoi', nguoi_giu: '', ly_do_cho: 'Khách xin gặp người tư vấn', giao_luc: new Date().toISOString(),
    khach_nhan_cuoi: null, nv_tra_loi_cuoi: null, nhan_tu_app_fb: false, xin_nhan_boi: '', dong_y_uu_dai: false,
    uu_dai_token: '', tu_choi_cham_soc: false, tao_luc: '', cap_nhat_luc: '',
  }
  const sent: Array<Record<string, unknown>> = []
  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) return [{ che_do: 'sandbox', page_name: 'EduFlow' }]
    if (path.startsWith('/data/hoi_thoai?sender_id=eq.psid_42')) {
      if (opts?.method === 'PATCH') {
        const m = /nguoi_giu=in\.\(([^)]*)\)/.exec(decodeURIComponent(path))
        if (m) {
          const allowed = m[1].split(',').map((s) => s.replace(/"/g, ''))
          if (!allowed.includes(state.nguoi_giu)) return []
        }
        Object.assign(state, opts.body)
        return [{ ...state }]
      }
      return [{ ...state }]
    }
    if (path === '/data/tuong_tac_fb' && opts?.method === 'POST') { sent.push(opts.body ?? {}); return [] }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  let current = user('thanh')
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => current,
  })
  t.after(() => app.close())

  const first = await app.inject({ method: 'POST', url: '/api/truyen-thong/hop-thu/psid_42/nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(first.statusCode, 200, first.body)
  assert.equal(state.nguoi_giu, 'thanh')
  assert.equal(state.trang_thai, 'nhan-vien')

  current = user('hung')
  const second = await app.inject({ method: 'POST', url: '/api/truyen-thong/hop-thu/psid_42/nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(second.statusCode, 409)
  assert.match(JSON.parse(second.body).message, /thanh vừa nhận/)

  const blocked = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hop-thu/psid_42/gui', headers: { authorization: 'Bearer x' }, payload: { noiDung: 'Chào chị' },
  })
  assert.equal(blocked.statusCode, 403)
  assert.equal(sent.length, 0)

  current = user('thanh')
  const ok = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hop-thu/psid_42/gui', headers: { authorization: 'Bearer x' }, payload: { noiDung: 'Dạ em chào chị Hà' },
  })
  assert.equal(ok.statusCode, 200, ok.body)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].chieu, 'ra')
  assert.match(String(sent[0].sender_name), /Nhân viên/)
})
