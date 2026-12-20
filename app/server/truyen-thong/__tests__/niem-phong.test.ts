// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dungKhoiKenhKhach, docKhoiKenhKhach } from '../niem-phong.ts'
import type { TuongTacFbRow } from '../types.ts'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'

const TEMPLATE_BPMN_URL = new URL('../../../processes/kenh-khach/tiep-nhan-khach.bpmn20.xml', import.meta.url)

function mkRow(partial: Partial<TuongTacFbRow> & Pick<TuongTacFbRow, 'id' | 'chieu' | 'noi_dung'>): TuongTacFbRow {
  return {
    bai_id: null,
    external_id: null,
    loai: 'messenger',
    che_do: 'sandbox',
    sender_id: 'sbx_cust_1',
    sender_name: 'Trả lời tự động',
    phan_hoi: null,
    kiem_soat_ok: true,
    canh_bao: [],
    da_xu_ly: true,
    tao_luc: '2026-12-20T03:00:00.000Z',
    ...partial,
  }
}

test('dungKhoiKenhKhach filters 5 sample rows: keeps AI price reply + EKG canCu, keeps blocked reply, excludes customer/staff/no-price bot', () => {
  const rows: TuongTacFbRow[] = [
    // 1. Customer message mentioning price & percent
    mkRow({
      id: 'r1',
      chieu: 'vao',
      sender_name: 'Trần Minh Anh',
      noi_dung: 'Khóa IELTS Thực Chiến 6.5+ 7.500.000đ có giảm 20% không?',
      tao_luc: '2026-12-20T03:00:00.000Z',
    }),
    // 2. AI bot reply with official price & EKG match
    mkRow({
      id: 'r2',
      chieu: 'ra',
      sender_name: 'Trả lời tự động',
      noi_dung: 'Khóa IELTS Thực Chiến 6.5+ có học phí 7.500.000đ, ưu đãi giảm 10% khi đăng ký sớm.',
      tao_luc: '2026-12-20T03:00:05.000Z',
    }),
    // 3. AI bot blocked by Quy chế
    mkRow({
      id: 'r3',
      chieu: 'ra',
      sender_name: 'Trả lời tự động',
      noi_dung: 'Giảm 50% chỉ còn 3.000.000đ, cam kết 100% đậu!',
      kiem_soat_ok: false,
      canh_bao: [
        { loai: 'phan-tram-sai', giaTri: '50%', lyDo: 'Mức ưu đãi "50%" không có trong dữ liệu EKG' },
        { loai: 'tu-cam', giaTri: 'cam kết 100%', lyDo: 'Chứa cụm từ bị cấm theo Quy chế truyền thông: "cam kết 100%"' },
      ],
      tao_luc: '2026-12-20T03:01:00.000Z',
    }),
    // 4. Human consultant reply mentioning price -> must be excluded
    mkRow({
      id: 'r4',
      chieu: 'ra',
      sender_name: 'Nguyễn Lan (Tư vấn viên)',
      noi_dung: 'Chào anh, em xác nhận học phí 7.500.000đ và giảm 10% theo quy chế ạ.',
      tao_luc: '2026-12-20T03:02:00.000Z',
    }),
    // 5. AI bot reply without price or percentage (including phone + "đến" and year + "đăng ký") -> must be excluded
    mkRow({
      id: 'r5',
      chieu: 'ra',
      sender_name: 'Trả lời tự động',
      noi_dung: 'Chào anh/chị, hotline 0901234567 đến 21h hằng ngày, khai giảng năm 2026 đăng ký tại Quận 1 ạ.',
      tao_luc: '2026-12-20T03:03:00.000Z',
    }),
  ]

  const res = dungKhoiKenhKhach(rows, {
    baiId: 'bai-uuid-1',
    chamSoc: 'co',
    ekg: [
      { ma: 'KH-01', ten: 'IELTS Thực Chiến 6.5+', giaHienThi: '7.500.000đ' },
      { ma: 'KH-02', ten: 'TOEIC 750+ Cấp Tốc', giaHienThi: '7.500.000đ' },
      { ma: 'KH-03', ten: 'Giao Tiếp Cơ Bản', giaHienThi: '4.500.000đ' },
    ],
  })

  assert.equal(res.baiId, 'bai-uuid-1')
  assert.equal(res.chamSoc, 'co')
  assert.equal(res.traLoiTuDong.length, 1)
  assert.equal(res.biChan.length, 1)

  assert.equal(res.traLoiTuDong[0].luc, '2026-12-20T03:00:05.000Z')
  assert.match(res.traLoiTuDong[0].noiDung, /7\.500\.000đ/)
  assert.deepEqual(res.traLoiTuDong[0].canCu, [{ ma: 'KH-01', gia: '7.500.000đ' }])

  assert.equal(res.biChan[0].luc, '2026-12-20T03:01:00.000Z')
  assert.match(res.biChan[0].noiDung, /Giảm 50%/)
  assert.match(res.biChan[0].lyDo, /50%/)
  assert.match(res.biChan[0].lyDo, /cam kết 100%/)

  // Staff row never leaks into either array
  assert.ok(!JSON.stringify(res).includes('em xác nhận học phí'))
})

test('dungKhoiKenhKhach excludes (Nhân viên) & app Facebook echoes, deduplicates paired luong-khach canh_bao rows, and matches price-only EKG refs', () => {
  const err = [{ loai: 'gia-sai' as const, giaTri: '2.000.000đ', lyDo: 'Số tiền "2.000.000đ" không khớp dữ liệu EKG/danh mục hiện tại' }]
  const rows: TuongTacFbRow[] = [
    // Staff via manual reply
    mkRow({
      id: 's1',
      chieu: 'ra',
      sender_name: 'An Nguyễn (Nhân viên)',
      noi_dung: 'Giá ưu đãi 4.500.000đ ạ',
    }),
    // Staff via Facebook app echo
    mkRow({
      id: 's2',
      chieu: 'ra',
      sender_name: 'Nhân viên (app Facebook)',
      noi_dung: 'Bên em giảm 15% cho anh nhé',
    }),
    // Staff via uppercase (TƯ VẤN VIÊN)
    mkRow({
      id: 's3',
      chieu: 'ra',
      sender_name: 'NGUYỄN LAN (TƯ VẤN VIÊN)',
      noi_dung: 'Học phí 4.500.000đ nhé anh',
    }),
    // Automated nurture message with price only (no product name)
    mkRow({
      id: 'a1',
      chieu: 'ra',
      sender_name: 'Chăm sóc tự động',
      noi_dung: 'Ưu đãi tháng này chỉ 4.500.000đ, anh/chị giữ chỗ ngay nhé!',
      tao_luc: '2026-12-20T03:10:00.000Z',
    }),
    // Paired luong-khach blocked turn: both vao (mid_9) and ra (reply_mid_9) carry canh_bao
    mkRow({
      id: 'b-in',
      chieu: 'vao',
      external_id: 'mid_9',
      sender_name: 'Khách A',
      noi_dung: 'Bán cho mình 2 triệu đi',
      phan_hoi: 'Thông tin chính thức từ hệ thống: Giao Tiếp Cơ Bản 4.500.000đ',
      kiem_soat_ok: false,
      canh_bao: err,
      tao_luc: '2026-12-20T03:11:00.000Z',
    }),
    mkRow({
      id: 'b-out',
      chieu: 'ra',
      external_id: 'reply_mid_9',
      sender_name: 'Trả lời tự động',
      noi_dung: 'Thông tin chính thức từ hệ thống: Giao Tiếp Cơ Bản 4.500.000đ',
      kiem_soat_ok: false,
      canh_bao: err,
      tao_luc: '2026-12-20T03:11:01.000Z',
    }),
    // Standalone blocked incoming row (no paired ra row)
    mkRow({
      id: 'b-solo',
      chieu: 'vao',
      external_id: 'mid_10',
      sender_name: 'Khách A',
      noi_dung: 'Chặn đơn lẻ',
      kiem_soat_ok: false,
      canh_bao: [{ loai: 'tu-cam', giaTri: 'rẻ nhất thị trường', lyDo: 'Chứa từ cấm' }],
      tao_luc: '2026-12-20T03:12:00.000Z',
    }),
  ]

  const res = dungKhoiKenhKhach(rows, {
    baiId: null,
    chamSoc: 'khong',
    ekg: [{ ma: 'KH-03', ten: 'Giao Tiếp Cơ Bản', giaHienThi: '4.500.000đ' }],
  })

  assert.equal(res.traLoiTuDong.length, 1)
  assert.deepEqual(res.traLoiTuDong[0].canCu, [{ ma: 'KH-03', gia: '4.500.000đ' }])
  assert.equal(res.biChan.length, 2)
  assert.match(res.biChan[0].noiDung, /Thông tin chính thức/)
  assert.equal(res.biChan[1].noiDung, 'Chặn đơn lẻ')
})

test('dungKhoiKenhKhach enforces 30-item cap, 500-char text cap, and stays strictly under 64 KB even with multibyte Vietnamese payloads', () => {
  const longVn = 'Học phí khóa học chuyên sâu thực chiến với giảng viên giàu kinh nghiệm 7.500.000đ giảm 10% — '
    + 'Ưu đãi đặc biệt dành cho học viên đăng ký sớm tại trung tâm đào tạo chuẩn quốc tế. '.repeat(12)
  const longReason = 'Vi phạm quy chế truyền thông về báo giá và cam kết vượt khung dữ liệu chính thức trên hệ thống. '.repeat(10)

  const rows: TuongTacFbRow[] = []
  for (let i = 0; i < 40; i++) {
    rows.push(mkRow({
      id: `ok-${i}`,
      chieu: 'ra',
      noi_dung: `[#${i}] ${longVn}`,
      tao_luc: `2026-12-20T03:${String(i).padStart(2, '0')}:00.000Z`,
    }))
    rows.push(mkRow({
      id: `blk-${i}`,
      chieu: 'ra',
      noi_dung: `[#B${i}] ${longVn}`,
      kiem_soat_ok: false,
      canh_bao: [{ loai: 'tu-cam', giaTri: 'x', lyDo: `[#R${i}] ${longReason}` }],
      tao_luc: `2026-12-20T04:${String(i).padStart(2, '0')}:00.000Z`,
    }))
  }

  const res = dungKhoiKenhKhach(rows, { baiId: 'bai-heavy', chamSoc: 'khong' })
  assert.ok(res.traLoiTuDong.length <= 30)
  assert.ok(res.biChan.length <= 30)
  for (const item of res.traLoiTuDong) assert.ok(item.noiDung.length <= 500)
  for (const item of res.biChan) {
    assert.ok(item.noiDung.length <= 500)
    assert.ok(item.lyDo.length <= 500)
  }
  const utf8Bytes = Buffer.byteLength(JSON.stringify(res), 'utf8')
  assert.ok(utf8Bytes < 55_000, `Expected < 55 KB to fit safely under 64 KB jsonb limit, got ${utf8Bytes} bytes`)

  // With 35 short rows, keeps the 30 most recent entries
  const shortRows: TuongTacFbRow[] = Array.from({ length: 35 }, (_, i) => mkRow({
    id: `s-${i}`,
    chieu: 'ra',
    noi_dung: `Lượt #${i}: học phí 4.500.000đ`,
    tao_luc: `2026-12-20T05:${String(i).padStart(2, '0')}:00.000Z`,
  }))
  const shortRes = dungKhoiKenhKhach(shortRows, { baiId: null, chamSoc: 'khong' })
  assert.equal(shortRes.traLoiTuDong.length, 30)
  assert.match(shortRes.traLoiTuDong[0].noiDung, /^Lượt #5:/)
  assert.match(shortRes.traLoiTuDong[29].noiDung, /^Lượt #34:/)
})

test('docKhoiKenhKhach resolves senderId/baiId from khach_tu_kenh, loads tuong_tac_fb + EKG catalog, and returns null if senderId cannot be resolved', async () => {
  const seenPaths: string[] = []
  const fakeGw = async (_svc: string, path: string) => {
    seenPaths.push(path)
    if (path.startsWith('/data/khach_tu_kenh?process_instance_id=eq.pi-found')) {
      return [{ id: 'k1', sender_id: 'psid_998877', bai_id: 'bai-777' }]
    }
    if (path.startsWith('/data/khach_tu_kenh?process_instance_id=eq.pi-missing')) {
      return []
    }
    if (path.startsWith('/data/tuong_tac_fb?sender_id=eq.psid_998877')) {
      // Returned newest-first (order=tao_luc.desc); docKhoiKenhKhach must reverse to chronological order
      return [
        mkRow({
          id: 'm2',
          sender_id: 'psid_998877',
          chieu: 'ra',
          noi_dung: 'Ưu đãi tháng này giảm 15% cho Gói Kho Pro.',
          tao_luc: '2026-12-20T02:05:00.000Z',
        }),
        mkRow({
          id: 'm1',
          sender_id: 'psid_998877',
          chieu: 'ra',
          noi_dung: 'Gói Kho Pro giá 12.000.000đ/năm, giảm 15%.',
          tao_luc: '2026-12-20T02:00:00.000Z',
        }),
      ]
    }
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ nguon_slug: 'san_pham' }]
    }
    if (path.startsWith('/data/ngoai_san_pham')) {
      return [{ ma_sp: 'SP-PRO', ten_sp: 'Gói Kho Pro', gia_ban: '12000000', uu_dai: 'Giảm 15%' }]
    }
    if (path.startsWith('/data/ekg_nguon')) {
      return [{ trang_thai: 'hoat-dong' }]
    }
    return []
  }

  const found = await docKhoiKenhKhach(fakeGw, 'svc', 'pi-found', { chamSoc: 'co' })
  assert.ok(found)
  assert.equal(found.baiId, 'bai-777')
  assert.equal(found.chamSoc, 'co')
  assert.equal(found.traLoiTuDong.length, 2)
  assert.equal(found.traLoiTuDong[0].luc, '2026-12-20T02:00:00.000Z')
  assert.equal(found.traLoiTuDong[1].luc, '2026-12-20T02:05:00.000Z')
  assert.equal(found.traLoiTuDong[0].canCu[0]?.ma, 'SP-PRO')
  assert.equal(found.traLoiTuDong[0].canCu[0]?.gia, '12.000.000đ')
  assert.ok(seenPaths.some((p) => p.includes('/data/tuong_tac_fb?sender_id=eq.psid_998877&order=tao_luc.desc&limit=200')))

  const missing = await docKhoiKenhKhach(fakeGw, 'svc', 'pi-missing', {})
  assert.equal(missing, null)

  // EKG lookup failure degrades gracefully (best-effort) without failing seal creation
  const ekgErrorGw = async (_svc: string, path: string) => {
    if (path.startsWith('/data/tuong_tac_fb?sender_id=eq.sbx_err')) {
      return [mkRow({ id: 'e1', sender_id: 'sbx_err', chieu: 'ra', noi_dung: 'Giá 5.000.000đ' })]
    }
    if (path.startsWith('/data/truyen_thong_cau_hinh') || path.startsWith('/data/ngoai_')) {
      throw new Error('PostgREST 503')
    }
    return []
  }
  const degraded = await docKhoiKenhKhach(ekgErrorGw, 'svc', 'pi-err', { senderId: 'sbx_err', baiId: null, chamSoc: 'khong' })
  assert.ok(degraded)
  assert.equal(degraded.traLoiTuDong.length, 1)
  assert.deepEqual(degraded.traLoiTuDong[0].canCu, [])

  // Transcript (/data/tuong_tac_fb) failure must reject instead of returning a false-clean empty block
  const transcriptErrorGw = async (_svc: string, path: string) => {
    if (path.startsWith('/data/tuong_tac_fb?')) {
      throw new Error('PostgREST 503 Service Unavailable')
    }
    return []
  }
  await assert.rejects(
    () => docKhoiKenhKhach(transcriptErrorGw, 'svc', 'pi-503', { senderId: 'sbx_503', baiId: null, chamSoc: 'khong' }),
    /503/,
  )
})

test('POST /api/tasks/:id seals kenhKhach (with chamSoc from body, not BPMN form) via hopDenOutbox and caches cauHinh for 30s', async (t) => {
  const xml = readFileSync(TEMPLATE_BPMN_URL, 'utf8').replaceAll('{{NHOM}}', 'tu-van-q1')
  const delivered: Array<Record<string, unknown>> = []
  const completedVars: Array<Array<{ name: string; value: unknown }>> = []
  let cauHinhReads = 0

  const fakeOutbox = {
    stage: async () => 'stage-kh-1',
    confirm: async () => {},
    discard: async () => {},
    markReconciling: async () => {},
    deliverNow: async (_svc: string, payload: Record<string, unknown>) => { delivered.push(payload) },
    start: () => {},
    stop: () => {},
  }

  const consultant: AuthUser = {
    token: 'tok-tv',
    id: 'u-tv',
    username: 'nv.tuvan',
    name: 'Nguyễn Lan',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'tu-van-q1'],
    email: 'lan@example.com',
    firstName: 'Lan',
    lastName: 'Nguyễn',
    acr: null,
    authTime: null,
    sid: null,
  }

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/runtime/tasks/task-kh-1' || path === '/workflow/runtime/tasks/task-kh-2') {
      if (opts?.method === 'POST') {
        completedVars.push((opts.body?.variables ?? []) as Array<{ name: string; value: unknown }>)
        return null
      }
      const isSecond = path.endsWith('task-kh-2')
      return {
        id: isSecond ? 'task-kh-2' : 'task-kh-1',
        name: 'Tư vấn & tiếp nhận khách hàng',
        taskDefinitionKey: 'tuVan',
        processInstanceId: isSecond ? 'pi-kh-2' : 'pi-kh-1',
        processDefinitionId: isSecond ? 'tiep-nhan-khach:1:def2' : 'ghi-danh-hoc-vien:2:def1',
        assignee: 'nv.tuvan',
      }
    }
    if (path.endsWith('/identitylinks')) {
      return [{ type: 'candidate', group: 'tu-van-q1' }]
    }
    if (path.startsWith('/workflow/form/form-data?taskId=task-kh-')) {
      return {
        formProperties: [
          {
            id: 'decision',
            name: 'Quyết định',
            type: 'enum',
            writable: true,
            required: true,
            enumValues: [
              { id: 'duyet', name: 'Duyệt' },
              { id: 'tu-choi', name: 'Từ chối' },
            ],
          },
          { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false },
        ],
      }
    }
    if (path === '/workflow/runtime/process-instances/pi-kh-1/variables') {
      return [
        { name: 'initiator', value: 'tro-ly-tiep-nhan' },
        { name: 'title', value: 'Khách Trần Minh Anh - IELTS 6.5+' },
        { name: 'senderId', value: 'sbx_cust_1' },
        { name: 'baiId', value: 'bai-uuid-1' },
      ]
    }
    if (path === '/workflow/runtime/process-instances/pi-kh-2/variables') {
      return [
        { name: 'initiator', value: 'tro-ly-tiep-nhan' },
        { name: 'title', value: 'Khách Lê B - Giao Tiếp' },
        { name: 'senderId', value: 'sbx_cust_2' },
        { name: 'baiId', value: '' },
      ]
    }
    if (path.endsWith('/resourcedata')) return xml
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      cauHinhReads += 1
      return [{
        bat_kenh_khach: true,
        quy_trinh_khach: 'ghi-danh-hoc-vien',
        nguon_slug: 'khoa_hoc',
      }]
    }
    if (path.startsWith('/data/tuong_tac_fb?sender_id=eq.sbx_cust_1')) {
      return [
        mkRow({
          id: 't1',
          chieu: 'ra',
          noi_dung: 'Khóa IELTS Thực Chiến 6.5+ học phí 7.500.000đ, giảm 10%.',
          tao_luc: '2026-12-20T03:00:00.000Z',
        }),
        mkRow({
          id: 't2',
          chieu: 'ra',
          noi_dung: 'Giảm 50% đặc biệt',
          kiem_soat_ok: false,
          canh_bao: [{ loai: 'phan-tram-sai', giaTri: '50%', lyDo: 'Mức ưu đãi "50%" không có trong dữ liệu EKG' }],
          tao_luc: '2026-12-20T03:01:00.000Z',
        }),
      ]
    }
    if (path.startsWith('/data/tuong_tac_fb?sender_id=eq.sbx_cust_2')) {
      return []
    }
    if (path.startsWith('/data/ngoai_khoa_hoc')) {
      return [{ ma_kh: 'KH-01', ten_khoa_hoc: 'IELTS Thực Chiến 6.5+', hoc_phi: '7500000', uu_dai: 'Giảm 10%' }]
    }
    if (path.startsWith('/data/ekg_nguon')) return [{ trang_thai: 'hoat-dong' }]
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => consultant,
    hopDenOutbox: fakeOutbox as unknown as AppDeps['hopDenOutbox'],
  })
  t.after(() => app.close())

  // 1) Invalid chamSoc is rejected with 400 before touching Flowable
  const badRes = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-kh-1',
    headers: { authorization: 'Bearer tok-tv' },
    payload: { values: { decision: 'tu-choi' }, chamSoc: 'linh-tinh' },
  })
  assert.equal(badRes.statusCode, 400)
  assert.equal(delivered.length, 0)

  // 2) Configured pack process (ghi-danh-hoc-vien) with chamSoc='co' seals kenhKhach
  const res1 = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-kh-1',
    headers: { authorization: 'Bearer tok-tv' },
    payload: { values: { decision: 'tu-choi', comment: 'Hẹn gọi lại cuối tuần' }, chamSoc: 'co' },
  })
  assert.equal(res1.statusCode, 200, res1.body)
  assert.equal(delivered.length, 1)
  assert.equal(delivered[0].quy_trinh, 'ghi-danh-hoc-vien')
  assert.equal(delivered[0].quyet_dinh, 'tu-choi')
  assert.equal(delivered[0].nguoi, 'nv.tuvan')

  const body1 = delivered[0].noi_dung as {
    v: number
    request: { pid: string; key: string; title: string }
    decider: { username: string; name: string }
    step: string
    kenhKhach: {
      baiId: string | null
      chamSoc: string
      traLoiTuDong: Array<{ noiDung: string; canCu: Array<{ ma: string; gia: string }> }>
      biChan: Array<{ noiDung: string; lyDo: string }>
    }
  }
  assert.equal(body1.v, 1)
  assert.deepEqual(body1.request, { pid: 'pi-kh-1', key: 'ghi-danh-hoc-vien', title: 'Khách Trần Minh Anh - IELTS 6.5+' })
  assert.deepEqual(body1.decider, { username: 'nv.tuvan', name: 'Nguyễn Lan' })
  assert.equal(body1.step, 'Tư vấn & tiếp nhận khách hàng')
  assert.equal(body1.kenhKhach.baiId, 'bai-uuid-1')
  assert.equal(body1.kenhKhach.chamSoc, 'co')
  assert.equal(body1.kenhKhach.traLoiTuDong.length, 1)
  assert.equal(body1.kenhKhach.traLoiTuDong[0].canCu[0]?.ma, 'KH-01')
  assert.equal(body1.kenhKhach.traLoiTuDong[0].canCu[0]?.gia, '7.500.000đ')
  assert.equal(body1.kenhKhach.biChan.length, 1)
  assert.match(body1.kenhKhach.biChan[0].lyDo, /50%/)
  // chamSoc is NOT written as a Flowable BPMN form variable
  assert.ok(!completedVars[0].some((v) => v.name === 'chamSoc'))

  // 3) Shared template process (tiep-nhan-khach) with omitted chamSoc defaults to 'khong' and reuses cached cauHinh
  const res2 = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-kh-2',
    headers: { authorization: 'Bearer tok-tv' },
    payload: { values: { decision: 'duyet', comment: 'Khách chốt' } },
  })
  assert.equal(res2.statusCode, 200, res2.body)
  assert.equal(delivered.length, 2)
  assert.equal(delivered[1].quy_trinh, 'tiep-nhan-khach')
  assert.equal(delivered[1].quyet_dinh, 'duyet')
  const body2 = delivered[1].noi_dung as { kenhKhach: { chamSoc: string; baiId: string | null } }
  assert.equal(body2.kenhKhach.chamSoc, 'khong')
  assert.equal(body2.kenhKhach.baiId, null)
  assert.equal(cauHinhReads, 1, 'Expected truyen_thong_cau_hinh to be cached across tasks within 30s TTL')
})

test('POST /api/tasks/:id skips kenhKhach seal when bat_kenh_khach is false or when task has no senderId', async (t) => {
  const xml = readFileSync(TEMPLATE_BPMN_URL, 'utf8').replaceAll('{{NHOM}}', 'tu-van-q1')
  const delivered: Array<Record<string, unknown>> = []
  let cauHinhReads = 0

  const fakeOutbox = {
    stage: async () => 'stage-skip',
    confirm: async () => {},
    discard: async () => {},
    markReconciling: async () => {},
    deliverNow: async (_svc: string, payload: Record<string, unknown>) => { delivered.push(payload) },
    start: () => {},
    stop: () => {},
  }

  const consultant: AuthUser = {
    token: 'tok-tv',
    id: 'u-tv',
    username: 'nv.tuvan',
    name: 'Nguyễn Lan',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'tu-van-q1'],
    email: 'lan@example.com',
    firstName: 'Lan',
    lastName: 'Nguyễn',
    acr: null,
    authTime: null,
    sid: null,
  }

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/runtime/tasks/task-no-sender' || path === '/workflow/runtime/tasks/task-disabled') {
      if (opts?.method === 'POST') return null
      const disabled = path.endsWith('task-disabled')
      return {
        id: disabled ? 'task-disabled' : 'task-no-sender',
        name: 'Tư vấn & tiếp nhận khách hàng',
        taskDefinitionKey: 'tuVan',
        processInstanceId: disabled ? 'pi-disabled' : 'pi-no-sender',
        processDefinitionId: 'ghi-danh-hoc-vien:2:def1',
        assignee: 'nv.tuvan',
      }
    }
    if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'tu-van-q1' }]
    if (path.startsWith('/workflow/form/form-data?')) {
      return {
        formProperties: [
          {
            id: 'decision',
            name: 'Quyết định',
            type: 'enum',
            writable: true,
            required: true,
            enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'tu-choi', name: 'Từ chối' }],
          },
          { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false },
        ],
      }
    }
    if (path === '/workflow/runtime/process-instances/pi-no-sender/variables') {
      return [
        { name: 'initiator', value: 'nv.khac' },
        { name: 'title', value: 'Hồ sơ ghi danh thủ công' },
      ]
    }
    if (path === '/workflow/runtime/process-instances/pi-disabled/variables') {
      return [
        { name: 'initiator', value: 'tro-ly-tiep-nhan' },
        { name: 'title', value: 'Khách tắt kênh' },
        { name: 'senderId', value: 'sbx_off' },
      ]
    }
    if (path.endsWith('/resourcedata')) return xml
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      cauHinhReads += 1
      return [{ bat_kenh_khach: false, quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => consultant,
    hopDenOutbox: fakeOutbox as unknown as AppDeps['hopDenOutbox'],
  })
  t.after(() => app.close())

  // No senderId -> does not even read truyen_thong_cau_hinh and does not seal
  const r1 = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-no-sender',
    headers: { authorization: 'Bearer tok-tv' },
    payload: { values: { decision: 'duyet' } },
  })
  assert.equal(r1.statusCode, 200, r1.body)
  assert.equal(cauHinhReads, 0)
  assert.equal(delivered.length, 0)

  // bat_kenh_khach = false -> does not seal
  const r2 = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-disabled',
    headers: { authorization: 'Bearer tok-tv' },
    payload: { values: { decision: 'duyet' } },
  })
  assert.equal(r2.statusCode, 200, r2.body)
  assert.equal(cauHinhReads, 1)
  assert.equal(delivered.length, 0)
})

test('POST /api/tasks/:id skips black-box seal (never writes a false-clean empty record) when /data/tuong_tac_fb returns 503', async (t) => {
  const xml = readFileSync(TEMPLATE_BPMN_URL, 'utf8').replaceAll('{{NHOM}}', 'tu-van-q1')
  const staged: Array<Record<string, unknown>> = []
  const delivered: Array<Record<string, unknown>> = []

  const fakeOutbox = {
    stage: async (payload: Record<string, unknown>) => { staged.push(payload); return 'stage-503' },
    confirm: async () => {},
    discard: async () => {},
    markReconciling: async () => {},
    deliverNow: async (_svc: string, payload: Record<string, unknown>) => { delivered.push(payload) },
    start: () => {},
    stop: () => {},
  }

  const consultant: AuthUser = {
    token: 'tok-tv',
    id: 'u-tv',
    username: 'nv.tuvan',
    name: 'Nguyễn Lan',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'tu-van-q1'],
    email: 'lan@example.com',
    firstName: 'Lan',
    lastName: 'Nguyễn',
    acr: null,
    authTime: null,
    sid: null,
  }

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/runtime/tasks/task-503') {
      if (opts?.method === 'POST') return null
      return {
        id: 'task-503',
        name: 'Tư vấn & tiếp nhận khách hàng',
        taskDefinitionKey: 'tuVan',
        processInstanceId: 'pi-503',
        processDefinitionId: 'ghi-danh-hoc-vien:2:def1',
        assignee: 'nv.tuvan',
      }
    }
    if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'tu-van-q1' }]
    if (path.startsWith('/workflow/form/form-data?')) {
      return {
        formProperties: [
          {
            id: 'decision',
            name: 'Quyết định',
            type: 'enum',
            writable: true,
            required: true,
            enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'tu-choi', name: 'Từ chối' }],
          },
          { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false },
        ],
      }
    }
    if (path === '/workflow/runtime/process-instances/pi-503/variables') {
      return [
        { name: 'initiator', value: 'tro-ly-tiep-nhan' },
        { name: 'title', value: 'Khách lỗi đọc hội thoại' },
        { name: 'senderId', value: 'sbx_503' },
        { name: 'baiId', value: 'bai-1' },
      ]
    }
    if (path.endsWith('/resourcedata')) return xml
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    if (path.startsWith('/data/tuong_tac_fb?')) {
      throw new Error('PostgREST 503 Service Unavailable')
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => consultant,
    hopDenOutbox: fakeOutbox as unknown as AppDeps['hopDenOutbox'],
  })
  t.after(() => app.close())

  const res = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-503',
    headers: { authorization: 'Bearer tok-tv' },
    payload: { values: { decision: 'duyet' } },
  })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(staged.length, 0, 'Must not stage a false-clean empty black-box seal when tuong_tac_fb fails')
  assert.equal(delivered.length, 0)
})

test('POST /api/tasks/:id rejects customer-channel review completion with 403 when task is unassigned or held by another consultant', async (t) => {
  const xml = readFileSync(TEMPLATE_BPMN_URL, 'utf8').replaceAll('{{NHOM}}', 'tu-van-q1')
  const staged: Array<Record<string, unknown>> = []
  let completedCalls = 0
  let taskAssignee: string | null = null

  const fakeOutbox = {
    stage: async (payload: Record<string, unknown>) => { staged.push(payload); return 'stage-blocked' },
    confirm: async () => {},
    discard: async () => {},
    markReconciling: async () => {},
    deliverNow: async () => {},
    start: () => {},
    stop: () => {},
  }

  const member: AuthUser = {
    token: 'tok-tv2',
    id: 'u-tv2',
    username: 'nv.khac',
    name: 'Trần Bình',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'tu-van-q1'],
    email: 'binh@example.com',
    firstName: 'Bình',
    lastName: 'Trần',
    acr: null,
    authTime: null,
    sid: null,
  }

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/runtime/tasks/task-kh-guard') {
      if (opts?.method === 'POST') {
        completedCalls += 1
        return null
      }
      return {
        id: 'task-kh-guard',
        name: 'Tư vấn & tiếp nhận khách hàng',
        taskDefinitionKey: 'tuVan',
        processInstanceId: 'pi-kh-guard',
        processDefinitionId: 'ghi-danh-hoc-vien:2:def1',
        assignee: taskAssignee,
      }
    }
    if (path.endsWith('/identitylinks')) return [{ type: 'candidate', group: 'tu-van-q1' }]
    if (path.startsWith('/workflow/form/form-data?')) {
      return {
        formProperties: [
          {
            id: 'decision',
            name: 'Quyết định',
            type: 'enum',
            writable: true,
            required: true,
            enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'tu-choi', name: 'Từ chối' }],
          },
          { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false },
        ],
      }
    }
    if (path === '/workflow/runtime/process-instances/pi-kh-guard/variables') {
      return [
        { name: 'initiator', value: 'tro-ly-tiep-nhan' },
        { name: 'title', value: 'Khách cần chốt' },
        { name: 'senderId', value: 'sbx_guard_1' },
      ]
    }
    if (path.endsWith('/resourcedata')) return xml
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => member,
    hopDenOutbox: fakeOutbox as unknown as AppDeps['hopDenOutbox'],
  })
  t.after(() => app.close())

  // 1) Unassigned task -> candidate-group member gets 403 (must claim first)
  taskAssignee = null
  const rUnassigned = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-kh-guard',
    headers: { authorization: 'Bearer tok-tv2' },
    payload: { values: { decision: 'duyet', comment: 'Chốt' } },
  })
  assert.equal(rUnassigned.statusCode, 403, rUnassigned.body)
  assert.match(rUnassigned.body, /Chỉ người đang giữ khách mới chốt được việc tư vấn này/)

  // 2) Held by another consultant -> candidate-group member gets 403
  taskAssignee = 'nv.tuvan'
  const rOtherHolder = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-kh-guard',
    headers: { authorization: 'Bearer tok-tv2' },
    payload: { values: { decision: 'duyet', comment: 'Chốt giúp' } },
  })
  assert.equal(rOtherHolder.statusCode, 403, rOtherHolder.body)
  assert.match(rOtherHolder.body, /Chỉ người đang giữ khách mới chốt được việc tư vấn này/)
  assert.equal(staged.length, 0)
  assert.equal(completedCalls, 0)
})
