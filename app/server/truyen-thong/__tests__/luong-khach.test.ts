// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tachSoTienVnd } from '../kiem-soat.ts'
import {
  baiKhopSanPham,
  gopSanPhamQuanTam,
  trichThongTinKhach,
  xayQuickReplies,
  xuLyBinhLuan,
  xuLyTinNhanKhach,
} from '../luong-khach.ts'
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

test('xuLyTinNhanKhach records phone on khach_tu_kenh without auto-starting Flowable and returns details for sauBot', async () => {
  const leadsStore: Array<Record<string, unknown>> = []
  let startCalls = 0

  const fakeGw = async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/data/khach_tu_kenh') && (!opts?.method || opts.method === 'GET')) {
      return leadsStore
    }
    if (opts?.method === 'POST' && path.startsWith('/data/khach_tu_kenh')) {
      const row = { id: `lead-${leadsStore.length + 1}`, ...(opts.body as Record<string, unknown>), tao_luc: new Date().toISOString() }
      leadsStore.unshift(row)
      return [row]
    }
    if (opts?.method === 'PATCH' && path.startsWith('/data/khach_tu_kenh')) {
      const target = leadsStore[0]
      if (target) Object.assign(target, opts.body)
      return target ? [target] : []
    }
    return []
  }

  const startRequest = async () => {
    startCalls++
    return { process_instance_id: 'pi-never' }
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

  assert.equal(startCalls, 0, 'xuLyTinNhanKhach must not start Flowable directly; sauBot owns damBaoHoSo')
  assert.equal(first.daTaoMoiLead, true)
  assert.equal(first.sdt, '0912345678')
  assert.equal(first.sanPham, 'Gói Kho Pro')
  assert.equal(first.hoTen, 'Minh')
  assert.ok(first.lead)
  assert.equal(first.lead!.sdt, '0912345678')
  assert.equal(first.lead!.process_instance_id, null)
  assert.equal(first.lead!.nguoi_phu_trach, '')
  assert.equal(leadsStore.length, 1)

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

  assert.equal(startCalls, 0)
  assert.equal(second.daTaoMoiLead, false, 'same sender+phone updates existing prospect row instead of creating duplicate')
  assert.equal(leadsStore.length, 1)
})

test('trichThongTinKhach parses quick-fill pattern "Name - Phone - Branch" and xayQuickReplies enforces smart non-repeating slot-filling', () => {
  const parsed = trichThongTinKhach('Nguyễn Minh Anh - 0912345678 - Bình Thạnh')
  assert.equal(parsed.hoTen, 'Nguyễn Minh Anh')
  assert.equal(parsed.sdt, '0912345678')
  assert.equal(parsed.chiNhanh, 'Bình Thạnh')

  const spIelts: SanPhamTriThuc = {
    id: 'KH-01', ten: 'IELTS Thực Chiến 6.5+', gia: 7_500_000, giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10%', chiNhanh: 'Quận 1 TP.HCM', hotline: '18008866', moTa: '12 tuần', raw: {},
  }
  const spFullstack: SanPhamTriThuc = {
    id: 'KH-02', ten: 'Lập Trình Web Fullstack AI', gia: 9_800_000, giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%', chiNhanh: 'Bình Thạnh TP.HCM', hotline: '18008866', moTa: '16 tuần', raw: {},
  }
  const spData: SanPhamTriThuc = {
    id: 'KH-03', ten: 'Phân Tích Dữ Liệu', gia: 5_600_000, giaHienThi: '5.600.000đ',
    uuDai: '', chiNhanh: 'Thủ Đức TP.HCM', hotline: '18008866', moTa: '8 tuần', raw: {},
  }
  const spIeltsBt: SanPhamTriThuc = { ...spIelts, id: 'KH-01B', chiNhanh: 'Bình Thạnh TP.HCM' }
  const catalog = [spIelts, spFullstack, spData]

  // 1) hasPhone or hasOpenCase -> always []
  assert.deepEqual(xayQuickReplies({ allSanPham: catalog, selectedProduct: spIelts.ten, hasPhone: true, nguonKenh: 'messenger' }), [])
  assert.deepEqual(xayQuickReplies({ allSanPham: catalog, selectedProduct: spIelts.ten, hasPhone: false, hasOpenCase: true, nguonKenh: 'messenger' }), [])

  // 2) Single-product post with single branch skips Step 1 & Step 2 -> straight to Step 3 (Messenger native user_phone_number)
  const singlePostMsg = xayQuickReplies({
    allSanPham: catalog,
    baiSanPham: [spIelts],
    hasPhone: false,
    nguonKenh: 'messenger',
  })
  assert.equal(singlePostMsg[0]?.contentType, 'user_phone_number')
  assert.ok(singlePostMsg.some((b) => b.payload === 'QR_HUMAN'))
  assert.ok(singlePostMsg.every((b) => !b.payload.startsWith('QR_BRANCH_') && !b.payload.startsWith('QR_SP_')))

  // 3) Single-product post on sandbox-chat -> QR_FILL_FORM (empty prompt) + QR_HUMAN
  const singlePostSbx = xayQuickReplies({
    allSanPham: catalog,
    baiSanPham: [spIelts],
    hasPhone: false,
    nguonKenh: 'sandbox-chat',
  })
  const fillBtn = singlePostSbx.find((b) => b.payload === 'QR_FILL_FORM')
  assert.ok(fillBtn)
  assert.equal(fillBtn.prompt, '')
  assert.ok(singlePostSbx.some((b) => b.payload === 'QR_HUMAN'))
  assert.ok(singlePostSbx.every((b) => b.title.length <= 20))

  // 4) Multi-product post with no locked product -> Step 1 shows ONLY post's products
  const multiPost = xayQuickReplies({
    allSanPham: catalog,
    baiSanPham: [spIelts, spFullstack],
    hasPhone: false,
    nguonKenh: 'messenger',
  })
  assert.deepEqual(multiPost.map((b) => b.payload), ['QR_SP_KH-01', 'QR_SP_KH-02'])

  // 5) Locked product with >=2 distinct branches & no branch locked -> Step 2 asks branch + QR_HUMAN
  const multiBranch = xayQuickReplies({
    allSanPham: [spIelts, spIeltsBt, spFullstack],
    selectedProduct: spIelts.ten,
    selectedBranch: '',
    hasPhone: false,
    nguonKenh: 'messenger',
  })
  assert.equal(multiBranch.filter((b) => b.payload.startsWith('QR_BRANCH_')).length, 2)
  assert.ok(multiBranch.some((b) => b.payload === 'QR_HUMAN'))

  // 6) 2-post concurrent interaction -> up to 2 products + QR_BOTH + native phone share
  const twoPosts = xayQuickReplies({
    allSanPham: catalog,
    hasPhone: false,
    multiPostProducts: [spIelts.ten, spFullstack.ten],
    nguonKenh: 'messenger',
  })
  assert.equal(twoPosts.length, 4)
  assert.equal(twoPosts[2]?.payload, 'QR_BOTH')
  assert.equal(twoPosts[3]?.contentType, 'user_phone_number')
})

test('xuLyTinNhanKhach skips mismatched poster attachment and attaches poster only when post matches effectiveProduct', async () => {
  const spIelts: SanPhamTriThuc = {
    id: 'KH-01', ten: 'IELTS Thực Chiến 6.5+', gia: 7_500_000, giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10%', chiNhanh: 'Quận 1 TP.HCM', hotline: '18008866', moTa: '12 tuần', raw: {},
  }
  const spFullstack: SanPhamTriThuc = {
    id: 'KH-02', ten: 'Lập Trình Web Fullstack AI', gia: 9_800_000, giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%', chiNhanh: 'Bình Thạnh TP.HCM', hotline: '18008866', moTa: '16 tuần', raw: {},
  }
  const fullstackPost: BaiTruyenThongRow = {
    ...BAI,
    id: '22222222-2222-3333-4444-555555555555',
    san_pham_ids: ['KH-02'],
    san_pham_snapshot: [spFullstack],
    poster_key: 'truyen-thong/fullstack.png',
  }
  const ieltsPost: BaiTruyenThongRow = {
    ...BAI,
    id: '33333333-2222-3333-4444-555555555555',
    san_pham_ids: ['KH-01'],
    san_pham_snapshot: [spIelts],
    poster_key: 'truyen-thong/ielts.png',
  }
  const fakeGw = async () => []
  const cleanChat = async () => ({ content: 'Dạ khóa IELTS Thực Chiến 6.5+ có học phí 7.500.000đ ạ!' })

  // Asking about IELTS while latest post is Fullstack AI -> MUST NOT attach Fullstack AI poster!
  const wrongPostRes = await xuLyTinNhanKhach(
    {
      bai: fullstackPost,
      cauHinh: CAU_HINH,
      sanPham: [spIelts, spFullstack],
      quyChe: [],
      senderId: 'psid_poster_1',
      senderName: 'Khách A',
      message: 'Cho mình hỏi học phí IELTS 6.5+ nhé',
      nguonKenh: 'messenger',
    },
    { gw: fakeGw, svc: 'svc', chat: cleanChat as never },
  )
  assert.equal(wrongPostRes.sanPham, 'IELTS Thực Chiến 6.5+')
  assert.equal(wrongPostRes.anhBaiId, null, 'must never attach Fullstack AI poster when customer asks about IELTS')
  assert.equal(baiKhopSanPham(fullstackPost, 'IELTS Thực Chiến 6.5+'), false)

  // Asking about IELTS on an IELTS post -> attaches IELTS poster cleanly
  const rightPostRes = await xuLyTinNhanKhach(
    {
      bai: ieltsPost,
      cauHinh: CAU_HINH,
      sanPham: [spIelts, spFullstack],
      quyChe: [],
      senderId: 'psid_poster_2',
      senderName: 'Khách B',
      message: 'Cho mình hỏi học phí IELTS 6.5+ nhé',
      nguonKenh: 'messenger',
    },
    { gw: fakeGw, svc: 'svc', chat: cleanChat as never },
  )
  assert.equal(rightPostRes.anhBaiId, ieltsPost.id)
  assert.equal(rightPostRes.quickReplies?.[0]?.contentType, 'user_phone_number')

  // coHoSoMo=true -> returns empty quickReplies
  const openCaseRes = await xuLyTinNhanKhach(
    {
      bai: ieltsPost,
      cauHinh: CAU_HINH,
      sanPham: [spIelts, spFullstack],
      quyChe: [],
      senderId: 'psid_poster_3',
      senderName: 'Khách C',
      message: 'Lớp tối mấy giờ học ạ?',
      nguonKenh: 'messenger',
      coHoSoMo: true,
    },
    { gw: fakeGw, svc: 'svc', chat: cleanChat as never },
  )
  assert.deepEqual(openCaseRes.quickReplies, [])
})

test('gopSanPhamQuanTam and xuLyBinhLuan: post scoping, 2-post merging, silence under nguoiGiu, and no duplicate SĐT ask', async () => {
  assert.equal(
    gopSanPhamQuanTam('IELTS Thực Chiến 6.5+', 'Lập Trình Web Fullstack AI'),
    'IELTS Thực Chiến 6.5+, Lập Trình Web Fullstack AI',
  )
  assert.equal(
    gopSanPhamQuanTam('IELTS Thực Chiến 6.5+', 'ielts thuc chien 6.5+'),
    'IELTS Thực Chiến 6.5+',
  )
  assert.equal(gopSanPhamQuanTam('Tư vấn chung', 'IELTS 6.5+'), 'IELTS 6.5+')
  assert.ok(gopSanPhamQuanTam('A'.repeat(180), 'B'.repeat(180)).length <= 240)

  const spIelts: SanPhamTriThuc = {
    id: 'KH-01', ten: 'IELTS Thực Chiến 6.5+', gia: 7_500_000, giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10%', chiNhanh: 'Quận 1 TP.HCM', hotline: '18008866', moTa: '12 tuần', raw: {},
  }
  const spFullstack: SanPhamTriThuc = {
    id: 'KH-02', ten: 'Lập Trình Web Fullstack AI', gia: 9_800_000, giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%', chiNhanh: 'Bình Thạnh TP.HCM', hotline: '18008866', moTa: '16 tuần', raw: {},
  }
  const post1: BaiTruyenThongRow = {
    ...BAI, id: '11111111-1111-4111-8111-111111111111', san_pham_ids: ['KH-01'], san_pham_snapshot: [spIelts],
  }
  const post2: BaiTruyenThongRow = {
    ...BAI, id: '22222222-2222-4222-8222-222222222222', san_pham_ids: ['KH-02'], san_pham_snapshot: [spFullstack],
  }

  // 1) Single-product scoping + 2-post merge within 5 min
  const t0 = Date.parse('2026-12-20T10:00:00Z')
  const khachStore: Array<Record<string, unknown>> = []
  const msgStore: Array<Record<string, unknown>> = []
  const gwStateful = async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'POST') {
        const row = { id: 'k-1', ...(opts.body as Record<string, unknown>) }
        khachStore.unshift(row)
        return [row]
      }
      if (opts?.method === 'PATCH') {
        if (khachStore[0]) Object.assign(khachStore[0], opts.body)
        return khachStore.slice(0, 1)
      }
      return khachStore.slice(0, 1)
    }
    if (path.startsWith('/data/tuong_tac_fb')) {
      if (opts?.method === 'POST') {
        const row = { id: `m-${msgStore.length + 1}`, tao_luc: new Date(nowClock).toISOString(), ...(opts.body as Record<string, unknown>) }
        msgStore.unshift(row)
        return [row]
      }
      if (path.includes('external_id=eq.')) return []
      if (path.includes('chieu=eq.ra')) return msgStore.filter((m) => m.chieu === 'ra').slice(0, 1)
      return msgStore.slice(0, 8)
    }
    return []
  }

  let nowClock = t0
  const r1 = await xuLyBinhLuan(
    {
      bai: post1, cauHinh: CAU_HINH, sanPham: [spIelts, spFullstack], quyChe: [],
      commentId: 'cmt_p1', senderId: 'u_2post', senderName: 'Hùng', message: 'ib giá', cheDo: 'sandbox',
    },
    { gw: gwStateful, svc: 'svc', now: () => nowClock },
  )
  assert.match(r1.tinRieng, /IELTS Thực Chiến 6\.5\+/)
  assert.doesNotMatch(r1.tinRieng, /Fullstack AI/, 'single-product post comment must not include unrelated courses')
  assert.equal(khachStore[0]?.san_pham, 'IELTS Thực Chiến 6.5+')

  // 2 minutes later: comment on Post 2 (Fullstack AI) -> merges products & returns multi-post choice quickReplies
  nowClock = t0 + 2 * 60_000
  const r2 = await xuLyBinhLuan(
    {
      bai: post2, cauHinh: { ...CAU_HINH, che_do: 'facebook' }, sanPham: [spIelts, spFullstack], quyChe: [],
      commentId: 'cmt_p2', senderId: 'u_2post', senderName: 'Hùng', message: 'khóa này sao ạ', cheDo: 'sandbox',
    },
    { gw: gwStateful, svc: 'svc', now: () => nowClock },
  )
  assert.equal(khachStore[0]?.san_pham, 'IELTS Thực Chiến 6.5+, Lập Trình Web Fullstack AI')
  assert.match(r2.tinRieng, /9\.800\.000đ/)
  assert.ok(r2.quickReplies?.some((q) => q.payload === 'QR_BOTH'))
  assert.ok(r2.quickReplies?.some((q) => q.payload === 'QR_FILL_FORM'))

  // 2) Silence when nguoiGiu is set: skips private reply, still updates merged product & logs incoming comment
  const beforeOut = msgStore.filter((m) => m.chieu === 'ra').length
  const rHeld = await xuLyBinhLuan(
    {
      bai: post2, cauHinh: CAU_HINH, sanPham: [spIelts, spFullstack], quyChe: [],
      commentId: 'cmt_held', senderId: 'u_2post', senderName: 'Hùng', message: 'cho hỏi thêm',
      cheDo: 'sandbox', nguoiGiu: 'nv.tuvanq1', coHoSoMo: true,
    },
    { gw: gwStateful, svc: 'svc', now: () => nowClock + 10_000 },
  )
  assert.equal(rHeld.imLang, true)
  assert.equal(rHeld.tinRieng, '')
  assert.deepEqual(rHeld.quickReplies, [])
  assert.equal(msgStore.filter((m) => m.chieu === 'ra').length, beforeOut, 'must NOT send private reply while consultant holds chat')

  // 3) Open case (unassigned) or customer already gave phone -> concise price only, forbids asking SĐT, quickReplies=[]
  let capturedPrompt = ''
  const rNoPhone = await xuLyBinhLuan(
    {
      bai: post2, cauHinh: CAU_HINH, sanPham: [spIelts, spFullstack], quyChe: [],
      commentId: 'cmt_open_case', senderId: 'u_2post', senderName: 'Hùng', message: 'ib giá lớp này',
      cheDo: 'sandbox', coHoSoMo: true,
    },
    {
      gw: gwStateful,
      svc: 'svc',
      now: () => nowClock + 20_000,
      chat: (async (msgs: Array<{ role: string; content: string }>) => {
        capturedPrompt = msgs[1]?.content ?? ''
        return { content: 'Dạ Lập Trình Web Fullstack AI học phí 9.800.000đ, ưu đãi Giảm 15% ạ.' }
      }) as never,
    },
  )
  assert.match(capturedPrompt, /KHÔNG hỏi lại SĐT/i)
  assert.doesNotMatch(rNoPhone.tinRieng, /SĐT|số điện thoại/i)
  assert.deepEqual(rNoPhone.quickReplies, [])
})

test('xuLyTinNhanKhach: QR_DANH_MUC on 1-product post returns full catalog Step 1 without looping', async () => {
  const spIelts: SanPhamTriThuc = {
    id: 'KH-01', ten: 'IELTS Thực Chiến 6.5+', gia: 7_500_000, giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10%', chiNhanh: 'Quận 1 TP.HCM', hotline: '18008866', moTa: '12 tuần', raw: {},
  }
  const spFullstack: SanPhamTriThuc = {
    id: 'KH-02', ten: 'Lập Trình Web Fullstack AI', gia: 9_800_000, giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%', chiNhanh: 'Bình Thạnh TP.HCM', hotline: '18008866', moTa: '16 tuần', raw: {},
  }
  const spData: SanPhamTriThuc = {
    id: 'KH-03', ten: 'Phân Tích Dữ Liệu', gia: 5_600_000, giaHienThi: '5.600.000đ',
    uuDai: '', chiNhanh: 'Thủ Đức TP.HCM', hotline: '18008866', moTa: '8 tuần', raw: {},
  }
  const catalog = [spIelts, spFullstack, spData]
  const ieltsPost: BaiTruyenThongRow = {
    ...BAI,
    id: '44444444-1111-4111-8111-111111111111',
    san_pham_ids: ['KH-01'],
    san_pham_snapshot: [spIelts],
    poster_key: 'truyen-thong/ielts.png',
  }

  const gw = async (_svc: string, path: string, opts?: { method?: string }) => {
    if (path.startsWith('/data/khach_tu_kenh') && (!opts?.method || opts.method === 'GET')) {
      return [{ id: 'k-ielts', sender_id: 'u_browse', san_pham: spIelts.ten, chi_nhanh: spIelts.chiNhanh, ho_ten: 'An', sdt: '' }]
    }
    return []
  }

  const res = await xuLyTinNhanKhach(
    {
      bai: ieltsPost,
      cauHinh: CAU_HINH,
      sanPham: catalog,
      quyChe: [],
      senderId: 'u_browse',
      senderName: 'An',
      message: 'Xem khóa khác',
      payload: 'QR_DANH_MUC',
      nguonKenh: 'messenger',
    },
    { gw, svc: 'svc' },
  )

  assert.equal(res.sanPham, '', 'QR_DANH_MUC must clear effectiveProduct instead of re-locking post/stored product')
  assert.equal(res.chiNhanh, '', 'QR_DANH_MUC without explicit branch must not inherit storedBranch')
  assert.equal(res.anhBaiId, null, 'QR_DANH_MUC must not re-attach old single-product post poster')
  assert.deepEqual(
    res.quickReplies?.map((q) => q.payload),
    ['QR_SP_KH-01', 'QR_SP_KH-02', 'QR_SP_KH-03'],
    'QR_DANH_MUC must return full catalog Step 1 buttons instead of looping on Step 3',
  )
  assert.match(res.traLoi, /Lập Trình Web Fullstack AI/)
  assert.match(res.traLoi, /Phân Tích Dữ Liệu/)
})

test('xuLyTinNhanKhach: switching product resets stale boNho.chiNhanhNho (single branch auto-updates, multi-branch prompts Step 2)', async () => {
  const spIelts: SanPhamTriThuc = {
    id: 'KH-01', ten: 'IELTS Thực Chiến 6.5+', gia: 7_500_000, giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10%', chiNhanh: 'Quận 1 TP.HCM', hotline: '18008866', moTa: '12 tuần', raw: {},
  }
  const spFullstackBt: SanPhamTriThuc = {
    id: 'KH-02', ten: 'Lập Trình Web Fullstack AI', gia: 9_800_000, giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%', chiNhanh: 'Bình Thạnh TP.HCM', hotline: '18008866', moTa: '16 tuần', raw: {},
  }
  const spFullstackTd: SanPhamTriThuc = { ...spFullstackBt, id: 'KH-02B', chiNhanh: 'Thủ Đức TP.HCM' }

  // 1) Switch from IELTS (Q1) to Fullstack AI (single branch: Bình Thạnh) -> branch resets to Bình Thạnh
  const patchedSingle: Array<Record<string, unknown>> = []
  const gwSingle = async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'PATCH') {
        patchedSingle.push(opts.body as Record<string, unknown>)
        return []
      }
      return [{ id: 'k-sw1', sender_id: 'u_sw1', san_pham: spIelts.ten, chi_nhanh: 'Quận 1 TP.HCM', ho_ten: 'Vy', sdt: '' }]
    }
    return []
  }

  const resSingle = await xuLyTinNhanKhach(
    {
      bai: null,
      cauHinh: CAU_HINH,
      sanPham: [spIelts, spFullstackBt],
      quyChe: [],
      senderId: 'u_sw1',
      senderName: 'Vy',
      message: 'Cho mình hỏi khóa Lập Trình Web Fullstack AI',
      nguonKenh: 'messenger',
    },
    { gw: gwSingle, svc: 'svc' },
  )
  assert.equal(resSingle.sanPham, spFullstackBt.ten)
  assert.equal(resSingle.chiNhanh, 'Bình Thạnh TP.HCM', 'must reset stale Quận 1 branch to Fullstack AI Bình Thạnh')
  assert.equal(patchedSingle[0]?.chi_nhanh, 'Bình Thạnh TP.HCM')

  // 2) Switch from IELTS (Q1) to Fullstack AI (2 branches: Bình Thạnh & Thủ Đức) -> clears stale Q1 and asks Step 2
  const patchedMulti: Array<Record<string, unknown>> = []
  const gwMulti = async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'PATCH') {
        patchedMulti.push(opts.body as Record<string, unknown>)
        return []
      }
      return [{ id: 'k-sw2', sender_id: 'u_sw2', san_pham: spIelts.ten, chi_nhanh: 'Quận 1 TP.HCM', ho_ten: 'Vy', sdt: '' }]
    }
    return []
  }

  const resMulti = await xuLyTinNhanKhach(
    {
      bai: null,
      cauHinh: CAU_HINH,
      sanPham: [spIelts, spFullstackBt, spFullstackTd],
      quyChe: [],
      senderId: 'u_sw2',
      senderName: 'Vy',
      message: 'Cho mình hỏi khóa Lập Trình Web Fullstack AI',
      nguonKenh: 'messenger',
    },
    { gw: gwMulti, svc: 'svc' },
  )
  assert.equal(resMulti.sanPham, spFullstackBt.ten)
  assert.equal(resMulti.chiNhanh, '', 'must clear stale Quận 1 branch when new product has multiple other branches')
  assert.equal(patchedMulti[0]?.chi_nhanh, '')
  assert.deepEqual(
    resMulti.quickReplies?.filter((q) => q.payload.startsWith('QR_BRANCH_')).map((q) => q.title),
    ['Bình Thạnh TP.HCM', 'Thủ Đức TP.HCM'],
  )
})

test('xuLyBinhLuan: generic "ib giá" on 2-product post leaves khach_tu_kenh.san_pham empty and shows Step 1 quick replies', async () => {
  const spIelts: SanPhamTriThuc = {
    id: 'KH-01', ten: 'IELTS Thực Chiến 6.5+', gia: 7_500_000, giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10%', chiNhanh: 'Quận 1 TP.HCM', hotline: '18008866', moTa: '12 tuần', raw: {},
  }
  const spFullstack: SanPhamTriThuc = {
    id: 'KH-02', ten: 'Lập Trình Web Fullstack AI', gia: 9_800_000, giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%', chiNhanh: 'Bình Thạnh TP.HCM', hotline: '18008866', moTa: '16 tuần', raw: {},
  }
  const multiPost: BaiTruyenThongRow = {
    ...BAI,
    id: '55555555-1111-4111-8111-111111111111',
    san_pham_ids: ['KH-01', 'KH-02'],
    san_pham_snapshot: [spIelts, spFullstack],
  }

  const createdLeads: Array<Record<string, unknown>> = []
  const gw = async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/data/khach_tu_kenh') && opts?.method === 'POST') {
      createdLeads.push(opts.body as Record<string, unknown>)
      return [opts.body]
    }
    return []
  }

  const res = await xuLyBinhLuan(
    {
      bai: multiPost,
      cauHinh: CAU_HINH,
      sanPham: [spIelts, spFullstack],
      quyChe: [],
      commentId: 'cmt_multi_generic',
      senderId: 'u_multi_cmt',
      senderName: 'Lan',
      message: 'ib giá',
      cheDo: 'sandbox',
    },
    { gw, svc: 'svc' },
  )

  assert.equal(createdLeads.length, 1)
  assert.equal(createdLeads[0].san_pham, '', 'generic comment on 2-product post must not lock san_pham')
  assert.equal(createdLeads[0].chi_nhanh, '', 'generic comment on 2-product post must not lock chi_nhanh')
  assert.deepEqual(
    res.quickReplies?.map((q) => q.payload),
    ['QR_SP_KH-01', 'QR_SP_KH-02'],
    'generic comment on 2-product post must keep Step 1 product selection',
  )
})

test('xuLyTinNhanKhach: QR_SP_<id> and QR_MULTI_1 resolve exact product even with Messenger-truncated 20-char text', async () => {
  const spA: SanPhamTriThuc = {
    id: 'KH-LONG-1', ten: 'Chương Trình Đào Tạo Chuyên Sâu IELTS', gia: 7_500_000, giaHienThi: '7.500.000đ',
    uuDai: 'Giảm 10%', chiNhanh: 'Quận 1 TP.HCM', hotline: '18008866', moTa: '12 tuần', raw: {},
  }
  const spB: SanPhamTriThuc = {
    id: 'KH-LONG-2', ten: 'Chương Trình Đào Tạo Chuyên Sâu Fullstack', gia: 9_800_000, giaHienThi: '9.800.000đ',
    uuDai: 'Giảm 15%', chiNhanh: 'Bình Thạnh TP.HCM', hotline: '18008866', moTa: '16 tuần', raw: {},
  }
  const catalog = [spA, spB]

  // 1) QR_SP_KH-LONG-2 with Messenger-truncated 20-char button title ("Chương Trình Đào Tạo")
  const resSp = await xuLyTinNhanKhach(
    {
      bai: null,
      cauHinh: CAU_HINH,
      sanPham: catalog,
      quyChe: [],
      senderId: 'u_qr_sp',
      senderName: 'Nam',
      message: spB.ten.slice(0, 20),
      payload: 'QR_SP_KH-LONG-2',
      nguonKenh: 'messenger',
    },
    { gw: async () => [], svc: 'svc' },
  )
  assert.equal(resSp.sanPham, spB.ten)
  assert.equal(resSp.chiNhanh, 'Bình Thạnh TP.HCM')
  assert.match(resSp.traLoi, /9\.800\.000đ/)
  assert.doesNotMatch(resSp.traLoi, /7\.500\.000đ/)

  // 2) QR_MULTI_1 with 2 stored products and truncated title -> resolves storedProducts[1] and resets stale branch
  const gwMulti = async (_svc: string, path: string, opts?: { method?: string }) => {
    if (path.startsWith('/data/khach_tu_kenh') && (!opts?.method || opts.method === 'GET')) {
      return [{
        id: 'k-m2',
        sender_id: 'u_qr_multi',
        san_pham: `${spA.ten}, ${spB.ten}`,
        chi_nhanh: 'Quận 1 TP.HCM',
        ho_ten: 'Nam',
        sdt: '',
      }]
    }
    return []
  }
  const resMulti = await xuLyTinNhanKhach(
    {
      bai: null,
      cauHinh: CAU_HINH,
      sanPham: catalog,
      quyChe: [],
      senderId: 'u_qr_multi',
      senderName: 'Nam',
      message: spB.ten.slice(0, 20),
      payload: 'QR_MULTI_1',
      nguonKenh: 'messenger',
    },
    { gw: gwMulti, svc: 'svc' },
  )
  assert.equal(resMulti.sanPham, spB.ten)
  assert.equal(resMulti.chiNhanh, 'Bình Thạnh TP.HCM', 'QR_MULTI_1 must also reset stale branch to selected product branch')
  assert.match(resMulti.traLoi, /9\.800\.000đ/)
})
