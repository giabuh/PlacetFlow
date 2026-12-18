// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { DEFAULT_CAU_HINH, type GwFn } from '../nguon-tri-thuc.ts'
import { TRO_LY, xoaToanBoCacheGiu } from '../ho-so-khach.ts'
import {
  chayWorkerKenhKhach,
  docNhomTuVan,
  nhanTuAppFb,
  sauBot,
  trichNhomTuVanTuXml,
  truocBot,
  xoaCacheNhomTuVan,
  type KenhKhachDeps,
} from '../routes-kenh-khach.ts'
import type { HoiThoaiRow, KhachTuKenhRow } from '../types.ts'

const NOOP_LOG = {
  info() {},
  warn() {},
  error() {},
}

function user(username: string, roles: string[] = ['nhan-vien'], name = username): AuthUser {
  return {
    id: `u-${username}`,
    token: `tok-${username}`,
    username,
    name,
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles,
    email: `${username}@example.com`,
    firstName: name,
    lastName: '',
    acr: null,
    authTime: null,
    sid: null,
  }
}

function makeDeps(overrides: Partial<KenhKhachDeps> = {}): KenhKhachDeps {
  return {
    gw: async () => [],
    bffToken: async () => 'svc',
    startRequest: async () => ({ process_instance_id: 'pi-default' }),
    env: { TRUYEN_THONG_WORKER: 'off' },
    fetchFn: async () => {
      throw new Error('fetchFn must not be called in this test')
    },
    log: NOOP_LOG,
    ...overrides,
  }
}

// ---------------- Pure XML/DMN consultant-group extraction ----------------

test('trichNhomTuVanTuXml extracts fixed BPMN candidateGroups and DMN nhomTuVan values', () => {
  const bpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  const dmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.chia-khach.dmn', 'utf8')
  const groups = trichNhomTuVanTuXml(bpmn, [dmn])
  assert.deepEqual(groups.sort(), ['tu-van-quan-1', 'tu-van-tuyen-sinh'])
})

// ---------------- Hook tests (no Fastify) ----------------

test('truocBot: có người giữ → im-lang; tạm dừng app → im-lang (hết hạn → bot); không hồ sơ → bot', async () => {
  xoaToanBoCacheGiu()
  const now = Date.parse('2026-12-18T10:00:00Z')
  const loggedIn: Array<Record<string, unknown>> = []

  // 1) Active holder in Flowable -> im-lang
  const gwHeld: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/hoi_thoai') && opts?.method === 'GET') return []
    if (path.startsWith('/data/khach_tu_kenh')) {
      return [{ id: 'k1', sender_id: 's-held', process_instance_id: 'p1' }]
    }
    if (path === '/workflow/runtime/process-instances/p1') return { id: 'p1' }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't1', assignee: 'nv.lan' }] }
    if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    if (path === '/data/tuong_tac_fb' && opts?.method === 'POST') {
      loggedIn.push(opts.body as Record<string, unknown>)
      return []
    }
    return []
  }
  const rHeld = await truocBot(makeDeps({ gw: gwHeld, now: () => now }), {
    senderId: 's-held',
    tinNhan: 'Học phí sao ạ?',
    cheDo: 'sandbox',
  })
  assert.equal(rHeld.xuLy, 'im-lang')
  assert.equal(rHeld.cheDo, 'im-lang')
  assert.equal(loggedIn.length, 1)
  assert.equal(loggedIn[0].da_xu_ly, false)

  // 2) Active 30-min Facebook app pause -> im-lang (tam-dung-app)
  xoaToanBoCacheGiu()
  let pauseRow: Partial<HoiThoaiRow> = {
    sender_id: 's-app',
    nhan_tu_app_fb: true,
    nv_tra_loi_cuoi: '2026-12-18T09:45:00Z', // 15 min ago -> paused until 10:15
  }
  const gwApp: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/hoi_thoai')) {
      if (opts?.method === 'PATCH') {
        pauseRow = { ...pauseRow, ...(opts.body as Partial<HoiThoaiRow>) }
        return [pauseRow]
      }
      return [pauseRow]
    }
    return []
  }
  const rPaused = await truocBot(makeDeps({ gw: gwApp, now: () => now }), {
    senderId: 's-app',
    tinNhan: 'Cảm ơn shop',
    cheDo: 'facebook',
  })
  assert.equal(rPaused.xuLy, 'im-lang')
  assert.equal(rPaused.cheDo, 'tam-dung-app')

  // 2b) Same customer 35 minutes after app reply -> clears nhan_tu_app_fb and returns bot
  xoaToanBoCacheGiu()
  const after35m = Date.parse('2026-12-18T10:20:00Z')
  const rResumed = await truocBot(makeDeps({ gw: gwApp, now: () => after35m }), {
    senderId: 's-app',
    tinNhan: 'Còn ưu đãi không ạ?',
    cheDo: 'facebook',
  })
  assert.equal(rResumed.xuLy, 'bot')
  assert.equal(rResumed.cheDo, 'binh-thuong')
  assert.equal(pauseRow.nhan_tu_app_fb, false)

  // 3) No open case, not paused -> bot (binh-thuong)
  xoaToanBoCacheGiu()
  const rFresh = await truocBot(makeDeps({ now: () => now }), {
    senderId: 's-fresh',
    tinNhan: 'Học phí IELTS bao nhiêu?',
    cheDo: 'sandbox',
  })
  assert.equal(rFresh.xuLy, 'bot')
  assert.equal(rFresh.cheDo, 'binh-thuong')

  // 4) Open case with NO assignee yet -> bot (trong-gioi-han)
  xoaToanBoCacheGiu()
  const gwUnassigned: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/khach_tu_kenh')) {
      return [{ id: 'k2', sender_id: 's-wait', process_instance_id: 'p2' }]
    }
    if (path === '/workflow/runtime/process-instances/p2') return { id: 'p2' }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't2', assignee: null }] }
    if (path === '/workflow/runtime/tasks/t2/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    return []
  }
  const rWait = await truocBot(makeDeps({ gw: gwUnassigned, now: () => now }), {
    senderId: 's-wait',
    tinNhan: 'Lớp tối mấy giờ học?',
    cheDo: 'sandbox',
  })
  assert.equal(rWait.xuLy, 'bot')
  assert.equal(rWait.cheDo, 'trong-gioi-han')
})

test('nhanTuAppFb: ghi tạm dừng 30 phút không lập hồ sơ, quá 30 phút bot trả lời lại', async () => {
  xoaToanBoCacheGiu()
  const t0 = Date.parse('2026-12-18T12:00:00Z')
  const box: { htRow: Partial<HoiThoaiRow> | null } = { htRow: null }
  let startCount = 0

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/hoi_thoai')) {
      if (opts?.method === 'POST') {
        box.htRow = { sender_id: '26184736251234', nhan_tu_app_fb: false, nv_tra_loi_cuoi: null, ...(opts.body as Partial<HoiThoaiRow>) }
        return [box.htRow]
      }
      if (opts?.method === 'PATCH') {
        box.htRow = { ...(box.htRow ?? {}), ...(opts.body as Partial<HoiThoaiRow>) }
        return [box.htRow]
      }
      return box.htRow ? [box.htRow] : []
    }
    return []
  }

  const deps = makeDeps({
    gw,
    startRequest: async () => {
      startCount++
      return { process_instance_id: 'pi-never' }
    },
    now: () => t0,
  })

  await nhanTuAppFb(deps, '26184736251234')
  assert.equal(startCount, 0)
  assert.equal(box.htRow?.nhan_tu_app_fb, true)
  assert.equal(box.htRow?.nv_tra_loi_cuoi, new Date(t0).toISOString())

  const at10m = await truocBot({ ...deps, now: () => t0 + 10 * 60_000 }, {
    senderId: '26184736251234',
    tinNhan: 'Dạ cảm ơn bạn',
    cheDo: 'facebook',
  })
  assert.equal(at10m.xuLy, 'im-lang')
  assert.equal(at10m.cheDo, 'tam-dung-app')

  const at31m = await truocBot({ ...deps, now: () => t0 + 31 * 60_000 }, {
    senderId: '26184736251234',
    tinNhan: 'Còn lịch học thứ 7 không?',
    cheDo: 'facebook',
  })
  assert.equal(at31m.xuLy, 'bot')
  assert.equal(at31m.cheDo, 'binh-thuong')
})

test('sauBot: biChan=true không có hồ sơ → startRequest 1 lần với lyDoCanNguoi chứa lý do chặn; gọi lần 2 không tạo thêm', async () => {
  xoaToanBoCacheGiu()
  const khachRows: KhachTuKenhRow[] = []
  const started: Array<{ username: string; defId: string; values: Record<string, unknown> }> = []

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, quy_trinh_khach: 'ghi-danh-hoc-vien', che_do: 'sandbox' }]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'POST') {
        const row = {
          id: `k-${khachRows.length + 1}`,
          tao_luc: new Date().toISOString(),
          ...(opts.body as Record<string, unknown>),
        } as unknown as KhachTuKenhRow
        khachRows.unshift(row)
        return [row]
      }
      if (opts?.method === 'PATCH') {
        const target = khachRows[0]
        if (target) Object.assign(target, opts.body)
        return target ? [target] : []
      }
      if (path.includes('process_instance_id=not.is.null')) {
        return khachRows.filter((r) => Boolean(r.process_instance_id))
      }
      return khachRows
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/runtime/process-instances/pi-chan-1') return { id: 'pi-chan-1' }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't-chan-1', assignee: null }] }
    if (path === '/workflow/runtime/tasks/t-chan-1/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    return []
  }

  const deps = makeDeps({
    gw,
    startRequest: async (_svc, username, defId, values) => {
      started.push({ username, defId, values: values as Record<string, unknown> })
      return { process_instance_id: `pi-chan-${started.length}` }
    },
  })

  const first = await sauBot(deps, {
    senderId: 'sandbox_chan_1',
    hoTen: 'Lê Minh',
    tinNhan: 'Giảm 40% được không shop?',
    sdt: '',
    sanPham: 'IELTS 6.5',
    chiNhanh: 'Quận 1 TP.HCM',
    baiId: null,
    biChan: true,
    lyDoChan: 'Hứa giảm 40% ngoài bảng giá EKG',
    nguonKenh: 'sandbox-chat',
  })

  assert.deepEqual(first, { hoSoMoi: true })
  assert.equal(started.length, 1)
  assert.equal(started[0].username, TRO_LY)
  assert.match(String(started[0].values.lyDoCanNguoi), /Hứa giảm 40% ngoài bảng giá EKG/)

  const second = await sauBot(deps, {
    senderId: 'sandbox_chan_1',
    hoTen: 'Lê Minh',
    tinNhan: 'Cho em giảm thêm nữa đi',
    sdt: '0901234567',
    sanPham: 'IELTS 6.5',
    chiNhanh: 'Quận 1 TP.HCM',
    baiId: null,
    biChan: true,
    lyDoChan: 'Hứa giảm 50%',
    nguonKenh: 'sandbox-chat',
  })

  assert.deepEqual(second, { hoSoMoi: false })
  assert.equal(started.length, 1, 'open case must prevent second startRequest')
})

// ---------------- Fastify route tests (app.inject) ----------------

test('POST /viec/:id/gui: không phải assignee → 403; assignee gửi cho Sandbox → 200 không gọi Graph API', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  let graphCalled = false
  const insertedMsgs: Array<Record<string, unknown>> = []
  const hoiThoaiPatches: Array<Record<string, unknown>> = []
  let stoppedNurture = false

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: true,
        che_do: 'facebook',
        page_id: '123456',
        quy_trinh_khach: 'ghi-danh-hoc-vien',
      }]
    }
    if (path === '/workflow/runtime/tasks/task-gui-1') {
      return {
        id: 'task-gui-1',
        name: 'Tư vấn tuyển sinh Quận 1',
        processInstanceId: 'pi-gui-1',
        processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
        assignee: 'nv.lan',
      }
    }
    if (path === '/workflow/runtime/process-instances/pi-gui-1/variables') {
      return [
        { name: 'senderId', value: 'sandbox_guest_9' },
        { name: 'baiId', value: '' },
      ]
    }
    if (path === '/data/tuong_tac_fb' && opts?.method === 'POST') {
      insertedMsgs.push(opts.body as Record<string, unknown>)
      return []
    }
    if (path.startsWith('/data/hoi_thoai')) {
      if (opts?.method === 'PATCH') {
        hoiThoaiPatches.push(opts.body as Record<string, unknown>)
        return [opts.body]
      }
      return [{ sender_id: 'sandbox_guest_9', ho_ten: 'Khách thử' }]
    }
    if (path.startsWith('/data/cham_soc_buoc') && opts?.method === 'PATCH') {
      stoppedNurture = true
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  let current = user('nv.hung', ['nhan-vien', 'tu-van-quan-1', 'ban-giam-doc'], 'Hùng')
  const app = await buildApp({
    logger: false,
    env: {
      ...process.env,
      TRUYEN_THONG_WORKER: 'off',
      FB_PAGE_ACCESS_TOKEN: 'live-secret-token',
      FB_PAGE_ID: '123456',
    },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => current,
    fetch: (async () => {
      graphCalled = true
      return new Response(JSON.stringify({ message_id: 'mid_fb' }), { status: 200 })
    }) as unknown as typeof fetch,
  })
  t.after(() => app.close())

  // 1) Non-assignee (even manager!) -> 403
  const forbidden = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/task-gui-1/gui',
    headers: { authorization: 'Bearer x' },
    payload: { noiDung: 'Chào anh' },
  })
  assert.equal(forbidden.statusCode, 403, forbidden.body)
  assert.equal(insertedMsgs.length, 0)
  assert.equal(graphCalled, false)

  // 2) Current assignee sending to Sandbox sender -> 200, NEVER calls Graph fetchFn
  current = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'], 'Nguyễn Lan')
  const ok = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/task-gui-1/gui',
    headers: { authorization: 'Bearer x' },
    payload: { noiDung: 'Dạ em Lan hỗ trợ anh lịch khai giảng ạ!' },
  })
  assert.equal(ok.statusCode, 200, ok.body)
  const body = ok.json() as { ok: boolean; daGuiFb: boolean }
  assert.equal(body.ok, true)
  assert.equal(body.daGuiFb, false)
  assert.equal(graphCalled, false, 'Sandbox senderId must NEVER call Graph API')
  assert.equal(insertedMsgs.length, 1)
  assert.equal(insertedMsgs[0].sender_name, 'Nguyễn Lan (Tư vấn viên)')
  assert.equal(insertedMsgs[0].chieu, 'ra')
  assert.ok(hoiThoaiPatches.some((p) => typeof p.nv_tra_loi_cuoi === 'string'))
  assert.equal(stoppedNurture, true)
})

test('POST /hoi-thoai/:sid/giao: không phải quản lý → 403; quản lý → 200 giao lại qua Flowable', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const claimBodies: Array<Record<string, unknown>> = []

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-tuyen-sinh' }]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.26184736251234')) {
      return [{ id: 'k-giao', sender_id: '26184736251234', process_instance_id: 'pi-giao-1' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-giao-1') return { id: 'pi-giao-1' }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't-giao-1', assignee: 'nv.lan' }] }
    if (path === '/workflow/runtime/tasks/t-giao-1/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    if (path === '/workflow/runtime/tasks/t-giao-1' && opts?.method === 'POST') {
      claimBodies.push(opts.body as Record<string, unknown>)
      return null
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  let current = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'])
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => current,
  })
  t.after(() => app.close())

  // 1) Non-manager consultant -> 403
  const forbidden = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/hoi-thoai/26184736251234/giao',
    headers: { authorization: 'Bearer x' },
    payload: { toUser: 'nv.hung' },
  })
  assert.equal(forbidden.statusCode, 403, forbidden.body)
  assert.equal(claimBodies.length, 0)

  // 2) Manager -> 200, unclaims and claims for nv.hung
  current = user('tp.tuyensinh', ['nhan-vien', 'tp-tuyen-sinh'], 'Trưởng phòng TS')
  const ok = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/hoi-thoai/26184736251234/giao',
    headers: { authorization: 'Bearer x' },
    payload: { toUser: 'nv.hung' },
  })
  assert.equal(ok.statusCode, 200, ok.body)
  assert.equal(ok.json().nguoiGiu, 'nv.hung')
  assert.deepEqual(claimBodies, [
    { action: 'claim', assignee: null },
    { action: 'claim', assignee: 'nv.hung' },
  ])
})

test('Quyền xem 4.8 trên /hoi-thoai: ngoài nhóm → 403; tư vấn viên thấy nhóm mình + chưa có hồ sơ; quản lý thấy hết', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const bpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  const dmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.chia-khach.dmn', 'utf8')

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-tuyen-sinh' }]
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A2%3Adef2/resourcedata') {
      return bpmn
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?key=ghiDanhHocVien_chiaKhach')) {
      return { data: [{ deploymentId: 'dmn-1', resourceName: 'ghi-danh-hoc-vien.chia-khach.dmn' }] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/dmn-1/resourcedata/')) {
      return dmn
    }
    if (path === '/workflow/query/tasks') {
      return {
        data: [
          {
            id: 't-q1',
            processInstanceId: 'pi-q1',
            processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
            assignee: null,
            createTime: '2026-12-18T09:00:00Z',
            variables: [
              { name: 'senderId', value: 's-q1' },
              { name: 'hoTenKhach', value: 'Khách Quận 1' },
              { name: 'sanPham', value: 'IELTS' },
              { name: 'chiNhanh', value: 'Quận 1 TP.HCM' },
              { name: 'lyDoCanNguoi', value: 'Khách xin gặp người tư vấn' },
            ],
          },
          {
            id: 't-ts',
            processInstanceId: 'pi-ts',
            processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
            assignee: 'nv.ts',
            createTime: '2026-12-18T09:05:00Z',
            variables: [
              { name: 'senderId', value: 's-ts' },
              { name: 'hoTenKhach', value: 'Khách Tuyển Sinh' },
              { name: 'sanPham', value: 'TOEIC' },
              { name: 'chiNhanh', value: 'Bình Thạnh' },
              { name: 'lyDoCanNguoi', value: 'Khách để lại số điện thoại' },
            ],
          },
        ],
      }
    }
    if (path === '/workflow/runtime/tasks/t-q1/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    if (path === '/workflow/runtime/tasks/t-ts/identitylinks') return [{ type: 'candidate', group: 'tu-van-tuyen-sinh' }]
    if (path.startsWith('/data/hoi_thoai')) {
      return [
        { sender_id: 's-q1', ho_ten: 'Khách Quận 1', san_pham: 'IELTS', chi_nhanh: 'Quận 1 TP.HCM', cap_nhat_luc: '2026-12-18T09:01:00Z' },
        { sender_id: 's-ts', ho_ten: 'Khách Tuyển Sinh', san_pham: 'TOEIC', chi_nhanh: 'Bình Thạnh', cap_nhat_luc: '2026-12-18T09:06:00Z' },
        { sender_id: 's-auto', ho_ten: 'Khách Hỏi Giá', san_pham: 'IELTS', chi_nhanh: '', cap_nhat_luc: '2026-12-18T09:10:00Z' },
      ]
    }
    if (path.startsWith('/data/tuong_tac_fb')) {
      return [
        { sender_id: 's-auto', sender_name: 'Khách Hỏi Giá', noi_dung: 'Giá bao nhiêu?', chieu: 'vao', tao_luc: '2026-12-18T09:10:00Z' },
      ]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.s-ts')) {
      return [{ id: 'k-ts', sender_id: 's-ts', process_instance_id: 'pi-ts' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-ts') return { id: 'pi-ts' }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  let current = user('ke.toan', ['nhan-vien', 'ke-toan'])
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => current,
  })
  t.after(() => app.close())

  // 1) Outsider -> 403
  const outsider = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai', headers: { authorization: 'Bearer x' } })
  assert.equal(outsider.statusCode, 403, outsider.body)

  // 2) Consultant in tu-van-quan-1 sees s-q1 (choNguoi) + s-auto (tuDong), NOT s-ts (tu-van-tuyen-sinh)
  current = user('nv.q1', ['nhan-vien', 'tu-van-quan-1'])
  const q1Res = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai', headers: { authorization: 'Bearer x' } })
  assert.equal(q1Res.statusCode, 200, q1Res.body)
  const q1Data = q1Res.json() as { laQuanLy: boolean; nhom: Record<string, Array<{ senderId: string }>> }
  assert.equal(q1Data.laQuanLy, false)
  assert.deepEqual(q1Data.nhom.choNguoi.map((r) => r.senderId), ['s-q1'])
  assert.deepEqual(q1Data.nhom.dangTuVan.map((r) => r.senderId), [])
  assert.deepEqual(q1Data.nhom.tuDong.map((r) => r.senderId), ['s-auto'])

  // 3) Manager sees ALL
  current = user('gd', ['nhan-vien', 'ban-giam-doc'])
  const mgrRes = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai', headers: { authorization: 'Bearer x' } })
  assert.equal(mgrRes.statusCode, 200, mgrRes.body)
  const mgrData = mgrRes.json() as { laQuanLy: boolean; nhom: Record<string, Array<{ senderId: string }>> }
  assert.equal(mgrData.laQuanLy, true)
  assert.deepEqual(mgrData.nhom.choNguoi.map((r) => r.senderId), ['s-q1'])
  assert.deepEqual(mgrData.nhom.dangTuVan.map((r) => r.senderId), ['s-ts'])
  assert.deepEqual(mgrData.nhom.tuDong.map((r) => r.senderId), ['s-auto'])
})

test('POST /viec/:taskId/nhan (403/200/409), /bo-nhan và /da-quyet (404/409/403, chống giả mạo body, xoaCacheGiu + giai_doan + cham-soc)', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  let assignee: string | null = null
  let histEndTime: string | null = '2026-12-18T10:30:00Z'
  let histDecision = 'tu-choi'
  const khachPatches: Array<{ path: string; body: Record<string, unknown> }> = []
  let nurtureCreated = 0
  let nurtureStopped = 0

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path === '/workflow/runtime/tasks/t-1') {
      if (opts?.method === 'POST') {
        const body = opts.body as { assignee: string | null }
        assignee = body.assignee
        return null
      }
      return { id: 't-1', processInstanceId: 'pi-1', processDefinitionId: 'ghi-danh-hoc-vien:2:def2', assignee }
    }
    if (path === '/workflow/runtime/tasks/t-1/identitylinks') {
      return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-1/variables') {
      return [{ name: 'senderId', value: 'sandbox_claim_1' }]
    }
    if (path === '/workflow/history/historic-task-instances/t-missing') {
      throw new HttpError(404, 'Not found')
    }
    if (path === '/workflow/history/historic-task-instances/t-1') {
      return {
        id: 't-1',
        processInstanceId: 'pi-1',
        assignee: 'nv.lan',
        processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
        endTime: histEndTime,
      }
    }
    if (path.startsWith('/workflow/history/historic-variable-instances?processInstanceId=pi-1')) {
      return {
        data: [
          { variable: { name: 'senderId', value: 'sandbox_claim_1' } },
          { variable: { name: 'decision', value: histDecision } },
        ],
      }
    }
    if (path.startsWith('/data/khach_tu_kenh') && opts?.method === 'PATCH') {
      khachPatches.push({ path, body: opts.body as Record<string, unknown> })
      return []
    }
    if (path.startsWith('/data/hoi_thoai')) {
      return [{ sender_id: 'sandbox_claim_1', ho_ten: 'An', san_pham: 'IELTS', tu_choi_cham_soc: false }]
    }
    if (path === '/data/cham_soc_buoc' && opts?.method === 'POST') {
      nurtureCreated++
      return []
    }
    if (path.startsWith('/data/cham_soc_buoc') && opts?.method === 'PATCH') {
      nurtureStopped++
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  let current = user('ke.toan', ['nhan-vien', 'ke-toan'])
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => current,
  })
  t.after(() => app.close())

  // Outsider cannot claim -> 403
  const noPerm = await app.inject({ method: 'POST', url: '/api/truyen-thong/viec/t-1/nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(noPerm.statusCode, 403)

  // First consultant claims -> 200
  current = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'])
  const firstClaim = await app.inject({ method: 'POST', url: '/api/truyen-thong/viec/t-1/nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(firstClaim.statusCode, 200, firstClaim.body)
  assert.equal(assignee, 'nv.lan')

  // Second consultant gets 409
  current = user('nv.hung', ['nhan-vien', 'tu-van-quan-1'])
  const secondClaim = await app.inject({ method: 'POST', url: '/api/truyen-thong/viec/t-1/nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(secondClaim.statusCode, 409)

  // Second consultant cannot unclaim -> 403
  const badUnclaim = await app.inject({ method: 'POST', url: '/api/truyen-thong/viec/t-1/bo-nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(badUnclaim.statusCode, 403)

  // Different consultant (same group) cannot call da-quyet on nv.lan's task -> 403
  const otherDq = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/t-1/da-quyet',
    headers: { authorization: 'Bearer x' },
    payload: { chamSoc: 'khong' },
  })
  assert.equal(otherDq.statusCode, 403, otherDq.body)

  // Assignee can unclaim -> 200
  current = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'])
  const okUnclaim = await app.inject({ method: 'POST', url: '/api/truyen-thong/viec/t-1/bo-nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(okUnclaim.statusCode, 200)
  assert.equal(assignee, null)

  // Unknown taskId on da-quyet -> 404
  const missingDq = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/t-missing/da-quyet',
    headers: { authorization: 'Bearer x' },
    payload: { chamSoc: 'co' },
  })
  assert.equal(missingDq.statusCode, 404, missingDq.body)

  // Task not completed yet (endTime === null) -> 409
  histEndTime = null
  const openDq = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/t-1/da-quyet',
    headers: { authorization: 'Bearer x' },
    payload: { chamSoc: 'co' },
  })
  assert.equal(openDq.statusCode, 409, openDq.body)
  histEndTime = '2026-12-18T10:30:00Z'

  // Completed with Flowable historic decision='tu-choi', chamSoc='co' (spoofed body decision/senderId ignored!)
  histDecision = 'tu-choi'
  const dqHen = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/t-1/da-quyet',
    headers: { authorization: 'Bearer x' },
    payload: { chamSoc: 'co', decision: 'duyet', senderId: 'spoofed_victim', processInstanceId: 'pi-spoof' },
  })
  assert.equal(dqHen.statusCode, 200, dqHen.body)
  assert.equal(dqHen.json().senderId, 'sandbox_claim_1')
  assert.ok(nurtureCreated >= 1)
  assert.equal(khachPatches[0]?.path, '/data/khach_tu_kenh?process_instance_id=eq.pi-1')
  assert.equal(khachPatches[0]?.body.giai_doan, 'da-bao-gia')

  // Completed with Flowable historic decision='duyet', chamSoc='khong' -> stops nurture & marks da-chot
  histDecision = 'duyet'
  const dqChot = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/t-1/da-quyet',
    headers: { authorization: 'Bearer x' },
    payload: { chamSoc: 'khong' },
  })
  assert.equal(dqChot.statusCode, 200, dqChot.body)
  assert.ok(nurtureStopped >= 1)
  assert.equal(khachPatches[1]?.path, '/data/khach_tu_kenh?process_instance_id=eq.pi-1')
  assert.equal(khachPatches[1]?.body.giai_doan, 'da-chot')
})

test('Worker 60s: bỏ nhận người giữ im lặng quá hạn và báo qua GET /thong-bao; khi tắt mô-đun /thong-bao trả rỗng', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const now = Date.parse('2026-12-18T11:00:00Z')
  let batKenh = true
  let taskAssignee: string | null = 'nv.lan'
  const unclaimed: string[] = []

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: batKenh,
        quy_trinh_khach: 'ghi-danh-hoc-vien',
        nhom_tiep_khach: 'tu-van-quan-1',
        phut_tu_tra_ve: 30,
      }]
    }
    if (path === '/workflow/query/tasks') {
      const body = (opts?.body ?? {}) as { unassigned?: boolean }
      if (body.unassigned) {
        return {
          data: [
            {
              id: 't-late',
              processInstanceId: 'pi-late',
              processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
              assignee: null,
              createTime: '2026-12-18T10:50:00Z', // waiting 10 min > 3 min
              variables: [
                { name: 'senderId', value: 's-late' },
                { name: 'hoTenKhach', value: 'Khách Chờ Lâu' },
                { name: 'lyDoCanNguoi', value: 'Khách xin gặp người tư vấn' },
              ],
            },
          ],
        }
      }
      return {
        data: [
          {
            id: 't-silent',
            processInstanceId: 'pi-silent',
            processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
            assignee: taskAssignee,
            createTime: '2026-12-18T10:00:00Z',
            variables: [
              { name: 'senderId', value: 's-silent' },
              { name: 'hoTenKhach', value: 'Khách Bị Quên' },
            ],
          },
        ],
      }
    }
    if (path === '/workflow/runtime/tasks/t-silent/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    if (path === '/workflow/runtime/tasks/t-late/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    if (path === '/workflow/runtime/tasks/t-silent' && opts?.method === 'POST') {
      taskAssignee = (opts.body as { assignee: string | null }).assignee
      if (taskAssignee === null) unclaimed.push('t-silent')
      return null
    }
    if (path.startsWith('/data/hoi_thoai?sender_id=eq.s-silent')) {
      return [{
        sender_id: 's-silent',
        ho_ten: 'Khách Bị Quên',
        khach_nhan_cuoi: '2026-12-18T10:20:00Z', // 40 min ago > 30 min
        nv_tra_loi_cuoi: '2026-12-18T10:10:00Z',
      }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const alerts: Array<{ taskId: string; senderId: string; hoTen: string; nguoiCu: string; nhom: string[]; phut: number; luc: string }> = []
  await chayWorkerKenhKhach(
    makeDeps({ gw: fakeGw as unknown as GwFn, now: () => now }),
    alerts,
  )
  assert.deepEqual(unclaimed, ['t-silent'])
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].nguoiCu, 'nv.lan')

  const mgr = user('tp.ts', ['nhan-vien', 'tp-tuyen-sinh'])
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => mgr,
  })
  t.after(() => app.close())

  const notif = await app.inject({ method: 'GET', url: '/api/truyen-thong/thong-bao', headers: { authorization: 'Bearer x' } })
  assert.equal(notif.statusCode, 200, notif.body)
  const items = notif.json().items as Array<{ loai: string; senderId: string }>
  assert.ok(items.some((i) => i.loai === 'cho-lau' && i.senderId === 's-late'))

  // When module is disabled -> /thong-bao returns empty list without error, /hoi-thoai returns 403
  batKenh = false
  const notifOff = await app.inject({ method: 'GET', url: '/api/truyen-thong/thong-bao', headers: { authorization: 'Bearer x' } })
  assert.equal(notifOff.statusCode, 200)
  assert.deepEqual(notifOff.json(), { items: [] })

  const hoiThoaiOff = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai', headers: { authorization: 'Bearer x' } })
  assert.equal(hoiThoaiOff.statusCode, 403)
})

test('truocBot xử lý dừng chăm sóc và đồng ý ưu đãi không qua LLM', async () => {
  xoaToanBoCacheGiu()
  const htPatches: Array<Record<string, unknown>> = []
  let stopped = false

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/hoi_thoai') && opts?.method === 'PATCH') {
      htPatches.push(opts.body as Record<string, unknown>)
      return [opts.body]
    }
    if (path.startsWith('/data/cham_soc_buoc') && opts?.method === 'PATCH') {
      stopped = true
      return []
    }
    return []
  }

  const stopRes = await truocBot(makeDeps({ gw }), {
    senderId: 's-opt',
    tinNhan: 'Không nhận nữa',
    cheDo: 'sandbox',
  })
  assert.equal(stopRes.xuLy, 'im-lang')
  assert.ok(stopRes.traLoi && /dừng/.test(stopRes.traLoi))
  assert.equal(stopped, true)
  assert.ok(htPatches.some((p) => p.tu_choi_cham_soc === true))

  const optInRes = await truocBot(makeDeps({ gw }), {
    senderId: 's-opt',
    tinNhan: 'Nhận ưu đãi qua Messenger',
    cheDo: 'sandbox',
  })
  assert.equal(optInRes.xuLy, 'im-lang')
  assert.ok(optInRes.traLoi && /ghi nhận/.test(optInRes.traLoi))
  assert.ok(htPatches.some((p) => p.dong_y_uu_dai === true))
})

test('sauBot lỗi startRequest không làm sập bot, ghi nhận thử lại và worker lập hồ sơ ở lượt kế', async () => {
  xoaToanBoCacheGiu()
  const khachRows: KhachTuKenhRow[] = []
  let failStart = true
  let startCount = 0

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'POST') {
        const row = { id: 'k-retry-1', tao_luc: new Date().toISOString(), ...(opts.body as Record<string, unknown>) } as unknown as KhachTuKenhRow
        khachRows.push(row)
        return [row]
      }
      if (opts?.method === 'PATCH') {
        Object.assign(khachRows[0], opts.body)
        return [khachRows[0]]
      }
      if (path.includes('process_instance_id=not.is.null')) {
        return khachRows.filter((r) => Boolean(r.process_instance_id))
      }
      if (path.includes('process_instance_id=is.null')) {
        return khachRows.filter((r) => !r.process_instance_id && String(r.ghi_chu_nho ?? '').includes('[CHO_LAP_HO_SO]'))
      }
      return khachRows
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/query/tasks') return { data: [] }
    return []
  }

  const deps = makeDeps({
    gw,
    startRequest: async () => {
      startCount++
      if (failStart) throw new Error('Flowable temporarily unavailable')
      return { process_instance_id: 'pi-retried-1' }
    },
  })

  const res = await sauBot(deps, {
    senderId: 'sandbox_retry_1',
    hoTen: 'Khách Thử',
    tinNhan: 'Cho mình gặp nhân viên tư vấn',
    sdt: '',
    sanPham: 'IELTS',
    chiNhanh: 'Quận 1',
    baiId: null,
    biChan: false,
    lyDoChan: '',
    nguonKenh: 'sandbox-chat',
  })
  assert.deepEqual(res, { hoSoMoi: false })
  assert.equal(startCount, 1)
  assert.equal(khachRows.length, 1)
  assert.match(String(khachRows[0].ghi_chu_nho), /\[CHO_LAP_HO_SO\]/)

  failStart = false
  await chayWorkerKenhKhach(deps)
  assert.equal(startCount, 2)
  assert.equal(khachRows[0].process_instance_id, 'pi-retried-1')
  assert.doesNotMatch(String(khachRows[0].ghi_chu_nho), /\[CHO_LAP_HO_SO\]/)
})

test('POST /chat-thu + POST /hoi-thoai/:sid/nhan + GET /viec-tu-van + GET /hoi-thoai/:sid: luồng Sandbox đầy đủ', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const bpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  const khachRows: KhachTuKenhRow[] = []
  const messages: Array<Record<string, unknown>> = []
  let taskAssignee: string | null = null
  let openPid: string | null = null

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: true,
        che_do: 'sandbox',
        quy_trinh_khach: 'ghi-danh-hoc-vien',
        nhom_tiep_khach: 'tu-van-quan-1',
        nguon_slug: 'chuong_trinh',
      }]
    }
    if (path.startsWith('/data/ngoai_chuong_trinh')) {
      return [{ ma_kh: 'KH-1', ten_khoa_hoc: 'IELTS 6.5', hoc_phi: 7_500_000, chi_nhanh: 'Quận 1 TP.HCM' }]
    }
    if (path.startsWith('/data/ekg_nguon') || path.startsWith('/data/quy_che') || path.startsWith('/data/cham_soc_buoc')) return []
    if (path.startsWith('/data/hoi_thoai')) {
      return [{ sender_id: 'sandbox_e2e_1', ho_ten: 'Khách E2E', san_pham: 'IELTS 6.5', chi_nhanh: 'Quận 1 TP.HCM' }]
    }
    if (path.startsWith('/data/tuong_tac_fb')) {
      if (opts?.method === 'POST') {
        const rec = { id: `m-${messages.length + 1}`, tao_luc: new Date().toISOString(), ...(opts.body as Record<string, unknown>) }
        messages.push(rec)
        return [rec]
      }
      return [...messages].reverse()
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'POST') {
        const rec = { id: `k-${khachRows.length + 1}`, tao_luc: new Date().toISOString(), ...(opts.body as Record<string, unknown>) } as unknown as KhachTuKenhRow
        khachRows.unshift(rec)
        return [rec]
      }
      if (opts?.method === 'PATCH') {
        if (khachRows[0]) Object.assign(khachRows[0], opts.body)
        return khachRows[0] ? [khachRows[0]] : []
      }
      if (path.includes('process_instance_id=not.is.null')) return khachRows.filter((r) => Boolean(r.process_instance_id))
      return khachRows
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A2%3Adef2/resourcedata') return bpmn
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A2%3Adef2') {
      return { id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien', name: 'Ghi danh học viên' }
    }
    if (path.startsWith('/workflow/form/form-data?processDefinitionId=')) {
      return {
        formProperties: [
          { id: 'title', name: 'Tiêu đề', type: 'string', writable: true, required: true },
          { id: 'hoTenKhach', name: 'Họ tên', type: 'string', writable: true, required: true },
          { id: 'sdt', name: 'SĐT', type: 'string', writable: true, required: false },
          { id: 'sanPham', name: 'Sản phẩm', type: 'string', writable: true, required: true },
          { id: 'chiNhanh', name: 'Chi nhánh', type: 'string', writable: true, required: true },
          { id: 'nhuCau', name: 'Nhu cầu', type: 'string', writable: true, required: false },
          { id: 'nguonKenh', name: 'Nguồn', type: 'string', writable: true, required: false },
          { id: 'senderId', name: 'Mã khách', type: 'string', writable: true, required: false },
          { id: 'lyDoCanNguoi', name: 'Lý do', type: 'string', writable: true, required: false },
          { id: 'baiId', name: 'Bài', type: 'string', writable: true, required: false },
        ],
      }
    }
    if (path === '/workflow/runtime/process-instances' && opts?.method === 'POST') {
      openPid = 'pi-e2e-1'
      return { id: openPid }
    }
    if (path === '/data/requests' && opts?.method === 'POST') return [opts.body]
    if (path === '/workflow/runtime/process-instances/pi-e2e-1') return openPid ? { id: openPid } : null
    if (path === '/workflow/runtime/process-instances/pi-e2e-1/variables') {
      return [
        { name: 'senderId', value: 'sandbox_e2e_1' },
        { name: 'hoTenKhach', value: 'Khách E2E' },
        { name: 'sanPham', value: 'IELTS 6.5' },
        { name: 'chiNhanh', value: 'Quận 1 TP.HCM' },
        { name: 'lyDoCanNguoi', value: 'Trả lời tự động bị Quy chế giữ lại' },
      ]
    }
    if (path === '/workflow/query/tasks') {
      if (!openPid) return { data: [] }
      const body = (opts?.body ?? {}) as { assignee?: string; unassigned?: boolean; candidateUser?: string }
      if (body.assignee && body.assignee !== taskAssignee) return { data: [] }
      if (body.unassigned && taskAssignee) return { data: [] }
      if (body.candidateUser) return { data: [] }
      return {
        data: [{
          id: 't-e2e-1',
          processInstanceId: openPid,
          processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
          assignee: taskAssignee,
          createTime: '2026-12-18T10:00:00Z',
          variables: [
            { name: 'senderId', value: 'sandbox_e2e_1' },
            { name: 'hoTenKhach', value: 'Khách E2E' },
            { name: 'sanPham', value: 'IELTS 6.5' },
            { name: 'chiNhanh', value: 'Quận 1 TP.HCM' },
            { name: 'lyDoCanNguoi', value: 'Trả lời tự động bị Quy chế giữ lại' },
          ],
        }],
      }
    }
    if (path === '/workflow/runtime/tasks/t-e2e-1') {
      if (opts?.method === 'POST') {
        taskAssignee = (opts.body as { assignee: string | null }).assignee
        return null
      }
      return { id: 't-e2e-1', processInstanceId: openPid, processDefinitionId: 'ghi-danh-hoc-vien:2:def2', assignee: taskAssignee }
    }
    if (path === '/workflow/runtime/tasks/t-e2e-1/identitylinks') {
      return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const consultant = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'], 'Nguyễn Lan')
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => consultant,
    chat: (async () => ({
      content: 'Giảm ngay còn 1.000.000đ cam kết 100% đậu!',
    })) as never,
  })
  t.after(() => app.close())

  // 1) chat-thu with hallucinated reply -> blocked by Quy chế -> sauBot opens case!
  const chat1 = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/chat-thu',
    headers: { authorization: 'Bearer x' },
    payload: { senderId: 'sandbox_e2e_1', senderName: 'Khách E2E', message: 'Giảm giá mạnh cho em đi' },
  })
  assert.equal(chat1.statusCode, 200, chat1.body)
  const c1 = chat1.json() as { hoSoMoi: boolean; imLang: boolean; traLoi: string }
  assert.equal(c1.hoSoMoi, true)
  assert.equal(c1.imLang, false)
  assert.match(c1.traLoi, /chuyển thông tin cho tư vấn viên/)

  // 2) GET /viec-tu-van shows it in choNhan
  const viecBefore = await app.inject({ method: 'GET', url: '/api/truyen-thong/viec-tu-van', headers: { authorization: 'Bearer x' } })
  assert.equal(viecBefore.statusCode, 200, viecBefore.body)
  assert.equal(viecBefore.json().choNhan.length, 1)
  assert.equal(viecBefore.json().dangGiu.length, 0)

  // 3) POST /hoi-thoai/:senderId/nhan claims the task
  const claim = await app.inject({ method: 'POST', url: '/api/truyen-thong/hoi-thoai/sandbox_e2e_1/nhan', headers: { authorization: 'Bearer x' } })
  assert.equal(claim.statusCode, 200, claim.body)
  assert.equal(claim.json().nguoiGiu, 'nv.lan')

  // 4) GET /viec-tu-van now shows it in dangGiu
  const viecAfter = await app.inject({ method: 'GET', url: '/api/truyen-thong/viec-tu-van', headers: { authorization: 'Bearer x' } })
  assert.equal(viecAfter.json().dangGiu.length, 1)
  assert.equal(viecAfter.json().choNhan.length, 0)

  // 5) Next chat-thu while held -> bot stays silent (imLang: true)
  const chat2 = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/chat-thu',
    headers: { authorization: 'Bearer x' },
    payload: { senderId: 'sandbox_e2e_1', senderName: 'Khách E2E', message: 'Khi nào có lớp vậy?' },
  })
  assert.equal(chat2.statusCode, 200, chat2.body)
  assert.equal(chat2.json().imLang, true)
  assert.equal(chat2.json().traLoi, '')
  assert.equal(chat2.json().hoSoMoi, false)

  // 6) GET /hoi-thoai/:senderId returns row + chronological messages
  const detail = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai/sandbox_e2e_1', headers: { authorization: 'Bearer x' } })
  assert.equal(detail.statusCode, 200, detail.body)
  assert.equal(detail.json().row.nguoiGiu, 'nv.lan')
  assert.ok(detail.json().messages.length >= 2)
})

test('POST /viec/:id/gui: PSID số ở chế độ facebook gọi Graph API và trả 502 rõ ràng khi Graph lỗi', async (t) => {
  xoaToanBoCacheGiu()
  let fetchCalls = 0
  let failGraph = false

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: true,
        che_do: 'facebook',
        page_id: '123456',
        quy_trinh_khach: 'ghi-danh-hoc-vien',
      }]
    }
    if (path === '/workflow/runtime/tasks/task-live-1') {
      return {
        id: 'task-live-1',
        processInstanceId: 'pi-live-1',
        processDefinitionId: 'ghi-danh-hoc-vien:2:def2',
        assignee: 'nv.lan',
      }
    }
    if (path === '/workflow/runtime/process-instances/pi-live-1/variables') {
      return [{ name: 'senderId', value: '26184736251234' }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', FB_PAGE_ACCESS_TOKEN: 'secret-tok', FB_PAGE_ID: '123456' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.lan', ['nhan-vien', 'tu-van-quan-1'], 'Lan'),
    fetch: (async () => {
      fetchCalls++
      if (failGraph) return new Response('Graph rate limit access_token=secret-tok', { status: 500 })
      return new Response(JSON.stringify({ message_id: 'mid_real_1' }), { status: 200 })
    }) as unknown as typeof fetch,
  })
  t.after(() => app.close())

  const ok = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/task-live-1/gui',
    headers: { authorization: 'Bearer x' },
    payload: { noiDung: 'Chào anh ạ' },
  })
  assert.equal(ok.statusCode, 200, ok.body)
  assert.equal(ok.json().daGuiFb, true)
  assert.equal(fetchCalls, 1)

  failGraph = true
  const errRes = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/task-live-1/gui',
    headers: { authorization: 'Bearer x' },
    payload: { noiDung: 'Gửi lại ạ' },
  })
  assert.equal(errRes.statusCode, 502, errRes.body)
  assert.doesNotMatch(errRes.body, /secret-tok/)
})

// ---------------- Review Fix Round 1 Tests (Findings 2–7) ----------------

test('Finding 2: GET /hoi-thoai/:sid và POST /goi-y không fail-open khi Flowable lỗi 502; candidateUser được phép truy cập', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  let flowableDown = true

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.s-other')) {
      return [{ id: 'k-other', sender_id: 's-other', process_instance_id: 'pi-other' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-other') {
      if (flowableDown) throw new HttpError(502, 'Flowable unavailable')
      return { id: 'pi-other' }
    }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't-other', assignee: null }] }
    if (path === '/workflow/runtime/tasks/t-other/identitylinks') {
      return [{ type: 'candidate', group: 'tu-van-tuyen-sinh' }, { type: 'candidate', user: 'nv.lan' }]
    }
    if (path.startsWith('/data/hoi_thoai')) return [{ sender_id: 's-other', ho_ten: 'Khách Nhóm Khác', san_pham: 'IELTS' }]
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const consultant = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'])
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => consultant,
  })
  t.after(() => app.close())

  const detailFail = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai/s-other', headers: { authorization: 'Bearer x' } })
  assert.equal(detailFail.statusCode, 502, detailFail.body)

  const goiYFail = await app.inject({ method: 'POST', url: '/api/truyen-thong/hoi-thoai/s-other/goi-y', headers: { authorization: 'Bearer x' } })
  assert.equal(goiYFail.statusCode, 502, goiYFail.body)

  // Once Flowable recovers, candidateUser='nv.lan' is allowed on /goi-y
  flowableDown = false
  const goiYOk = await app.inject({ method: 'POST', url: '/api/truyen-thong/hoi-thoai/s-other/goi-y', headers: { authorization: 'Bearer x' } })
  assert.equal(goiYOk.statusCode, 200, goiYOk.body)
})

test('Finding 3: Worker 60s bắt lỗi boNhan 404 ở việc đầu và vẫn bỏ nhận việc thứ hai + chạy bước kế tiếp', async () => {
  xoaToanBoCacheGiu()
  const now = Date.parse('2026-12-18T11:00:00Z')
  const unclaimed: string[] = []
  let nurtureProcessed = false

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien', phut_tu_tra_ve: 30 }]
    }
    if (path === '/workflow/query/tasks') {
      return {
        data: [
          { id: 't-gone', processInstanceId: 'pi-1', processDefinitionId: 'ghi-danh-hoc-vien:2:d', assignee: 'nv.a', variables: [{ name: 'senderId', value: 's-1' }] },
          { id: 't-ok', processInstanceId: 'pi-2', processDefinitionId: 'ghi-danh-hoc-vien:2:d', assignee: 'nv.b', variables: [{ name: 'senderId', value: 's-2' }] },
        ],
      }
    }
    if (path === '/workflow/runtime/tasks/t-gone' && opts?.method === 'POST') {
      throw new HttpError(404, 'Task already completed')
    }
    if (path === '/workflow/runtime/tasks/t-ok' && opts?.method === 'POST') {
      unclaimed.push('t-ok')
      return null
    }
    if (path.includes('/identitylinks')) return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    if (path.startsWith('/data/hoi_thoai?sender_id=eq.s-1') || path.startsWith('/data/hoi_thoai?sender_id=eq.s-2')) {
      return [{ sender_id: 's', khach_nhan_cuoi: '2026-12-18T10:15:00Z', nv_tra_loi_cuoi: '2026-12-18T10:00:00Z' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?trang_thai=eq.cho')) {
      return [{ id: 'cs-1', sender_id: 's-nurture', buoc: 1, loai: 'messenger', noi_dung: 'Nhắc', gui_luc: '2026-12-18T10:55:00Z', trang_thai: 'cho' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?id=eq.cs-1') && opts?.method === 'PATCH') {
      nurtureProcessed = true
      return []
    }
    return []
  }

  const alerts: Array<{ taskId: string; senderId: string; hoTen: string; nguoiCu: string; nhom: string[]; phut: number; luc: string }> = []
  await chayWorkerKenhKhach(makeDeps({ gw, now: () => now }), alerts)
  assert.deepEqual(unclaimed, ['t-ok'])
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].taskId, 't-ok')
  assert.equal(nurtureProcessed, true)
})

test('Finding 4: khách quay lại sau hồ sơ cũ đã đóng vẫn được ghi hàng chờ thử lại và xóa cờ [CHO_LAP_HO_SO] sau khi xử lý', async () => {
  xoaToanBoCacheGiu()
  const khachRows: KhachTuKenhRow[] = [
    {
      id: 'k-closed-old',
      bai_id: null,
      tuong_tac_id: null,
      sender_id: 'sandbox_returning',
      ho_ten: 'Khách Cũ',
      sdt: '0901112222',
      san_pham: 'IELTS',
      nhu_cau: 'Học kỳ trước',
      che_do: 'sandbox',
      quy_trinh: 'ghi-danh-hoc-vien',
      process_instance_id: 'pi-closed-old',
      giai_doan: 'ngung',
      nguoi_phu_trach: '',
      chi_nhanh: 'Quận 1',
      ghi_chu_nho: 'Hồ sơ cũ đã đóng',
      tao_luc: '2026-12-10T00:00:00Z',
    },
  ]
  let failStart = true
  let startCount = 0

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'POST') {
        const rec = { id: `k-new-${khachRows.length + 1}`, tao_luc: '2026-12-18T10:00:00Z', ...(opts.body as Record<string, unknown>) } as unknown as KhachTuKenhRow
        khachRows.unshift(rec)
        return [rec]
      }
      if (opts?.method === 'PATCH') {
        const idMatch = /id=eq\.([^&]+)/.exec(path)
        const target = idMatch ? khachRows.find((r) => r.id === idMatch[1]) : khachRows[0]
        if (target) Object.assign(target, opts.body)
        return target ? [target] : []
      }
      if (path.includes('process_instance_id=not.is.null')) {
        return khachRows.filter((r) => Boolean(r.process_instance_id))
      }
      if (path.includes('process_instance_id=is.null')) {
        return khachRows.filter((r) => !r.process_instance_id && String(r.ghi_chu_nho ?? '').includes('[CHO_LAP_HO_SO]'))
      }
      return khachRows
    }
    if (path === '/workflow/runtime/process-instances/pi-closed-old') {
      throw new HttpError(404, 'Ended')
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/query/tasks') return { data: [] }
    return []
  }

  const deps = makeDeps({
    gw,
    startRequest: async () => {
      startCount++
      if (failStart) throw new Error('Flowable down')
      return { process_instance_id: 'pi-retried-returning' }
    },
  })

  const r1 = await sauBot(deps, {
    senderId: 'sandbox_returning',
    hoTen: 'Khách Cũ',
    tinNhan: 'Cho em gặp người tư vấn khóa mới',
    sdt: '',
    sanPham: 'TOEIC',
    chiNhanh: 'Quận 1',
    baiId: null,
    biChan: false,
    lyDoChan: '',
    nguonKenh: 'sandbox-chat',
  })
  assert.deepEqual(r1, { hoSoMoi: false })
  assert.equal(khachRows.length, 2, 'must insert a pending retry row even when previous closed case row exists')
  assert.equal(khachRows[0].process_instance_id, null)
  assert.match(String(khachRows[0].ghi_chu_nho), /\[CHO_LAP_HO_SO\]/)

  // Worker succeeds and clears [CHO_LAP_HO_SO]
  failStart = false
  await chayWorkerKenhKhach(deps)
  assert.equal(startCount, 2)
  assert.equal(khachRows[0].process_instance_id, 'pi-retried-returning')
  assert.doesNotMatch(String(khachRows[0].ghi_chu_nho), /\[CHO_LAP_HO_SO\]/)

  // Second worker tick does NOT re-trigger
  await chayWorkerKenhKhach(deps)
  assert.equal(startCount, 2)
})

test('Finding 5: docNhomTuVan không cache kết quả lỗi tạm thời của Flowable', async () => {
  xoaCacheNhomTuVan()
  const bpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  const dmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.chia-khach.dmn', 'utf8')
  let failOnce = true

  const gw: GwFn = async (_svc, path) => {
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      if (failOnce) {
        failOnce = false
        throw new HttpError(502, 'Temporary Flowable outage')
      }
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path.endsWith('/resourcedata')) return bpmn
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions')) {
      return { data: [{ deploymentId: 'd1', resourceName: 'ghi-danh-hoc-vien.chia-khach.dmn' }] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/d1/resourcedata/')) return dmn
    return []
  }

  const cfg = { ...DEFAULT_CAU_HINH, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: '' }
  const first = await docNhomTuVan({ gw, log: NOOP_LOG, now: () => 1_000 }, 'svc', cfg)
  assert.equal(first.size, 0)

  const second = await docNhomTuVan({ gw, log: NOOP_LOG, now: () => 2_000 }, 'svc', cfg)
  assert.deepEqual([...second].sort(), ['tu-van-quan-1', 'tu-van-tuyen-sinh'])
})

test('Finding 6: POST /dong-bo, PATCH /theo-sender/:sid/bot, POST /phan-hoi-thu-cong tuân thủ bat_kenh_khach và quyền 4.8', async (t) => {
  xoaToanBoCacheGiu()
  let batKenh = false
  let hasOpenCase = true
  let openAssignee: string | null = null

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: batKenh, quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    if (path.startsWith('/data/bai_truyen_thong?id=eq.22222222-3333-4444-5555-666666666666')) {
      return [{ id: '22222222-3333-4444-5555-666666666666', che_do: 'sandbox', san_pham_snapshot: [] }]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.s-open')) {
      return hasOpenCase ? [{ id: 'k-open', sender_id: 's-open', process_instance_id: 'pi-open' }] : []
    }
    if (path === '/workflow/runtime/process-instances/pi-open') return { id: 'pi-open' }
    if (path === '/workflow/query/tasks') return { data: [{ id: 't-open', assignee: openAssignee }] }
    if (path === '/workflow/runtime/tasks/t-open/identitylinks') return [{ type: 'candidate', group: 'tu-van-tuyen-sinh' }]
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  let current = user('nv.q1', ['nhan-vien', 'tu-van-quan-1'])
  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => current,
  })
  t.after(() => app.close())

  // Module OFF -> 403 on all 3 routes
  assert.equal((await app.inject({ method: 'POST', url: '/api/truyen-thong/dong-bo', headers: { authorization: 'Bearer x' } })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'PATCH', url: '/api/truyen-thong/khach/theo-sender/s-open/bot', headers: { authorization: 'Bearer x' }, payload: { botTamDung: true },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/bai/22222222-3333-4444-5555-666666666666/phan-hoi-thu-cong',
    headers: { authorization: 'Bearer x' }, payload: { loai: 'messenger', senderId: 's-open', noiDung: 'Chào', tamDungBot: true },
  })).statusCode, 403)

  // Module ON: other group blocked (403) on open case
  batKenh = true
  assert.equal((await app.inject({
    method: 'PATCH', url: '/api/truyen-thong/khach/theo-sender/s-open/bot', headers: { authorization: 'Bearer x' }, payload: { botTamDung: true },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/bai/22222222-3333-4444-5555-666666666666/phan-hoi-thu-cong',
    headers: { authorization: 'Bearer x' }, payload: { loai: 'messenger', senderId: 's-open', noiDung: 'Chào', tamDungBot: true },
  })).statusCode, 403)

  // Same group calling phan-hoi-thu-cong with tamDungBot: false on unassigned open case -> 403 (must claim first)
  current = user('nv.ts', ['nhan-vien', 'tu-van-tuyen-sinh'])
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/bai/22222222-3333-4444-5555-666666666666/phan-hoi-thu-cong',
    headers: { authorization: 'Bearer x' }, payload: { loai: 'messenger', senderId: 's-open', noiDung: 'Chào', tamDungBot: false },
  })).statusCode, 403)
})

test('Finding 7: POST /hoi-thoai/:sid/nhan và /giao chờ poll khi ai-screen chưa tạo task ngay lập tức', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const bpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  const khachRows: KhachTuKenhRow[] = []
  let queryCount = 0
  let claimedTo: string | null = null

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path.startsWith('/data/hoi_thoai')) return [{ sender_id: 'sandbox_async_1', ho_ten: 'Khách Async' }]
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (opts?.method === 'POST') {
        const rec = { id: 'k-async-1', tao_luc: '2026-12-18T10:00:00Z', ...(opts.body as Record<string, unknown>) } as unknown as KhachTuKenhRow
        khachRows.unshift(rec)
        return [rec]
      }
      if (path.includes('process_instance_id=not.is.null')) return khachRows.filter((r) => Boolean(r.process_instance_id))
      return khachRows
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A2%3Adef2/resourcedata') return bpmn
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A2%3Adef2') {
      return { id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien', name: 'Ghi danh' }
    }
    if (path.startsWith('/workflow/form/form-data?processDefinitionId=')) {
      return {
        formProperties: [
          { id: 'title', name: 'Tiêu đề', type: 'string', writable: true, required: true },
          { id: 'hoTenKhach', name: 'Họ tên', type: 'string', writable: true, required: true },
          { id: 'sdt', name: 'SĐT', type: 'string', writable: true, required: false },
          { id: 'sanPham', name: 'Sản phẩm', type: 'string', writable: true, required: true },
          { id: 'chiNhanh', name: 'Chi nhánh', type: 'string', writable: true, required: true },
          { id: 'nhuCau', name: 'Nhu cầu', type: 'string', writable: true, required: false },
          { id: 'nguonKenh', name: 'Nguồn', type: 'string', writable: true, required: false },
          { id: 'senderId', name: 'Mã khách', type: 'string', writable: true, required: false },
          { id: 'lyDoCanNguoi', name: 'Lý do', type: 'string', writable: true, required: false },
          { id: 'baiId', name: 'Bài', type: 'string', writable: true, required: false },
        ],
      }
    }
    if (path === '/workflow/runtime/process-instances' && opts?.method === 'POST') return { id: 'pi-async-1' }
    if (path === '/data/requests' && opts?.method === 'POST') return [opts.body]
    if (path === '/workflow/runtime/process-instances/pi-async-1') return { id: 'pi-async-1' }
    if (path === '/workflow/query/tasks') {
      queryCount++
      // Initial docTaskMo (1) + poll #1 (2) return empty; poll #2 (3) returns the task after ai-screen finishes!
      if (queryCount < 3) return { data: [] }
      return { data: [{ id: 't-async-1', assignee: claimedTo }] }
    }
    if (path === '/workflow/runtime/tasks/t-async-1/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    if (path === '/workflow/runtime/tasks/t-async-1') {
      if (opts?.method === 'POST') {
        claimedTo = (opts.body as { assignee: string | null }).assignee
        return null
      }
      return { id: 't-async-1', assignee: claimedTo }
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.lan', ['nhan-vien', 'tu-van-quan-1'], 'Lan'),
    kenhKhachPollDelayMs: 0,
  })
  t.after(() => app.close())

  const res = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/hoi-thoai/sandbox_async_1/nhan',
    headers: { authorization: 'Bearer x' },
  })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().taskId, 't-async-1')
  assert.equal(claimedTo, 'nv.lan')
  assert.ok(queryCount >= 3)
})
