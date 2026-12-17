// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tachSoTienVnd } from '../kiem-soat.ts'
import { chonNhanVienTuVan, trichThongTinKhach, xayQuickReplies, xuLyBinhLuan, xuLyTinNhanKhach } from '../luong-khach.ts'
import type { BaiTruyenThongRow, SanPhamTriThuc, TruyenThongCauHinh } from '../types.ts'

const CAU_HINH: TruyenThongCauHinh = {
  che_do: 'sandbox',
  page_id: '',
  page_name: 'PlacetFlow Official',
  nguon_slug: 'san_pham',
  quy_che_ma: 'quy-che-truyen-thong',
  quy_trinh_duyet: 'duyet-truyen-thong',
  quy_trinh_khach: 'tu-van-khach-hang',
  nguoi_nhan_mac_dinh: 'nv.kinhdoanh',
  giong_van: 'Thân thiện, chính xác',
  tu_cam: ['cam kết 100%', 'rẻ nhất thị trường'],
  mau_tra_loi_cong_khai: 'Cảm ơn bạn đã quan tâm! Mình đã nhắn riêng báo giá chi tiết cho bạn rồi nhé!',
  mau_du_phong: 'Cảm ơn bạn đã nhắn tin! Vui lòng để lại SĐT để chuyên viên tư vấn gửi báo giá chính xác.',
  brief_mau: [],
}

const SAN_PHAM: SanPhamTriThuc[] = [
  {
    id: 'SP-01',
    ten: 'Gói Kho Pro',
    gia: 4_500_000,
    giaHienThi: '4.500.000đ',
    uuDai: 'Giảm 10% khi ký năm',
    chiNhanh: 'TP.HCM',
    moTa: 'Quản lý tồn kho đa chi nhánh',
    hotline: '19006363',
    raw: { url: 'https://placetflow.vn/kho-pro' },
  },
  {
    id: 'SP-02',
    ten: 'Gói Bán Hàng Plus',
    gia: 2_900_000,
    giaHienThi: '2.900.000đ',
    uuDai: '',
    chiNhanh: 'Hà Nội',
    moTa: 'Đồng bộ đơn hàng và hóa đơn',
    hotline: '19006363',
    raw: { url: 'https://placetflow.vn/ban-hang' },
  },
]

const BAI: BaiTruyenThongRow = {
  id: '11111111-2222-3333-4444-555555555555',
  brief: 'Ra mắt Gói Kho Pro',
  nguon_slug: 'san_pham',
  san_pham_ids: ['SP-01'],
  san_pham_snapshot: SAN_PHAM,
  ban_a: 'Gói Kho Pro giá 4.500.000đ',
  ban_b: 'Gói Kho Pro ưu đãi 10%',
  phuong_an_chon: 'A',
  poster_key: null,
  poster_nguon: 'svg',
  poster_sha256: null,
  kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
  trang_thai: 'da-dang',
  che_do: 'sandbox',
  process_instance_id: 'pi-post-1',
  hop_den_seq: 10,
  fb_post_id: 'sbx_post_1',
  fb_permalink: '#/truyen-thong',
  loi_dang: null,
  tao_boi: 'nv.kinhdoanh',
  tao_luc: '2026-12-17T00:00:00Z',
  dang_luc: '2026-12-17T00:01:00Z',
  cap_nhat_luc: '2026-12-17T00:01:00Z',
}

test('trichThongTinKhach extracts Vietnamese name, normalized 10-digit phone, and branch', () => {
  const r = trichThongTinKhach('Mình là Minh Anh, SĐT 0912 345 678, muốn đăng ký gói Kho Pro chi nhánh TP.HCM')
  assert.equal(r.sdt, '0912345678')
  assert.equal(r.hoTen, 'Minh Anh')
  assert.ok(r.chiNhanh && r.chiNhanh.includes('TP.HCM'))
})

test('xuLyBinhLuan never leaks price publicly and sends exact EKG price privately', async () => {
  const inserted: unknown[] = []
  const fakeGw = async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (opts?.method === 'POST' && path.startsWith('/data/tuong_tac_fb')) {
      inserted.push(opts.body)
      return [opts.body]
    }
    return []
  }
  const out = await xuLyBinhLuan(
    {
      bai: BAI,
      cauHinh: CAU_HINH,
      sanPham: SAN_PHAM,
      quyChe: [],
      commentId: 'sbx_cmt_1',
      senderId: 'u_1',
      senderName: 'Khách Hỏi Giá',
      message: 'Gói Kho Pro giá sao shop?',
      cheDo: 'sandbox',
    },
    { gw: fakeGw, svc: 'svc' },
  )
  assert.equal(tachSoTienVnd(out.traLoiCongKhai).length, 0)
  assert.match(out.tinRieng, /4\.500\.000đ/)
  assert.equal(out.kiemSoatOk, true)
  assert.equal(inserted.length, 2)
})

test('xuLyTinNhanKhach intercepts hallucinated LLM price and falls back to deterministic EKG safe template', async () => {
  const fakeGw = async () => []
  const hallucinatingChat = async () => ({
    content: 'Chào bạn! Gói Kho Pro đang xả kho chỉ còn 1.999.000đ, cam kết 100% rẻ nhất thị trường!',
  })

  const res = await xuLyTinNhanKhach(
    {
      bai: BAI,
      cauHinh: CAU_HINH,
      sanPham: SAN_PHAM,
      quyChe: [],
      senderId: 'psid_test_1',
      senderName: 'Khách A',
      message: 'Gói Kho Pro giá bao nhiêu vậy shop?',
      nguonKenh: 'sandbox-chat',
    },
    {
      gw: fakeGw,
      svc: 'svc',
      chat: hallucinatingChat as never,
      startRequest: async () => ({ process_instance_id: 'pi-never' }),
    },
  )

  assert.equal(res.kiemSoat.trangThai, 'chan')
  assert.ok(res.kiemSoat.loi.length >= 2)
  assert.match(res.traLoi, /4\.500\.000đ/, 'safe fallback must carry real EKG price')
  assert.doesNotMatch(res.traLoi, /1\.999\.000/)
  assert.equal(res.lead, null)
})

test('xuLyTinNhanKhach creates Flowable lead when phone provided and deduplicates repeat message within 24h', async () => {
  const leadsStore: Array<Record<string, unknown>> = []
  const startedRequests: Array<{ username: string; processId: string; values: Record<string, unknown> }> = []

  const fakeGw = async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/data/khach_tu_kenh') && (!opts?.method || opts.method === 'GET')) {
      return leadsStore.filter((l) => path.includes(String(l.sdt)))
    }
    if (path.startsWith('/workflow/repository/process-definitions?key=tu-van-khach-hang')) {
      return { data: [{ id: 'tu-van-khach-hang:1:def-tv', key: 'tu-van-khach-hang' }] }
    }
    if (opts?.method === 'POST' && path.startsWith('/data/khach_tu_kenh')) {
      const row = { id: `lead-${leadsStore.length + 1}`, ...(opts.body as Record<string, unknown>), tao_luc: new Date().toISOString() }
      leadsStore.push(row)
      return [row]
    }
    return []
  }

  const startRequest = async (_svc: string, username: string, processId: string, values: unknown) => {
    startedRequests.push({ username, processId, values: values as Record<string, unknown> })
    return { process_instance_id: `pi-lead-${startedRequests.length}` }
  }

  const cleanChat = async () => ({
    content: 'Dạ Gói Kho Pro có giá 4.500.000đ. Mình đã ghi nhận thông tin của bạn!',
  })

  const first = await xuLyTinNhanKhach(
    {
      bai: BAI,
      cauHinh: CAU_HINH,
      sanPham: SAN_PHAM,
      quyChe: [],
      senderId: 'psid_minh',
      senderName: 'Minh',
      message: 'Mình là Minh, SĐT 0912 345 678, muốn đăng ký gói Kho Pro',
      nguonKenh: 'messenger',
    },
    { gw: fakeGw, svc: 'svc', chat: cleanChat as never, startRequest },
  )

  assert.equal(first.daTaoMoiLead, true)
  assert.ok(first.lead)
  assert.equal(first.lead!.sdt, '0912345678')
  assert.equal(first.lead!.process_instance_id, 'pi-lead-1')
  assert.equal(startedRequests.length, 1)
  assert.equal(startedRequests[0].username, 'nv.kinhdoanh')
  assert.equal(startedRequests[0].processId, 'tu-van-khach-hang:1:def-tv')
  assert.equal(startedRequests[0].values.sdt, '0912345678')

  const second = await xuLyTinNhanKhach(
    {
      bai: BAI,
      cauHinh: CAU_HINH,
      sanPham: SAN_PHAM,
      quyChe: [],
      senderId: 'psid_minh',
      senderName: 'Minh',
      message: 'Nhắc lại SĐT 0912 345 678 giúp mình nhé',
      nguonKenh: 'messenger',
    },
    { gw: fakeGw, svc: 'svc', chat: cleanChat as never, startRequest },
  )

  assert.equal(second.daTaoMoiLead, false, 'same sender+phone within 24h must be deduplicated')
  assert.equal(startedRequests.length, 1, 'startRequest must not be called twice')
  assert.equal(second.lead?.process_instance_id, 'pi-lead-1')
})

test('trichThongTinKhach parses quick-fill pattern "Name - Phone - Branch" and xayQuickReplies builds guided bubbles', () => {
  const parsed = trichThongTinKhach('Nguyễn Minh Anh - 0912345678 - Bình Thạnh')
  assert.equal(parsed.hoTen, 'Nguyễn Minh Anh')
  assert.equal(parsed.sdt, '0912345678')
  assert.equal(parsed.chiNhanh, 'Bình Thạnh')

  const bubbles = xayQuickReplies({
    matched: SAN_PHAM,
    allSanPham: SAN_PHAM,
    hasPhone: false,
    isRegisterIntent: true,
  })
  assert.ok(bubbles.some((b) => b.payload === 'QR_FILL_FORM'))
  assert.ok(bubbles.every((b) => b.title.length <= 20))
})

test('chonNhanVienTuVan matches branch first and balances active workload across consultants', async () => {
  const cfg: TruyenThongCauHinh = {
    ...CAU_HINH,
    che_do_chia_lead: 'can-bang',
    danh_sach_tu_van: [
      { username: 'nv.q1', chiNhanh: 'Quận 1' },
      { username: 'nv.bt1', chiNhanh: 'Bình Thạnh' },
      { username: 'nv.bt2', chiNhanh: 'Bình Thạnh' },
    ],
  }
  const fakeGw = async () => [
    { nguoi_phu_trach: 'nv.bt1', giai_doan: 'da-mo-ho-so' },
    { nguoi_phu_trach: 'nv.bt1', giai_doan: 'cho-sdt' },
    { nguoi_phu_trach: 'nv.bt2', giai_doan: 'da-chot' },
  ]
  const pickedBt = await chonNhanVienTuVan(fakeGw, 'svc', cfg, 'Bình Thạnh TP.HCM')
  assert.equal(pickedBt, 'nv.bt2', 'must pick least active consultant in matched branch')

  const pickedQ1 = await chonNhanVienTuVan(fakeGw, 'svc', cfg, 'Quận 1')
  assert.equal(pickedQ1, 'nv.q1')
})
