// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE } from '../../../core/run.ts'
import { toasts } from '../../../ui/toast.ts'

type ApiCall = { method: string; path: string; body?: unknown }

function makeWindowStub() {
  const listeners = new Map<string, Set<(ev: unknown) => void>>()
  const stub = {
    addEventListener(type: string, fn: (ev: unknown) => void) {
      let set = listeners.get(type)
      if (!set) { set = new Set(); listeners.set(type, set) }
      set.add(fn)
    },
    removeEventListener(type: string, fn: (ev: unknown) => void) {
      listeners.get(type)?.delete(fn)
    },
    dispatchKey(key: string) {
      for (const fn of [...(listeners.get('keydown') ?? [])]) {
        fn({ key, preventDefault() {}, stopPropagation() {} })
      }
    },
  }
  const prev = (globalThis as Record<string, unknown>).window
  ;(globalThis as Record<string, unknown>).window = stub
  return {
    dispatchKey: stub.dispatchKey,
    restore() {
      if (prev === undefined) delete (globalThis as Record<string, unknown>).window
      else (globalThis as Record<string, unknown>).window = prev
    },
  }
}

async function flush(page: MountedPage, times = 5) {
  for (let i = 0; i < times; i++) await page.settle()
}

function makeCfg() {
  return {
    cauHinh: {
      che_do: 'sandbox' as const,
      page_id: '',
      page_name: 'EduFlow Academy',
      nguon_slug: 'khoa_hoc',
      quy_che_ma: 'quy-che-truyen-thong',
      quy_trinh_duyet: 'duyet-truyen-thong',
      quy_trinh_khach: 'ghi-danh-hoc-vien',
      nguoi_nhan_mac_dinh: 'nv.linh',
      giong_van: 'Rõ ràng, trung thực',
      tu_cam: [],
      mau_tra_loi_cong_khai: '',
      mau_du_phong: '',
      brief_mau: [],
      danh_sach_tu_van: [
        { username: 'nv.linh', ten: 'Võ Khánh Linh', chiNhanh: 'Quận 1' },
        { username: 'nv.ha', ten: 'Phạm Thu Hà', chiNhanh: 'Bình Thạnh' },
      ],
      bat_kenh_khach: true,
    },
    nguon: {
      slug: 'khoa_hoc',
      daXacNhanEkg: true,
      items: [
        { id: 'sp-ielts', ten: 'IELTS Thực Chiến 6.5+', gia: 7500000, giaHienThi: '7.500.000đ', uuDai: 'Giảm 10% trước 7 ngày', chiNhanh: 'Quận 1', hotline: '1800 8866', moTa: '12 tuần', raw: {} },
        { id: 'sp-fullstack', ten: 'Lập Trình Web Fullstack AI', gia: 9800000, giaHienThi: '9.800.000đ', uuDai: 'Giảm 15% nhóm 2', chiNhanh: 'Bình Thạnh', hotline: '1800 8866', moTa: '16 tuần', raw: {} },
        { id: 'sp-data', ten: 'Phân Tích Dữ Liệu Doanh Nghiệp', gia: 5600000, giaHienThi: '5.600.000đ', uuDai: 'Tặng tài liệu SQL', chiNhanh: 'Thủ Đức', hotline: '1800 8866', moTa: '8 tuần', raw: {} },
      ],
    },
    quyChe: [],
    skills: [
      { ma: 'fb-main', ten: 'Facebook · Chuyển đổi', nen_tang: 'facebook' as const, mo_ta: '', huong_dan_ai: '', cau_truc: '', cta_mac_dinh: '', do_dai_toi_da: 1200, mac_dinh: true, hoat_dong: true },
      { ma: 'tt-short', ten: 'TikTok · Hook 3s', nen_tang: 'tiktok' as const, mo_ta: '', huong_dan_ai: '', cau_truc: '', cta_mac_dinh: '', do_dai_toi_da: 400, mac_dinh: false, hoat_dong: true },
    ],
    coTokenFacebook: false,
    coGeminiKey: true,
    coQuyenCauHinh: true,
  }
}

function makeChannelApi(opts: { laQuanLy?: boolean; toi?: string; claimConflict?: string } = {}) {
  const calls: ApiCall[] = []
  const laQuanLy = opts.laQuanLy ?? false
  const toi = opts.toi ?? 'nv.linh'
  let botActivePost1 = true
  let holderLan = ''

  const makeRows = () => {
    const lanRow = {
      senderId: 'sb_lan',
      hoTen: 'Ngọc Lan',
      sanPham: 'IELTS 6.5+',
      chiNhanh: 'Quận 1',
      lyDo: 'Khách hỏi lớp cuối tuần, không có trong EKG',
      tinCuoi: 'IELTS có lớp cuối tuần không ạ?',
      tinCuoiLuc: '2026-12-20T05:10:00.000Z',
      choTu: '2026-12-20T05:02:00.000Z',
      nguoiGiu: holderLan,
      taskId: 'task-lan-1',
      processInstanceId: 'pi-lan-1',
      nhom: ['tu-van-q1'],
      sdt: '',
    }
    const thanhRow = {
      senderId: 'sb_thanh',
      hoTen: 'Hoàng Thành',
      sanPham: 'Fullstack AI',
      chiNhanh: 'Bình Thạnh',
      lyDo: 'Xin giảm 30%, Quy chế chặn',
      tinCuoi: 'Giảm 30% được không ạ?',
      tinCuoiLuc: '2026-12-20T05:00:00.000Z',
      choTu: '2026-12-20T04:50:00.000Z',
      nguoiGiu: 'nv.linh',
      taskId: 'task-thanh-2',
      processInstanceId: 'pi-thanh-2',
      nhom: ['tu-van-bt'],
      sdt: '',
    }
    const tuanRow = {
      senderId: 'sb_tuan',
      hoTen: 'Tuấn Anh',
      sanPham: 'IELTS 6.5+',
      chiNhanh: 'Quận 1',
      lyDo: 'Bước tiếp: +20 giờ gửi ưu đãi',
      tinCuoi: 'Để mình suy nghĩ thêm',
      tinCuoiLuc: '2026-12-20T04:00:00.000Z',
      choTu: null,
      nguoiGiu: '',
      taskId: null,
      processInstanceId: null,
      nhom: [],
      sdt: '',
    }
    const quocRow = {
      senderId: 'sb_quoc',
      hoTen: 'Quốc Anh',
      sanPham: 'Phân Tích Dữ Liệu',
      chiNhanh: 'Thủ Đức',
      lyDo: '',
      tinCuoi: 'Đã báo giá 5.600.000đ',
      tinCuoiLuc: '2026-12-20T03:30:00.000Z',
      choTu: null,
      nguoiGiu: '',
      taskId: null,
      processInstanceId: null,
      nhom: [],
      sdt: '',
    }
    return {
      choNguoi: holderLan ? [] : [lanRow],
      dangTuVan: holderLan ? [lanRow, thanhRow] : [thanhRow],
      chamSoc: [tuanRow],
      tuDong: [quocRow],
    }
  }

  const posts = () => [
    {
      id: '11111111-1111-4111-8111-111111111111',
      brief: 'IELTS Thực Chiến 6.5+ Quận 1',
      nguon_slug: 'khoa_hoc',
      san_pham_ids: ['sp-ielts'],
      san_pham_snapshot: [makeCfg().nguon.items[0]],
      ban_a: 'Nội dung bản A không được đăng',
      ban_b: 'IELTS Thực Chiến 6.5+ khai giảng Quận 1 — học phí 7.500.000đ (bản đã đăng)',
      phuong_an_chon: 'B' as const,
      poster_key: 'truyen-thong/p1.png',
      poster_nguon: 'svg' as const,
      poster_sha256: 'abc123456789',
      media_items: [],
      video_meta: null,
      kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
      trang_thai: 'da-dang' as const,
      che_do: 'sandbox' as const,
      process_instance_id: 'pi-post-1',
      hop_den_seq: 19,
      fb_post_id: 'sbx_19',
      fb_permalink: 'https://facebook.com/post/19',
      loi_dang: null,
      bot_hoat_dong: botActivePost1,
      tao_boi: 'nv.mkt',
      tao_luc: '2026-12-17T09:44:00.000Z',
      dang_luc: '2026-12-17T09:44:00.000Z',
      cap_nhat_luc: '2026-12-17T09:44:00.000Z',
      soBinhLuan: 4,
      soTinNhan: 2,
      soKhach: 2,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      brief: 'Phân tích dữ liệu tháng 1',
      nguon_slug: 'khoa_hoc',
      san_pham_ids: ['sp-data'],
      san_pham_snapshot: [makeCfg().nguon.items[2]],
      ban_a: 'Nội dung nháp A',
      ban_b: 'Nội dung nháp B',
      phuong_an_chon: 'A' as const,
      poster_key: null,
      poster_nguon: 'svg' as const,
      poster_sha256: null,
      media_items: [],
      video_meta: null,
      kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
      trang_thai: 'cho-duyet' as const,
      che_do: 'sandbox' as const,
      process_instance_id: 'pi-post-2',
      hop_den_seq: null,
      fb_post_id: null,
      fb_permalink: null,
      loi_dang: null,
      bot_hoat_dong: true,
      tao_boi: 'nv.mkt',
      tao_luc: '2026-12-18T09:00:00.000Z',
      dang_luc: null,
      cap_nhat_luc: '2026-12-18T09:00:00.000Z',
      soBinhLuan: 0,
      soTinNhan: 0,
      soKhach: 0,
    },
  ]

  const callApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ method, path, body: init.body })

    if (method === 'GET' && path === '/truyen-thong/cau-hinh') return makeCfg()
    if (method === 'GET' && path === '/truyen-thong/bai') return posts()
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai') {
      return { laQuanLy, toi, nhom: makeRows() }
    }
    if (method === 'GET' && path.startsWith('/truyen-thong/hoi-thoai/')) {
      const sid = decodeURIComponent(path.slice('/truyen-thong/hoi-thoai/'.length))
      const all = Object.values(makeRows()).flat()
      const row = all.find((r) => r.senderId === sid) ?? all[0]
      return {
        row,
        messages: [
          {
            id: 'm1',
            bai_id: null,
            external_id: null,
            loai: 'messenger',
            chieu: 'vao',
            che_do: 'sandbox',
            sender_id: row.senderId,
            sender_name: row.hoTen,
            noi_dung: 'IELTS có lớp cuối tuần không ạ?',
            phan_hoi: null,
            kiem_soat_ok: true,
            canh_bao: [],
            da_xu_ly: true,
            tao_luc: '2026-12-20T05:00:00.000Z',
          },
          {
            id: 'm2',
            bai_id: null,
            external_id: null,
            loai: 'messenger',
            chieu: 'ra',
            che_do: 'sandbox',
            sender_id: row.senderId,
            sender_name: 'Trả lời tự động',
            noi_dung: 'Dạ em đã chuyển đội tư vấn, sẽ có người nhắn bạn ngay ạ!',
            phan_hoi: null,
            kiem_soat_ok: true,
            canh_bao: [],
            da_xu_ly: true,
            tao_luc: '2026-12-20T05:01:00.000Z',
          },
        ],
        khach: null,
        lich: [],
        laQuanLy,
        toi,
      }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_lan/nhan') {
      if (opts.claimConflict) {
        const err = new Error(`${opts.claimConflict} vừa nhận khách này`) as Error & { status?: number }
        err.status = 409
        throw err
      }
      holderLan = toi
      return { ok: true, taskId: 'task-lan-1', processInstanceId: 'pi-lan-1', nguoiGiu: toi }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_lan/giao') {
      const toUser = String((init.body as { toUser?: string })?.toUser ?? '')
      holderLan = toUser
      return { ok: true, taskId: 'task-lan-1', processInstanceId: 'pi-lan-1', nguoiGiu: toUser }
    }
    if (method === 'GET' && path === '/truyen-thong/bai/11111111-1111-4111-8111-111111111111/tuong-tac') {
      return {
        bai: posts()[0],
        thongKeFb: { luotThich: 12, luotBinhLuan: 4, luotChiaSe: 1, nguon: 'sandbox' },
        tuongTac: [
          {
            id: 'cmt-1',
            bai_id: '11111111-1111-4111-8111-111111111111',
            external_id: 'sbx_c1',
            loai: 'binh-luan',
            chieu: 'vao',
            che_do: 'sandbox',
            sender_id: 'sb_thanh',
            sender_name: 'Hoàng Thành',
            noi_dung: 'Học phí bao nhiêu ạ?',
            phan_hoi: 'Trung tâm đã gửi chi tiết học phí qua tin nhắn cho bạn nhé!',
            kiem_soat_ok: true,
            canh_bao: [],
            da_xu_ly: true,
            tao_luc: '2026-12-17T10:00:00.000Z',
          },
          {
            id: 'msg-1',
            bai_id: '11111111-1111-4111-8111-111111111111',
            external_id: 'sbx_m1',
            loai: 'messenger',
            chieu: 'vao',
            che_do: 'sandbox',
            sender_id: 'sb_lan',
            sender_name: 'Ngọc Lan',
            noi_dung: 'Tư vấn giúp em lớp IELTS Quận 1',
            phan_hoi: null,
            kiem_soat_ok: true,
            canh_bao: [],
            da_xu_ly: true,
            tao_luc: '2026-12-17T10:05:00.000Z',
          },
        ],
        khach: [
          {
            id: 'k1',
            bai_id: '11111111-1111-4111-8111-111111111111',
            tuong_tac_id: null,
            sender_id: 'sb_lan',
            ho_ten: 'Ngọc Lan',
            sdt: '0909123456',
            san_pham: 'IELTS 6.5+',
            nhu_cau: 'Hỏi lớp cuối tuần',
            che_do: 'sandbox',
            quy_trinh: 'ghi-danh-hoc-vien',
            process_instance_id: 'pi-lan-1',
            giai_doan: 'da-mo-ho-so',
            tao_luc: '2026-12-17T10:05:00.000Z',
          },
        ],
        pausedSenders: [],
      }
    }
    if (method === 'PATCH' && path === '/truyen-thong/bai/11111111-1111-4111-8111-111111111111/bot') {
      botActivePost1 = Boolean((init.body as { botHoatDong?: boolean })?.botHoatDong)
      return { bai: { ...posts()[0], bot_hoat_dong: botActivePost1 } }
    }
    if (method === 'GET' && path.includes('/anh')) {
      return null
    }
    return {}
  }

  return { callApi, calls }
}

test('1) BangHoiThoai clicking a row opens KhungChiTiet and hides wide columns; Escape closes and restores wide columns', async () => {
  const win = makeWindowStub()
  try {
    const { callApi } = makeChannelApi({ laQuanLy: false, toi: 'nv.linh' })
    const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
      callApi,
      provide: { [NAVIGATE]: () => {} },
    })
    await flush(page)

    // Initially full-width table: wide columns visible, side panel closed
    assert.ok(page.el('bht-th-quan-tam'), 'wide column Quan tâm must be visible when drawer is closed')
    assert.ok(page.el('bht-th-ly-do'), 'wide column Lý do must be visible when drawer is closed')
    assert.ok(page.el('bht-th-nguoi-giu'), 'wide column Người giữ must be visible when drawer is closed')
    assert.equal(page.el('kct-panel'), null, 'KhungChiTiet must be closed initially')
    assert.match(page.text, /Chờ người · 1/)
    assert.match(page.text, /Đang tư vấn · 1/)
    assert.match(page.text, /Chăm sóc tự động · 1/)
    assert.match(page.text, /Trả lời tự động · 1/)

    // Click row sb_lan -> opens KhungChiTiet and hides wide columns
    await page.click('bht-row-sb_lan')
    await flush(page)

    assert.ok(page.el('kct-panel'), 'KhungChiTiet must open after clicking a conversation row')
    assert.equal(page.el('bht-th-quan-tam'), null, 'wide column Quan tâm must hide when drawer opens')
    assert.equal(page.el('bht-th-ly-do'), null, 'wide column Lý do must hide when drawer opens')
    assert.equal(page.el('bht-th-nguoi-giu'), null, 'wide column Người giữ must hide when drawer opens')
    assert.match(page.text, /Vì sao cần người/)
    assert.match(page.text, /IELTS có lớp cuối tuần không ạ/)
    assert.match(page.text, /Trả lời tự động/)
    assert.match(page.text, /Chỉ xem/)

    // Press Escape -> closes KhungChiTiet and restores wide columns
    win.dispatchKey('Escape')
    await flush(page)

    assert.equal(page.el('kct-panel'), null, 'Escape must close KhungChiTiet')
    assert.ok(page.el('bht-th-quan-tam'), 'wide column Quan tâm must restore after Escape')
    assert.ok(page.el('bht-th-ly-do'), 'wide column Lý do must restore after Escape')
    page.unmount()
  } finally {
    win.restore()
  }
})

test('2) Non-manager never sees reassign select; manager sees it and changing calls POST /truyen-thong/hoi-thoai/:sid/giao', async () => {
  // Non-manager
  const staffMock = makeChannelApi({ laQuanLy: false, toi: 'nv.linh' })
  const staffPage = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
    callApi: staffMock.callApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(staffPage)

  assert.equal(staffPage.el('bht-assign-sb_lan'), null, 'non-manager must not see reassign select in table')
  await staffPage.click('bht-row-sb_lan')
  await flush(staffPage)
  assert.equal(staffPage.el('kct-reassign'), null, 'non-manager must not see reassign select in detail panel')
  staffPage.unmount()

  // Manager
  const mgrMock = makeChannelApi({ laQuanLy: true, toi: 'tp.tuvan' })
  const mgrPage = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
    callApi: mgrMock.callApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(mgrPage)

  assert.ok(mgrPage.el('bht-assign-sb_lan'), 'manager must see reassign select in table')
  await mgrPage.change('bht-assign-sb_lan', 'nv.ha')
  await flush(mgrPage)

  const reassignCall = mgrMock.calls.find(
    (c) => c.method === 'POST' && c.path === '/truyen-thong/hoi-thoai/sb_lan/giao',
  )
  assert.ok(reassignCall, 'changing manager select must call POST /truyen-thong/hoi-thoai/sb_lan/giao')
  assert.deepEqual(reassignCall.body, { toUser: 'nv.ha' })

  // Manager also sees reassign select inside KhungChiTiet
  await mgrPage.click('bht-row-sb_lan')
  await flush(mgrPage)
  assert.ok(mgrPage.el('kct-reassign'), 'manager must see reassign select in KhungChiTiet')
  mgrPage.unmount()
})

test('3) Clicking "Nhận khách" calls POST /truyen-thong/hoi-thoai/:sid/nhan and navigates to the claimed task', async () => {
  const { callApi, calls } = makeChannelApi({ laQuanLy: false, toi: 'nv.linh' })
  const navLog: Array<[string, Record<string, unknown>]> = []
  const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
    callApi,
    provide: { [NAVIGATE]: (name: string, params: Record<string, unknown> = {}) => navLog.push([name, params]) },
  })
  await flush(page)

  // Already assigned to me (sb_thanh) shows Mở việc and navigates directly
  await page.click('bht-open-sb_thanh')
  await flush(page)
  assert.deepEqual(navLog[0], ['task', { id: 'task-thanh-2' }])

  // Unassigned (sb_lan) shows Nhận khách, posts /nhan, then navigates to claimed task
  await page.click('bht-claim-sb_lan')
  await flush(page)
  assert.ok(
    calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/hoi-thoai/sb_lan/nhan'),
    'Nhận khách must POST /truyen-thong/hoi-thoai/sb_lan/nhan',
  )
  assert.deepEqual(navLog[1], ['task', { id: 'task-lan-1' }])
  page.unmount()
})

test('4) BangBaiDang clicking a row opens post detail in KhungChiTiet, hides wide columns, shows published variant only and per-post toggle', async () => {
  const win = makeWindowStub()
  try {
    const { callApi, calls } = makeChannelApi({ laQuanLy: true, toi: 'tp.tuvan' })
    const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
      callApi,
      provide: { [NAVIGATE]: () => {} },
    })
    await flush(page)

    await page.click('kkh-tab-bai-dang')
    await flush(page)

    assert.ok(page.el('bbd-th-binh-luan'), 'wide column Bình luận must be visible before selecting a post')
    assert.ok(page.el('bbd-th-tin-nhan'), 'wide column Tin nhắn must be visible before selecting a post')
    assert.equal(page.el('kct-panel'), null)

    await page.click('bbd-row-11111111-1111-4111-8111-111111111111')
    await flush(page)

    assert.ok(page.el('kct-panel'), 'KhungChiTiet must open for selected post')
    assert.equal(page.el('bbd-th-binh-luan'), null, 'wide column Bình luận must hide when post detail opens')
    assert.equal(page.el('bbd-th-tin-nhan'), null, 'wide column Tin nhắn must hide when post detail opens')
    assert.match(page.text, /bản đã đăng/)
    assert.doesNotMatch(page.text, /Nội dung bản A không được đăng/, 'published post must show ONLY published variant')
    assert.match(page.text, /Banner từ ảnh thực tế & dữ liệu EKG/)
    assert.match(page.text, /12 lượt thích/)
    assert.match(page.text, /Học phí bao nhiêu ạ/)

    // Toggle per-post auto-reply
    await page.click('kct-post-bot-toggle')
    await flush(page)
    const botPatch = calls.find((c) => c.method === 'PATCH' && c.path === '/truyen-thong/bai/11111111-1111-4111-8111-111111111111/bot')
    assert.deepEqual(botPatch?.body, { botHoatDong: false })

    // Switch to Tin nhắn tab and click customer -> switches to Hội thoại and opens that customer
    await page.click('kct-post-tab-messages')
    await flush(page)
    await page.click('kct-post-msg-sb_lan')
    await flush(page)
    assert.match(page.text, /Vì sao cần người/)

    win.dispatchKey('Escape')
    await flush(page)
    assert.equal(page.el('kct-panel'), null)
    page.unmount()
  } finally {
    win.restore()
  }
})

test('5) StudioSoanBai 2B: 1 item hides toggle; 2-3 items show Gộp 1 bài / Tách riêng with dynamic N; Tách riêng generates N separate drafts + Gửi duyệt cả N', async () => {
  const calls: ApiCall[] = []
  const createdBySession = new Map<string, Record<string, unknown>>()
  let seq = 0
  const cfg = makeCfg()

  const callApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ method, path, body: init.body })
    if (method === 'POST' && path === '/truyen-thong/tao') {
      seq++
      const body = init.body as { brief?: string; sanPhamIds?: string[] }
      const spId = body.sanPhamIds?.[0] ?? 'sp-ielts'
      const sp = cfg.nguon.items.find((x) => x.id === spId) ?? cfg.nguon.items[0]
      const baiId = `00000000-0000-4000-8000-00000000000${seq}`
      const phienId = `phien-${seq}`
      createdBySession.set(phienId, {
        id: baiId,
        brief: body.brief || sp.ten,
        nguon_slug: 'khoa_hoc',
        san_pham_ids: [sp.id],
        san_pham_snapshot: [sp],
        ban_a: `Bản A cho ${sp.ten} — giá ${sp.giaHienThi}`,
        ban_b: `Bản B cho ${sp.ten} — giá ${sp.giaHienThi}`,
        phuong_an_chon: 'A',
        poster_key: `truyen-thong/${baiId}.png`,
        poster_nguon: 'svg',
        poster_sha256: `sha0000${seq}`,
        media_items: [],
        video_meta: null,
        kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
        trang_thai: 'nhap',
        che_do: 'sandbox',
        process_instance_id: null,
        hop_den_seq: null,
        fb_post_id: null,
        fb_permalink: null,
        loi_dang: null,
        tao_boi: 'nv.mkt',
        tao_luc: '2026-12-20T06:00:00.000Z',
        dang_luc: null,
        cap_nhat_luc: '2026-12-20T06:00:00.000Z',
      })
      return { phienId, baiId }
    }
    if (method === 'POST' && path.endsWith('/trinh-duyet')) {
      return { baiId: path.split('/')[3], processInstanceId: `pi-submit-${calls.length}` }
    }
    if (method === 'GET' && path.includes('/anh')) {
      return null
    }
    return {}
  }

  const streamApi = async (path: string) => {
    const phienId = decodeURIComponent(path.split('/')[3] || '')
    const bai = createdBySession.get(phienId)
    const enc = new TextEncoder()
    const chunks = [
      enc.encode('event: buoc\ndata: {"ma":"viet-bai","nhan":"Viết 2 phương án A/B","trangThai":"xong","tomTat":"Xong"}\n\n'),
      enc.encode(`event: hoan-tat\ndata: ${JSON.stringify({ bai })}\n\n`),
    ]
    let i = 0
    return {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }),
        cancel: async () => {},
      }),
    }
  }

  const page = await mountSfc('features/truyen-thong/StudioSoanBai.vue', {
    cfgData: cfg,
    callApi,
    streamApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)

  // Declutter checks: no TikTok/Zalo skill chips, no idle 6-step box, no redundant locked box
  assert.doesNotMatch(page.text, /TikTok|Zalo OA|Tiến trình Agent|Số liệu đã khóa đối chiếu/)
  assert.equal(page.el('studio-progress'), null, 'progress must be hidden when idle')

  // Default 1 item selected -> toggle hidden, button reads "Tạo bài nháp theo EKG"
  assert.equal(page.el('studio-multi-mode'), null, 'mode toggle hidden when only 1 item selected')
  assert.match(page.text, /1 đã chọn/)
  assert.match(page.text, /Tạo bài nháp theo EKG/)

  // Select 2nd item -> shows exact labels Gộp 1 bài / Tách riêng (no hardcoded "2")
  await page.click('studio-ekg-sp-fullstack')
  await flush(page)
  assert.ok(page.el('studio-multi-mode'), 'mode toggle visible when 2 items selected')
  assert.match(page.text, /Gộp 1 bài/)
  assert.match(page.text, /Tách riêng/)
  assert.doesNotMatch(page.text, /Tách 2 bài riêng/)
  assert.match(page.text, /Tạo 2 bài nháp theo EKG/)

  // Select 3rd item -> button dynamically reads "Tạo 3 bài nháp theo EKG"
  await page.click('studio-ekg-sp-data')
  await flush(page)
  assert.match(page.text, /3 đã chọn/)
  assert.match(page.text, /Tạo 3 bài nháp theo EKG/)

  // Switch to Gộp 1 bài -> button reads "Tạo bài nháp theo EKG", switch back to Tách riêng -> "Tạo 3 bài nháp theo EKG"
  await page.click('studio-mode-gop')
  await flush(page)
  assert.match(page.text, /Tạo bài nháp theo EKG/)
  assert.doesNotMatch(page.text, /Tạo 3 bài nháp theo EKG/)
  await page.click('studio-mode-tach')
  await flush(page)
  assert.match(page.text, /Tạo 3 bài nháp theo EKG/)

  // Generate in Tách riêng mode -> invokes /truyen-thong/tao 3 times (once per item)
  await page.click('studio-generate')
  await flush(page, 10)

  const taoCalls = calls.filter((c) => c.method === 'POST' && c.path === '/truyen-thong/tao')
  assert.equal(taoCalls.length, 3, 'Tách riêng with 3 items must call /truyen-thong/tao 3 times')
  assert.deepEqual(taoCalls.map((c) => (c.body as { sanPhamIds?: string[] }).sanPhamIds), [
    ['sp-ielts'],
    ['sp-fullstack'],
    ['sp-data'],
  ])
  assert.ok(page.el('studio-draft-tabs'), 'multi-draft switcher tabs must appear')
  assert.match(page.text, /1\. IELTS Thực Chiến 6\.5\+/)
  assert.match(page.text, /2\. Lập Trình Web Fullstack AI/)
  assert.match(page.text, /3\. Phân Tích Dữ Liệu Doanh Nghiệp/)
  assert.match(page.text, /Gửi duyệt cả 3/)
  assert.match(page.text, /Banner từ ảnh thực tế & dữ liệu EKG/)
  assert.equal(page.el('studio-progress'), null, 'progress hides again after generation completes')

  // Clicking "Gửi duyệt cả 3" submits all 3 drafts
  await page.click('studio-btn-submit-all')
  await flush(page, 6)
  const submitCalls = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/trinh-duyet'))
  assert.equal(submitCalls.length, 3, 'Gửi duyệt cả 3 must submit all 3 drafts')
  page.unmount()
})

test('6) TruyenThong hosts KenhKhachHang by default, opens StudioSoanBai on "Soạn bài mới", normalizes legacy ?tab via location.replace, avoids duplicate mount fetches, and clears stale khach', async () => {
  const { ref } = await import('vue')
  const { ROUTE } = await import('../../../core/run.ts')
  const { callApi, calls } = makeChannelApi({ laQuanLy: true, toi: 'tp.tuvan' })
  const navLog: Array<[string, Record<string, unknown>, Record<string, unknown>]> = []
  const replaced: string[] = []
  const prevLoc = (globalThis as Record<string, unknown>).location
  ;(globalThis as Record<string, unknown>).location = { replace: (url: string) => replaced.push(url) }
  try {
    const routeRef = ref({ name: 'truyenThong', params: {}, query: { tab: 'posts' } as Record<string, string> })

    const page = await mountSfc('features/truyen-thong/TruyenThong.vue', {
      callApi,
      provide: {
        [ROUTE]: routeRef,
        [NAVIGATE]: (name: string, params: Record<string, unknown> = {}, query: Record<string, unknown> = {}) => {
          navLog.push([name, params, query])
        },
      },
    })
    await flush(page)

    // Legacy ?tab=posts normalizes via location.replace (no history push) and opens Bài đăng
    assert.deepEqual(replaced, ['#/truyen-thong?tab=bai-dang'])
    assert.equal(navLog.length, 0, 'legacy redirect must not push a new history entry via navigate')
    assert.ok(page.el('kkh-wrap-bai-dang'), 'legacy ?tab=posts must open Bài đăng tab')

    // No duplicate initial fetches on mount (1 each for cau-hinh, bai, hoi-thoai)
    assert.equal(calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/cau-hinh').length, 1)
    assert.equal(calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/bai').length, 1)
    assert.equal(calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai').length, 1)

    // Deep-link ?khach=sb_lan opens detail, then clicking "Soạn bài mới" clears stale initialSenderId on return
    routeRef.value = { name: 'truyenThong', params: {}, query: { tab: 'hoi-thoai', khach: 'sb_lan' } }
    await flush(page)
    assert.ok(page.el('kct-panel'), 'deep-link ?khach=sb_lan must open detail panel')

    await page.click('kkh-btn-soan')
    await flush(page)
    assert.ok(page.el('studio-root'), 'Soạn bài mới must mount StudioSoanBai')
    assert.deepEqual(navLog.at(-1), ['truyenThong', {}, { tab: 'soan' }])

    // Returning from Studio goes back to KenhKhachHang WITHOUT reopening stale sb_lan
    await page.click('studio-back')
    await flush(page)
    assert.ok(page.el('kkh-root'), 'Quay lại danh sách must return to KenhKhachHang')
    assert.equal(page.el('kct-panel'), null, 'returning from Studio must not reopen stale deep-linked conversation')
    page.unmount()
  } finally {
    if (prevLoc === undefined) delete (globalThis as Record<string, unknown>).location
    else (globalThis as Record<string, unknown>).location = prevLoc
  }
})

test('7) 409 claim conflict does not navigate; StudioSoanBai Gộp 1 bài sends a single /tao with all selected IDs', async () => {
  const { callApi } = makeChannelApi({ laQuanLy: false, toi: 'nv.linh', claimConflict: 'nv.ha' })
  const navLog: Array<[string, Record<string, unknown>]> = []
  const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
    callApi,
    provide: { [NAVIGATE]: (name: string, params: Record<string, unknown> = {}) => navLog.push([name, params]) },
  })
  await flush(page)

  await page.click('bht-claim-sb_lan')
  await flush(page)
  assert.equal(navLog.length, 0, '409 claim conflict must not navigate to task')
  page.unmount()

  // StudioSoanBai Gộp 1 bài
  const cfg = makeCfg()
  const taoBodies: Array<{ sanPhamIds?: string[] }> = []
  const studioApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    if (init.method === 'POST' && path === '/truyen-thong/tao') {
      taoBodies.push(init.body as { sanPhamIds?: string[] })
      return { phienId: 'p-gop', baiId: '00000000-0000-4000-8000-000000000099' }
    }
    return null
  }
  const studioStream = async () => {
    const enc = new TextEncoder()
    const bai = {
      id: '00000000-0000-4000-8000-000000000099',
      brief: 'Bài gộp 2 khóa',
      nguon_slug: 'khoa_hoc',
      san_pham_ids: ['sp-ielts', 'sp-fullstack'],
      san_pham_snapshot: cfg.nguon.items.slice(0, 2),
      ban_a: 'Nội dung gộp A',
      ban_b: 'Nội dung gộp B',
      phuong_an_chon: 'A',
      poster_key: 'truyen-thong/gop.png',
      poster_nguon: 'ai',
      poster_sha256: 'shagop123',
      media_items: [],
      video_meta: null,
      kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
      trang_thai: 'nhap',
      che_do: 'sandbox',
      process_instance_id: null,
      hop_den_seq: null,
      fb_post_id: null,
      fb_permalink: null,
      loi_dang: null,
      tao_boi: 'nv.mkt',
      tao_luc: '2026-12-20T06:00:00.000Z',
      dang_luc: null,
      cap_nhat_luc: '2026-12-20T06:00:00.000Z',
    }
    const chunks = [enc.encode(`event: hoan-tat\ndata: ${JSON.stringify({ bai })}\n\n`)]
    let i = 0
    return {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }),
        cancel: async () => {},
      }),
    }
  }
  const sPage = await mountSfc('features/truyen-thong/StudioSoanBai.vue', {
    cfgData: cfg,
    callApi: studioApi,
    streamApi: studioStream,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(sPage)
  await sPage.click('studio-ekg-sp-fullstack')
  await sPage.click('studio-mode-gop')
  await sPage.click('studio-generate')
  await flush(sPage, 8)

  assert.equal(taoBodies.length, 1, 'Gộp 1 bài must call /truyen-thong/tao only once')
  assert.deepEqual(taoBodies[0].sanPhamIds, ['sp-ielts', 'sp-fullstack'])
  assert.equal(sPage.el('studio-draft-tabs'), null, 'single merged draft hides multi-draft tabs')
  assert.equal(sPage.el('studio-btn-submit-all'), null, 'single merged draft hides Gửi duyệt cả N')
  assert.match(sPage.text, /Ảnh vẽ bởi Image AI/, 'poster_nguon === ai shows honest Image AI caption')
  sPage.unmount()
})

test('8) Sandbox chat Enter uses keydown.enter.prevent so UiDialog form is not submitted/closed', async () => {
  const { callApi, calls } = makeChannelApi({ laQuanLy: false, toi: 'nv.linh' })
  const wrappedApi = async (path: string, init?: { method?: string; body?: unknown }) => {
    if (init?.method === 'POST' && path === '/truyen-thong/chat-thu') {
      calls.push({ method: 'POST', path, body: init.body })
      return {
        traLoi: 'Học phí IELTS 7.500.000đ ạ',
        kiemSoat: { trangThai: 'hop-le', loi: [] },
        lead: null,
        daTaoMoiLead: false,
      }
    }
    return callApi(path, init)
  }

  const page = await mountSfc('features/truyen-thong/TruyenThong.vue', {
    callApi: wrappedApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)

  await page.click('kkh-btn-sandbox')
  await flush(page)
  const inp = page.need('tt-chat-input')
  await page.input('tt-chat-input', 'Cho hỏi học phí IELTS?')
  let prevented = false
  assert.equal(typeof inp.props.onKeydown, 'function', '#tt-chat-input must bind keydown.enter.prevent')
  ;(inp.props.onKeydown as (e: { key: string; preventDefault: () => void }) => void)({
    key: 'Enter',
    preventDefault() { prevented = true },
  })
  await flush(page)

  assert.equal(prevented, true, 'Enter in Sandbox input must call preventDefault to avoid closing UiDialog')
  assert.ok(calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/chat-thu'))
  assert.ok(page.el('tt-bot-sandbox'), 'Sandbox dialog must remain open after pressing Enter')
  page.unmount()
})

test('8b) Sandbox quick reply QR_FILL_FORM updates placeholder without hardcoded fake name, and normal quick reply forwards payload', async () => {
  const { callApi } = makeChannelApi({ laQuanLy: false, toi: 'nv.linh' })
  const chatBodies: Array<Record<string, unknown>> = []
  const wrappedApi = async (path: string, init?: { method?: string; body?: unknown }) => {
    if (init?.method === 'POST' && path === '/truyen-thong/chat-thu') {
      chatBodies.push((init.body ?? {}) as Record<string, unknown>)
      return {
        traLoi: 'Học phí IELTS 7.500.000đ ạ',
        kiemSoat: { trangThai: 'hop-le', loi: [] },
        lead: null,
        daTaoMoiLead: false,
        quickReplies: [
          { title: 'Gửi SĐT tư vấn', payload: 'QR_FILL_FORM', prompt: '' },
          { title: 'Gặp tư vấn viên', payload: 'QR_HUMAN', prompt: 'Cho mình gặp tư vấn viên để hỗ trợ thêm nhé' },
        ],
      }
    }
    return callApi(path, init)
  }

  const page = await mountSfc('features/truyen-thong/TruyenThong.vue', {
    callApi: wrappedApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)
  await page.click('kkh-btn-sandbox')
  await flush(page)

  await page.input('tt-chat-input', 'Cho hỏi giá IELTS')
  await page.click('tt-chat-send')
  await flush(page)

  // Click QR_FILL_FORM -> focuses #tt-chat-input, sets hint placeholder, does NOT prefill a fake person name
  assert.ok(page.el('tt-qr-QR_FILL_FORM'), 'QR_FILL_FORM button must render')
  assert.ok(page.el('tt-qr-QR_HUMAN'), 'QR_HUMAN button must render')

  await page.click('tt-qr-QR_FILL_FORM')
  await flush(page)
  const chatInp = page.need('tt-chat-input')
  assert.equal(chatInp.props.value, '', 'QR_FILL_FORM must NOT prefill a hardcoded fake name')
  assert.equal(chatInp.props.placeholder, 'Nhập Họ tên - SĐT (vd: Minh Anh - 0912345678)')
  assert.equal(page.focused, 'tt-chat-input')

  // Click QR_HUMAN -> sends payload in POST /truyen-thong/chat-thu
  await page.click('tt-qr-QR_HUMAN')
  await flush(page)
  assert.equal(chatBodies.at(-1)?.payload, 'QR_HUMAN')
  assert.equal(chatBodies.at(-1)?.message, 'Cho mình gặp tư vấn viên để hỗ trợ thêm nhé')
  page.unmount()
})

test('9) KhungChiTiet renders error alert and close button even when previewRow is null and /hoi-thoai/:sid fails', async () => {
  let closed = 0
  const failingApi = async (path: string) => {
    if (path === '/truyen-thong/hoi-thoai/sb_missing') {
      throw new Error('Không tìm thấy cuộc trò chuyện')
    }
    return {}
  }
  const page = await mountSfc('features/truyen-thong/KhungChiTiet.vue', {
    mode: 'hoi-thoai',
    senderId: 'sb_missing',
    previewRow: null,
    callApi: failingApi,
    onClose: () => { closed++ },
  })
  await flush(page)

  assert.match(page.text, /Không tìm thấy cuộc trò chuyện/, 'error alert must be shown when detail fetch fails without previewRow')
  assert.ok(page.el('kct-close'), 'close button must remain visible when previewRow is null')
  await page.click('kct-close')
  assert.equal(closed, 1)
  page.unmount()
})

test('10) StudioSoanBai filters stale initialPost san_pham_ids against catalog and derives count/toggle from selectedItems', async () => {
  const cfg = makeCfg()
  const stalePost = {
    id: '33333333-3333-4333-8333-333333333333',
    brief: '',
    nguon_slug: 'khoa_hoc',
    san_pham_ids: ['removed-1', 'removed-2'],
    san_pham_snapshot: [],
    ban_a: 'Nháp cũ A',
    ban_b: 'Nháp cũ B',
    phuong_an_chon: 'A' as const,
    poster_key: null,
    poster_nguon: 'svg' as const,
    poster_sha256: null,
    media_items: [],
    video_meta: null,
    kiem_soat: { A: { trangThai: 'hop-le' as const, loi: [] }, B: { trangThai: 'hop-le' as const, loi: [] }, soLoiDaChan: 0 },
    trang_thai: 'nhap' as const,
    che_do: 'sandbox' as const,
    process_instance_id: null,
    hop_den_seq: null,
    fb_post_id: null,
    fb_permalink: null,
    loi_dang: null,
    tao_boi: 'nv.mkt',
    tao_luc: '2026-12-20T06:00:00.000Z',
    dang_luc: null,
    cap_nhat_luc: '2026-12-20T06:00:00.000Z',
    soBinhLuan: 0,
    soTinNhan: 0,
    soKhach: 0,
  }

  const page = await mountSfc('features/truyen-thong/StudioSoanBai.vue', {
    cfgData: cfg,
    initialPost: stalePost,
    callApi: async () => null,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)

  assert.match(page.text, /0 đã chọn/, 'stale IDs must not inflate selected count')
  assert.equal(page.el('studio-multi-mode'), null, 'stale IDs must not reveal multi-mode toggle')
  assert.match(page.text, /Tạo bài nháp theo EKG/)
  assert.equal(Boolean(page.need('studio-generate').props.disabled), true, 'generate disabled when no valid items and empty idea')
  page.unmount()
})

test('11) KhungChiTiet draft radiogroup has role=radio/aria-checked/roving tabindex + Arrow keys, mobile back button, and post tabpanel ARIA', async () => {
  const { callApi } = makeChannelApi({ laQuanLy: true, toi: 'tp.tuvan' })
  const draftPost = {
    id: '44444444-4444-4444-8444-444444444444',
    brief: 'Bài nháp kiểm tra radio',
    nguon_slug: 'khoa_hoc',
    san_pham_ids: ['sp-data'],
    san_pham_snapshot: [],
    ban_a: 'Nội dung bản nháp A',
    ban_b: 'Nội dung bản nháp B',
    phuong_an_chon: 'A' as const,
    poster_key: null,
    poster_nguon: 'svg' as const,
    poster_sha256: null,
    media_items: [],
    video_meta: null,
    kiem_soat: { A: { trangThai: 'hop-le' as const, loi: [] }, B: { trangThai: 'hop-le' as const, loi: [] }, soLoiDaChan: 0 },
    trang_thai: 'nhap' as const,
    che_do: 'sandbox' as const,
    process_instance_id: null,
    hop_den_seq: null,
    fb_post_id: null,
    fb_permalink: null,
    loi_dang: null,
    tao_boi: 'nv.mkt',
    tao_luc: '2026-12-20T06:00:00.000Z',
    dang_luc: null,
    cap_nhat_luc: '2026-12-20T06:00:00.000Z',
    soBinhLuan: 0,
    soTinNhan: 0,
    soKhach: 0,
  }
  let closed = 0
  const page = await mountSfc('features/truyen-thong/KhungChiTiet.vue', {
    mode: 'bai-dang',
    post: draftPost,
    callApi: async () => ({ bai: draftPost, thongKeFb: { luotThich: 0, luotBinhLuan: 0, luotChiaSe: 0, nguon: 'sandbox' }, tuongTac: [], khach: [] }),
    onClose: () => { closed++ },
  })
  await flush(page)

  const radioA = page.need('kct-draft-variant-A')
  const radioB = page.need('kct-draft-variant-B')
  assert.equal(radioA.props.role, 'radio')
  assert.equal(radioB.props.role, 'radio')
  assert.equal(radioA.props['aria-checked'], true)
  assert.equal(radioB.props['aria-checked'], false)
  assert.equal(radioA.props.tabindex, 0)
  assert.equal(radioB.props.tabindex, -1)

  // ArrowRight switches draft variant to B and moves focus
  ;(radioA.props.onKeydown as (e: { key: string; preventDefault: () => void }) => void)({ key: 'ArrowRight', preventDefault() {} })
  await flush(page)
  assert.equal(page.need('kct-draft-variant-B').props['aria-checked'], true)
  assert.equal(page.need('kct-draft-variant-B').props.tabindex, 0)
  assert.equal(page.focused, 'kct-draft-variant-B')

  // Mobile back button emits close
  await page.click('kct-back-list')
  assert.equal(closed, 1)
  page.unmount()

  // Published post interaction tablist <-> tabpanel linkage + ArrowRight navigation
  const pubPosts = await callApi('/truyen-thong/bai') as Array<Record<string, unknown>>
  const pubPage = await mountSfc('features/truyen-thong/KhungChiTiet.vue', {
    mode: 'bai-dang',
    post: pubPosts[0],
    callApi,
  })
  await flush(pubPage)
  const cmtTab = pubPage.need('kct-post-tab-comments')
  const msgTab = pubPage.need('kct-post-tab-messages')
  assert.equal(cmtTab.props['aria-controls'], 'kct-post-panel-comments')
  assert.equal(msgTab.props['aria-controls'], 'kct-post-panel-messages')
  assert.equal(pubPage.need('kct-post-panel-comments').props.role, 'tabpanel')
  ;(cmtTab.props.onKeydown as (e: { key: string; preventDefault: () => void }) => void)({ key: 'ArrowRight', preventDefault() {} })
  await flush(pubPage)
  assert.equal(pubPage.need('kct-post-tab-messages').props['aria-selected'], true)
  assert.equal(pubPage.need('kct-post-panel-messages').props.role, 'tabpanel')
  assert.equal(pubPage.focused, 'kct-post-tab-messages')
  pubPage.unmount()
})

test('12) KenhKhachHang manages drawer focus, guards Escape on SELECT/dialog/#tro-ly-noi, and wires ARIA on tabs/filters/rows', async () => {
  const win = makeWindowStub()
  try {
    const { callApi } = makeChannelApi({ laQuanLy: true, toi: 'tp.tuvan' })
    const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
      callApi,
      provide: { [NAVIGATE]: () => {} },
    })
    await flush(page)

    // Filter chips announce aria-pressed
    assert.equal(page.need('bht-filter-all').props['aria-pressed'], true)
    assert.equal(page.need('bht-filter-mine').props['aria-pressed'], false)

    // Tabs wire aria-controls and roving tabindex
    assert.equal(page.need('kkh-tab-hoi-thoai').props['aria-controls'], 'kkh-wrap-hoi-thoai')
    assert.equal(page.need('kkh-tab-hoi-thoai').props.tabindex, 0)
    assert.equal(page.need('kkh-tab-bai-dang').props.tabindex, -1)
    assert.equal(page.need('kkh-wrap-hoi-thoai').props.role, 'tabpanel')

    // Click row -> sets aria-current and moves focus to #kct-close
    await page.click('bht-row-sb_lan')
    await flush(page)
    assert.equal(page.need('bht-row-sb_lan').props['aria-current'], 'true')
    assert.equal(page.focused, 'kct-close')

    // Escape is ignored while a SELECT is focused or #tro-ly-noi is open
    const doc = globalThis.document as unknown as Record<string, unknown>
    doc.activeElement = { tagName: 'SELECT' }
    win.dispatchKey('Escape')
    await flush(page)
    assert.ok(page.el('kct-panel'), 'Escape must not close drawer while SELECT is focused')

    doc.activeElement = null
    doc.querySelector = (sel: string) => (sel.includes('#tro-ly-noi') ? {} : null)
    win.dispatchKey('Escape')
    await flush(page)
    assert.ok(page.el('kct-panel'), 'Escape must not close drawer while #tro-ly-noi is open')

    // Plain Escape closes drawer and restores focus to trigger row
    doc.querySelector = () => null
    win.dispatchKey('Escape')
    await flush(page)
    assert.equal(page.el('kct-panel'), null)
    assert.equal(page.focused, 'bht-row-sb_lan')

    // ArrowRight on tablist switches to Bài đăng and focuses it
    ;(page.need('kkh-tab-hoi-thoai').props.onKeydown as (e: { key: string; preventDefault: () => void }) => void)({
      key: 'ArrowRight',
      preventDefault() {},
    })
    await flush(page)
    assert.equal(page.need('kkh-tab-bai-dang').props['aria-selected'], true)
    assert.equal(page.need('kkh-wrap-bai-dang').props.role, 'tabpanel')
    assert.equal(page.focused, 'kkh-tab-bai-dang')
    page.unmount()
  } finally {
    win.restore()
  }
})

test('13) BangBaiDang surfaces posts-load failure in UiAlert instead of mimicking empty state', async () => {
  const { callApi } = makeChannelApi({ laQuanLy: true, toi: 'tp.tuvan' })
  const failingPostsApi = async (path: string, init?: { method?: string; body?: unknown }) => {
    if (path === '/truyen-thong/bai') throw new Error('Không thể tải danh sách bài đăng từ máy chủ')
    return callApi(path, init)
  }

  const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
    callApi: failingPostsApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)
  await page.click('kkh-tab-bai-dang')
  await flush(page)

  assert.match(page.text, /Không thể tải danh sách bài đăng từ máy chủ/)
  assert.doesNotMatch(page.text, /Chưa có bài đăng nào trong mục này/, 'must not show empty message while error is set')
  page.unmount()

  // Also verify TruyenThong propagates postsError down to KenhKhachHang / BangBaiDang
  const hostPage = await mountSfc('features/truyen-thong/TruyenThong.vue', {
    callApi: failingPostsApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(hostPage)
  await hostPage.click('kkh-tab-bai-dang')
  await flush(hostPage)
  assert.match(hostPage.text, /Không thể tải danh sách bài đăng từ máy chủ/)
  assert.doesNotMatch(hostPage.text, /Chưa có bài đăng nào trong mục này/)
  hostPage.unmount()
})

test('14) StudioSoanBai: loading state before cfgData, checkbox ARIA on EKG items, labeled inputs + Esc, and inline submitError near footer', async () => {
  // Loading state when cfgData is null (does not flash empty EKG message)
  const loadingPage = await mountSfc('features/truyen-thong/StudioSoanBai.vue', {
    cfgData: null,
    callApi: async () => null,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(loadingPage)
  assert.match(loadingPage.text, /Đang tải danh mục EKG/)
  assert.doesNotMatch(loadingPage.text, /Chưa có danh mục EKG/)
  loadingPage.unmount()

  const cfg = makeCfg()
  const draft = {
    id: '55555555-5555-4555-8555-555555555555',
    brief: 'Bài nháp kiểm thử gửi duyệt',
    nguon_slug: 'khoa_hoc',
    san_pham_ids: ['sp-ielts'],
    san_pham_snapshot: [cfg.nguon.items[0]],
    ban_a: 'Bản A kiểm thử',
    ban_b: 'Bản B kiểm thử',
    phuong_an_chon: 'A' as const,
    poster_key: null,
    poster_nguon: 'svg' as const,
    poster_sha256: null,
    media_items: [],
    video_meta: null,
    kiem_soat: { A: { trangThai: 'hop-le' as const, loi: [] }, B: { trangThai: 'hop-le' as const, loi: [] }, soLoiDaChan: 0 },
    trang_thai: 'nhap' as const,
    che_do: 'sandbox' as const,
    process_instance_id: null,
    hop_den_seq: null,
    fb_post_id: null,
    fb_permalink: null,
    loi_dang: null,
    tao_boi: 'nv.mkt',
    tao_luc: '2026-12-20T06:00:00.000Z',
    dang_luc: null,
    cap_nhat_luc: '2026-12-20T06:00:00.000Z',
    soBinhLuan: 0,
    soTinNhan: 0,
    soKhach: 0,
  }

  const page = await mountSfc('features/truyen-thong/StudioSoanBai.vue', {
    cfgData: cfg,
    initialPost: draft,
    callApi: async (path: string, init?: { method?: string }) => {
      if (init?.method === 'POST' && path.endsWith('/trinh-duyet')) {
        throw new Error('Không thể khởi tạo luồng duyệt bài')
      }
      return null
    },
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)

  // Step 1 checkbox semantics
  const ieltsBtn = page.need('studio-ekg-sp-ielts')
  const fsBtn = page.need('studio-ekg-sp-fullstack')
  assert.equal(ieltsBtn.props.role, 'checkbox')
  assert.equal(ieltsBtn.props['aria-checked'], true)
  assert.equal(fsBtn.props.role, 'checkbox')
  assert.equal(fsBtn.props['aria-checked'], false)

  // Labeled inputs + Esc closes #studio-edit-note
  assert.equal(page.need('studio-idea').props['aria-label'], 'Ý tưởng bài viết')
  await page.click('studio-btn-edit-text')
  await flush(page)
  const noteInput = page.need('studio-edit-note')
  assert.equal(noteInput.props['aria-label'], 'Ghi chú sửa chữ')
  assert.equal(page.focused, 'studio-edit-note')
  ;(noteInput.props['onUpdate:modelValue'] as ((v: string) => void) | undefined)?.('Viết ngắn hơn')
  ;(noteInput.props.onKeydown as (e: { key: string }) => void)({ key: 'Escape' })
  await flush(page)
  assert.equal(page.el('studio-edit-note'), null, 'Escape must close #studio-edit-note')

  // Submit failure surfaces near Step 3 footer via #studio-submit-error
  await page.click('studio-btn-submit-one')
  await flush(page)
  assert.ok(page.el('studio-submit-error'), 'submit error must render inline near Step 3 footer')
  assert.match(page.text, /Không thể khởi tạo luồng duyệt bài/)
  page.unmount()
})

test('15) KenhKhachHang prefers live danhSachTuVan names over stale config and Sandbox forwards QR_DANH_MUC / QR_SP_<id> payloads', async () => {
  const { callApi } = makeChannelApi({ laQuanLy: true, toi: 'tp.tuvan' })
  const chatBodies: Array<Record<string, unknown>> = []
  const wrappedApi = async (path: string, init?: { method?: string; body?: unknown }) => {
    if ((!init?.method || init.method === 'GET') && path === '/truyen-thong/hoi-thoai') {
      const base = await callApi(path, init) as Record<string, unknown>
      return {
        ...base,
        danhSachTuVan: [
          { username: 'nv.linh', ten: 'Võ Khánh Linh (Live EKG)', nhom: ['tu-van-quan-1'] },
        ],
      }
    }
    if (init?.method === 'POST' && path === '/truyen-thong/chat-thu') {
      const body = (init.body ?? {}) as Record<string, unknown>
      chatBodies.push(body)
      if (body.payload === 'QR_DANH_MUC') {
        return {
          traLoi: 'Trung tâm hiện có các khóa IELTS và Fullstack AI ạ.',
          kiemSoat: { trangThai: 'hop-le', loi: [] },
          lead: null,
          daTaoMoiLead: false,
          quickReplies: [
            { title: 'Lập Trình Web Fullst', payload: 'QR_SP_sp-fullstack', prompt: 'Cho mình hỏi chi tiết và học phí của Lập Trình Web Fullstack AI' },
          ],
        }
      }
      return {
        traLoi: 'Học phí IELTS 7.500.000đ ạ',
        kiemSoat: { trangThai: 'hop-le', loi: [] },
        lead: null,
        daTaoMoiLead: false,
        quickReplies: [
          { title: 'Xem khóa khác', payload: 'QR_DANH_MUC', prompt: 'Cho mình xem thêm các khóa học khác' },
        ],
      }
    }
    return callApi(path, init)
  }

  const page = await mountSfc('features/truyen-thong/TruyenThong.vue', {
    callApi: wrappedApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)

  // Live danhSachTuVan name must win over stale cauHinh.danh_sach_tu_van name in manager assign dropdown
  assert.match(page.text, /Võ Khánh Linh \(Live EKG\) \(nv\.linh\)/)
  assert.doesNotMatch(page.text, /Võ Khánh Linh \(nv\.linh\)/)

  // Sandbox quick replies forward QR_DANH_MUC -> renders Step 1 QR_SP_sp-fullstack -> forwards QR_SP_sp-fullstack
  await page.click('kkh-btn-sandbox')
  await flush(page)
  await page.input('tt-chat-input', 'Hỏi khóa IELTS')
  await page.click('tt-chat-send')
  await flush(page)
  assert.ok(page.el('tt-qr-QR_DANH_MUC'))
  await page.click('tt-qr-QR_DANH_MUC')
  await flush(page)
  assert.equal(chatBodies.at(-1)?.payload, 'QR_DANH_MUC')
  assert.ok(page.el('tt-qr-QR_SP_sp-fullstack'))
  await page.click('tt-qr-QR_SP_sp-fullstack')
  await flush(page)
  assert.equal(chatBodies.at(-1)?.payload, 'QR_SP_sp-fullstack')
  page.unmount()
})

test('16) KhungChiTiet nurture panel auto-opens on chamSoc customer, collapses on open case, and wires run-now & stop controls', async () => {
  const { callApi, calls } = makeChannelApi({ laQuanLy: false, toi: 'nv.linh' })
  let tuanLich = [
    {
      id: 'cs-t1',
      sender_id: 'sb_tuan',
      buoc: 1,
      loai: 'messenger',
      tieu_de: 'Nhắc nhẹ',
      noi_dung: 'Chào Tuấn Anh, bạn còn băn khoăn gì về IELTS 6.5+ không ạ?',
      gui_luc: '2026-12-20T16:06:00.000Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    {
      id: 'cs-t2',
      sender_id: 'sb_tuan',
      buoc: 2,
      loai: 'uu-dai',
      tieu_de: 'Gửi ưu đãi',
      noi_dung: 'Ưu đãi giảm 10% trước khai giảng 7 ngày ạ.',
      gui_luc: '2026-12-21T03:00:00.000Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
  ]

  const wrappedApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_tuan') {
      const base = await callApi(path, init) as Record<string, unknown>
      return { ...base, lich: tuanLich.map((s) => ({ ...s })) }
    }
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_lan') {
      const base = await callApi(path, init) as Record<string, unknown>
      return {
        ...base,
        lich: [
          {
            id: 'cs-l1',
            sender_id: 'sb_lan',
            buoc: 1,
            loai: 'messenger',
            tieu_de: 'Nhắc nhẹ',
            noi_dung: 'Hỏi thăm lịch học',
            gui_luc: '2026-12-20T16:06:00.000Z',
            trang_thai: 'tam-dung',
            ket_qua: 'Đang có tư vấn viên phụ trách',
            nguoi_phu_trach: '',
          },
        ],
      }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_tuan/cham-soc/chay-ngay') {
      calls.push({ method, path, body: init.body })
      tuanLich = tuanLich.map((s, idx) =>
        idx === 0 ? { ...s, trang_thai: 'da-gui', ket_qua: 'Đã gửi trong 24 giờ' } : s,
      )
      return {
        ok: true,
        buoc: 1,
        tieuDe: 'Nhắc nhẹ',
        quyetDinh: 'gui',
        ketQua: 'Đã gửi trong 24 giờ',
        lich: tuanLich,
      }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_tuan/cham-soc/dung') {
      calls.push({ method, path, body: init.body })
      tuanLich = tuanLich.map((s) =>
        s.trang_thai === 'cho' || s.trang_thai === 'tam-dung'
          ? { ...s, trang_thai: 'bo-qua', ket_qua: 'Dừng thủ công bởi nv.linh' }
          : s,
      )
      return { ok: true, lich: tuanLich }
    }
    return callApi(path, init)
  }

  const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
    callApi: wrappedApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)

  // Open customer with active open case (sb_lan) -> nurture box exists but starts collapsed
  await page.click('bht-row-sb_lan')
  await flush(page)
  assert.ok(page.el('kct-nurture-box'), 'nurture box renders when lich is non-empty')
  assert.equal(page.need('kct-nurture-toggle').props['aria-expanded'], false, 'collapsed by default on open case')
  assert.equal(page.el('kct-nurture-run'), null)

  // Open customer in Chăm sóc tự động (sb_tuan, taskId === null) -> auto-opens
  await page.click('bht-row-sb_tuan')
  await flush(page)
  assert.equal(page.need('kct-nurture-toggle').props['aria-expanded'], true, 'auto-opens on chamSoc customer')
  assert.match(page.text, /Lịch chăm sóc tự động/)
  assert.match(page.text, /2 bước chờ/)
  assert.match(page.text, /Bước 1 · Nhắc nhẹ/)
  assert.match(page.text, /Bước 2 · Gửi ưu đãi/)
  assert.match(page.text, /Đang chờ/)
  assert.ok(page.el('kct-nurture-run'))
  assert.ok(page.el('kct-nurture-stop'))

  const listLoadsBefore = calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai').length

  // Click Chạy thử bước tới ngay -> POST /cham-soc/chay-ngay + refresh conversation + refresh list
  await page.click('kct-nurture-run')
  await flush(page, 6)
  assert.ok(
    calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/hoi-thoai/sb_tuan/cham-soc/chay-ngay'),
    '#kct-nurture-run must call POST /truyen-thong/hoi-thoai/sb_tuan/cham-soc/chay-ngay',
  )
  assert.match(page.text, /1 bước chờ/)
  assert.match(page.text, /Đã gửi/)
  const listLoadsAfterRun = calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai').length
  assert.ok(listLoadsAfterRun > listLoadsBefore, 'nurture-updated must refresh conversations list after run-now')

  // Click Dừng chăm sóc -> POST /cham-soc/dung + refresh conversation + refresh list
  await page.click('kct-nurture-stop')
  await flush(page, 6)
  assert.ok(
    calls.some((c) => c.method === 'POST' && c.path === '/truyen-thong/hoi-thoai/sb_tuan/cham-soc/dung'),
    '#kct-nurture-stop must call POST /truyen-thong/hoi-thoai/sb_tuan/cham-soc/dung',
  )
  assert.match(page.text, /Đã kết thúc/)
  assert.match(page.text, /Đã dừng/)
  assert.equal(page.el('kct-nurture-run'), null, 'action row hides once no pending steps remain')
  assert.equal(page.el('kct-nurture-stop'), null)
  const listLoadsAfterStop = calls.filter((c) => c.method === 'GET' && c.path === '/truyen-thong/hoi-thoai').length
  assert.ok(listLoadsAfterStop > listLoadsAfterRun, 'nurture-updated must refresh conversations list after stop')

  page.unmount()
})

test('17) KhungChiTiet: heldByOther disables #kct-nurture-stop, aria-controls toggles with panel, showWhyBanner hides "Tạm dừng:", and quyetDinh loi/hoan/tam-dung/goi-dien toast & error states', async () => {
  toasts.splice(0, toasts.length)
  let nextDecision: { quyetDinh: string; ketQua: string } = { quyetDinh: 'loi', ketQua: 'Graph API trả lỗi 500' }
  const stopCalls: string[] = []

  const makeStep = (sid: string, trangThai: 'cho' | 'tam-dung' = 'cho') => ({
    id: `cs-${sid}-1`,
    sender_id: sid,
    buoc: 1,
    loai: 'messenger' as const,
    tieu_de: 'Nhắc nhẹ',
    noi_dung: 'Nhắc nhẹ lớp học',
    gui_luc: '2026-12-20T16:06:00.000Z',
    trang_thai: trangThai,
    ket_qua: '',
    nguoi_phu_trach: '',
  })

  const makeRow = (sid: string, nguoiGiu: string, lyDo = '', taskId: string | null = null) => ({
    senderId: sid,
    hoTen: `Khách ${sid}`,
    sanPham: 'IELTS 6.5+',
    chiNhanh: 'Quận 1',
    lyDo,
    tinCuoi: 'Chào shop',
    tinCuoiLuc: '2026-12-20T05:00:00.000Z',
    choTu: null,
    nguoiGiu,
    taskId,
    processInstanceId: taskId ? `pi-${sid}` : null,
    nhom: ['tu-van-q1'],
    sdt: '',
  })

  // 1) Non-manager viewing case held by another consultant (nv.ha) -> #kct-nurture-stop disabled with title, #kct-nurture-run disabled with title
  const staffApi = async (path: string, init: { method?: string } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_held') {
      return {
        row: makeRow('sb_held', 'nv.ha', 'Tạm dừng: Nhắc nhẹ', 'task-held'),
        messages: [],
        khach: null,
        lich: [makeStep('sb_held', 'tam-dung')],
        laQuanLy: false,
        toi: 'nv.linh',
      }
    }
    if (method === 'POST' && path.endsWith('/cham-soc/dung')) {
      stopCalls.push(path)
      return { ok: true, lich: [] }
    }
    return {}
  }

  const heldPage = await mountSfc('features/truyen-thong/KhungChiTiet.vue', {
    mode: 'hoi-thoai',
    senderId: 'sb_held',
    laQuanLy: false,
    toi: 'nv.linh',
    consultants: [{ username: 'nv.ha', label: 'Phạm Thu Hà (nv.ha)' }],
    callApi: staffApi,
  })
  await flush(heldPage)

  // Collapsed -> aria-controls must be undefined; showWhyBanner must hide "Tạm dừng:"
  assert.equal(heldPage.need('kct-nurture-toggle').props['aria-controls'], undefined)
  assert.doesNotMatch(heldPage.text, /Vì sao cần người/, '"Tạm dừng:" must not trigger Vì sao cần người banner')

  // Expand nurture box -> aria-controls becomes kct-nurture-body
  await heldPage.click('kct-nurture-toggle')
  await flush(heldPage)
  assert.equal(heldPage.need('kct-nurture-toggle').props['aria-controls'], 'kct-nurture-body')

  const runBtn = heldPage.need('kct-nurture-run')
  const stopBtn = heldPage.need('kct-nurture-stop')
  assert.equal(Boolean(runBtn.props.disabled), true)
  assert.match(String(runBtn.props.title ?? ''), /Phạm Thu Hà/)
  assert.equal(Boolean(stopBtn.props.disabled), true, '#kct-nurture-stop must be disabled when held by another consultant')
  assert.match(String(stopBtn.props.title ?? ''), /Phạm Thu Hà.*không thể dừng/)
  assert.equal(stopCalls.length, 0)
  heldPage.unmount()

  // 2) Manager viewing same held case -> #kct-nurture-stop enabled
  const mgrPage = await mountSfc('features/truyen-thong/KhungChiTiet.vue', {
    mode: 'hoi-thoai',
    senderId: 'sb_held',
    laQuanLy: true,
    toi: 'tp.tuvan',
    callApi: staffApi,
  })
  await flush(mgrPage)
  await mgrPage.click('kct-nurture-toggle')
  await flush(mgrPage)
  assert.equal(Boolean(mgrPage.need('kct-nurture-stop').props.disabled), false, 'manager must be able to stop nurture')
  mgrPage.unmount()

  // 3) quyetDinh handling: loi (tone:bad + convError), hoan (tone:info), tam-dung (tone:info), goi-dien (tone:good)
  const decisionApi = async (path: string, init: { method?: string } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && path === '/truyen-thong/hoi-thoai/sb_dec') {
      return {
        row: makeRow('sb_dec', '', 'Bước tiếp: Nhắc nhẹ · 10:00', null),
        messages: [],
        khach: null,
        lich: [makeStep('sb_dec', 'cho')],
        laQuanLy: false,
        toi: 'nv.linh',
      }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_dec/cham-soc/chay-ngay') {
      return {
        ok: nextDecision.quyetDinh !== 'loi' && nextDecision.quyetDinh !== 'hoan',
        buoc: 1,
        tieuDe: 'Nhắc nhẹ',
        quyetDinh: nextDecision.quyetDinh,
        ketQua: nextDecision.ketQua,
        lich: [makeStep('sb_dec', 'cho')],
      }
    }
    return {}
  }

  const decPage = await mountSfc('features/truyen-thong/KhungChiTiet.vue', {
    mode: 'hoi-thoai',
    senderId: 'sb_dec',
    laQuanLy: false,
    toi: 'nv.linh',
    callApi: decisionApi,
  })
  await flush(decPage)

  // 'loi' -> bad toast + inline convError preserved after silent reload
  nextDecision = { quyetDinh: 'loi', ketQua: 'Graph API trả lỗi 500' }
  await decPage.click('kct-nurture-run')
  await flush(decPage)
  assert.equal(toasts.at(-1)?.tone, 'bad')
  assert.match(decPage.text, /Graph API trả lỗi 500/)

  // 'hoan' -> info toast with ketQua
  nextDecision = { quyetDinh: 'hoan', ketQua: 'Tạm hoãn do Flowable bận' }
  await decPage.click('kct-nurture-run')
  await flush(decPage)
  assert.equal(toasts.at(-1)?.tone, 'info')
  assert.equal(toasts.at(-1)?.message, 'Tạm hoãn do Flowable bận')

  // 'tam-dung' -> info toast with ketQua
  nextDecision = { quyetDinh: 'tam-dung', ketQua: 'Đang có tư vấn viên phụ trách' }
  await decPage.click('kct-nurture-run')
  await flush(decPage)
  assert.equal(toasts.at(-1)?.tone, 'info')
  assert.equal(toasts.at(-1)?.message, 'Đang có tư vấn viên phụ trách')

  // 'goi-dien' -> good toast
  nextDecision = { quyetDinh: 'goi-dien', ketQua: 'Đã chuyển tư vấn viên gọi' }
  await decPage.click('kct-nurture-run')
  await flush(decPage)
  assert.equal(toasts.at(-1)?.tone, 'good')
  decPage.unmount()
})

test('18) KhungChiTiet: scoped nurtureAction splits button labels and prevents cross-customer busy/error leakage when switching customers mid-flight', async () => {
  toasts.splice(0, toasts.length)
  const { callApi } = makeChannelApi({ laQuanLy: false, toi: 'nv.linh' })
  let rejectRunA!: (err: Error) => void
  const pendingRunA = new Promise<never>((_r, rej) => { rejectRunA = rej })
  let resolveStopB!: (val: unknown) => void
  const pendingStopB = new Promise((res) => { resolveStopB = res })

  const stepFor = (sid: string) => ([{
    id: `cs-${sid}`,
    sender_id: sid,
    buoc: 1,
    loai: 'messenger',
    tieu_de: 'Nhắc nhẹ',
    noi_dung: 'Nhắc nhẹ',
    gui_luc: '2026-12-20T16:06:00.000Z',
    trang_thai: 'cho',
    ket_qua: '',
    nguoi_phu_trach: '',
  }])

  const wrappedApi = async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? 'GET'
    if (method === 'GET' && (path === '/truyen-thong/hoi-thoai/sb_tuan' || path === '/truyen-thong/hoi-thoai/sb_quoc')) {
      const sid = path.endsWith('sb_tuan') ? 'sb_tuan' : 'sb_quoc'
      const base = await callApi(path, init) as Record<string, unknown>
      return { ...base, lich: stepFor(sid) }
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_tuan/cham-soc/chay-ngay') {
      return pendingRunA
    }
    if (method === 'POST' && path === '/truyen-thong/hoi-thoai/sb_quoc/cham-soc/dung') {
      return pendingStopB
    }
    return callApi(path, init)
  }

  const page = await mountSfc('features/truyen-thong/KenhKhachHang.vue', {
    callApi: wrappedApi,
    provide: { [NAVIGATE]: () => {} },
  })
  await flush(page)

  const textOf = (el: { text: string; children: Array<{ text: string; children: unknown[] }> }): string =>
    el.text + el.children.map((c) => textOf(c as typeof el)).join('')

  // Select Customer A (sb_tuan) and trigger run-now (stays pending)
  await page.click('bht-row-sb_tuan')
  await flush(page)
  const runPromise = page.click('kct-nurture-run')
  await page.settle()

  // Split labels: #kct-nurture-run shows "Đang chạy…", #kct-nurture-stop stays "Dừng chăm sóc" (disabled while running)
  assert.match(textOf(page.need('kct-nurture-run')), /Đang chạy…/)
  assert.match(textOf(page.need('kct-nurture-stop')), /Dừng chăm sóc/)
  assert.doesNotMatch(textOf(page.need('kct-nurture-stop')), /Đang dừng…/)

  // Switch to Customer B (sb_quoc) while A's request is still pending -> B's buttons MUST NOT be disabled or busy!
  await page.click('bht-row-sb_quoc')
  await flush(page)
  assert.equal(Boolean(page.need('kct-nurture-run').props.disabled), false, 'Customer B run button must not be disabled by Customer A in-flight run')
  assert.equal(Boolean(page.need('kct-nurture-stop').props.disabled), false, 'Customer B stop button must not be disabled by Customer A in-flight run')
  assert.match(textOf(page.need('kct-nurture-run')), /Chạy thử bước tới ngay/)

  // Customer A's request rejects -> MUST NOT leak convError onto Customer B!
  rejectRunA(new Error('Lỗi riêng của khách A'))
  await runPromise
  await flush(page)
  assert.doesNotMatch(page.text, /Lỗi riêng của khách A/, 'Customer A error must not leak into Customer B panel')

  // Trigger stop on Customer B -> #kct-nurture-stop shows "Đang dừng…" while #kct-nurture-run stays "Chạy thử bước tới ngay"
  const stopPromise = page.click('kct-nurture-stop')
  await page.settle()
  assert.match(textOf(page.need('kct-nurture-stop')), /Đang dừng…/)
  assert.match(textOf(page.need('kct-nurture-run')), /Chạy thử bước tới ngay/)
  resolveStopB({ ok: true, lich: [{ ...stepFor('sb_quoc')[0], trang_thai: 'bo-qua' }] })
  await stopPromise
  await flush(page)

  page.unmount()
})
