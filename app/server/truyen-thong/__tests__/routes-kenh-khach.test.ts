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
  chayMotBuocChamSoc,
  chayWorkerKenhKhach,
  docNhomTuVan,
  formatShortVnTime,
  nhanTuAppFb,
  sauBot,
  serialNurture,
  trichNhomTuVanTuXml,
  truocBot,
  xoaCacheNhomTuVan,
  type KenhKhachDeps,
} from '../routes-kenh-khach.ts'
import type { ChamSocBuocRow, HoiThoaiRow, KhachTuKenhRow } from '../types.ts'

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
  assert.deepEqual(groups.sort(), ['tu-van-binh-thanh', 'tu-van-quan-1', 'tu-van-tuyen-sinh'])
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
    if (path.startsWith('/data/cham_soc_buoc?id=eq.cs-1') && !opts?.method) {
      return [{ id: 'cs-1', trang_thai: 'cho' }]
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
  assert.deepEqual([...second].sort(), ['tu-van-binh-thanh', 'tu-van-quan-1', 'tu-van-tuyen-sinh'])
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

// ---------------- Task 7 (Unit U3 — Chăm sóc tự động) Integration Tests ----------------

test('Task 7 worker: bước gọi điện lap-ho-so-goi mở hồ sơ Flowable (Đến hạn gọi điện) và đánh dấu da-gui (ket_qua=lap-ho-so, không bao giờ viec); cô lập lỗi từng bước & tôn trọng Sandbox', async () => {
  xoaToanBoCacheGiu()
  const now = Date.parse('2026-12-20T10:00:00Z')
  const started: Array<{ username: string; defId: string; values: Record<string, unknown> }> = []
  const stepPatches: Array<{ id: string; body: Record<string, unknown> }> = []
  const graphCalls: Array<{ url: string; body: unknown }> = []
  const loggedOut: Array<Record<string, unknown>> = []

  const dueSteps: ChamSocBuocRow[] = [
    // 1) Failing step first -> must mark 'loi' and NOT abort remaining steps
    {
      id: 'cs-err',
      sender_id: 'sandbox_err',
      buoc: 3,
      loai: 'goi-dien',
      tieu_de: 'Gọi điện / nhắn Zalo',
      noi_dung: 'Gọi điện cho khách lỗi',
      gui_luc: '2026-12-20T09:00:00Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    // 2) Call step with phone -> opens Flowable case + marks da-gui (ket_qua: 'lap-ho-so')
    {
      id: 'cs-call-ok',
      sender_id: 'sandbox_call_1',
      buoc: 3,
      loai: 'goi-dien',
      tieu_de: 'Gọi điện / nhắn Zalo',
      noi_dung: 'Gọi điện cho khách về IELTS 6.5',
      gui_luc: '2026-12-20T09:10:00Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    // 3) Call step WITHOUT phone -> marks bo-qua, does NOT open case
    {
      id: 'cs-call-nosdt',
      sender_id: 'sandbox_nosdt',
      buoc: 3,
      loai: 'goi-dien',
      tieu_de: 'Gọi điện / nhắn Zalo',
      noi_dung: 'Gọi điện',
      gui_luc: '2026-12-20T09:15:00Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    // 4) Out-of-24h uu-dai with dong_y_uu_dai=true but missing uu_dai_token + has phone -> falls back to lap-ho-so-goi
    {
      id: 'cs-notoken-fallback',
      sender_id: 'sandbox_notoken',
      buoc: 4,
      loai: 'uu-dai',
      tieu_de: 'Lịch khai giảng mới',
      noi_dung: 'Lịch khai giảng mới',
      gui_luc: '2026-12-20T09:20:00Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    // 5) Out-of-24h uu-dai with uu_dai_token on real numeric PSID in facebook mode -> calls Graph API guiTinUuDaiDaDongY
    {
      id: 'cs-token-live',
      sender_id: '26184736251234',
      buoc: 4,
      loai: 'uu-dai',
      tieu_de: 'Lịch khai giảng mới',
      noi_dung: 'Ưu đãi tháng 12 cho IELTS 6.5',
      gui_luc: '2026-12-20T09:25:00Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    // 6) In-24h uu-dai on Sandbox sender even when mode is facebook -> NEVER calls Graph API, marks da-gui
    {
      id: 'cs-sbx-in24',
      sender_id: 'sandbox_in24',
      buoc: 2,
      loai: 'uu-dai',
      tieu_de: 'Gửi ưu đãi',
      noi_dung: 'Ưu đãi 10% hôm nay',
      gui_luc: '2026-12-20T09:30:00Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
    // 7) Held by consultant -> marks tam-dung
    {
      id: 'cs-held',
      sender_id: 'sandbox_held_cs',
      buoc: 2,
      loai: 'uu-dai',
      tieu_de: 'Gửi ưu đãi',
      noi_dung: 'Ưu đãi',
      gui_luc: '2026-12-20T09:35:00Z',
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
    },
  ]

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: true,
        bat_cham_soc: true,
        che_do: 'facebook',
        page_id: '999888',
        quy_trinh_khach: 'ghi-danh-hoc-vien',
      }]
    }
    if (path.startsWith('/data/cham_soc_buoc?trang_thai=eq.cho')) return dueSteps
    if (path.startsWith('/data/cham_soc_buoc?id=eq.') && !opts?.method) {
      const m = /id=eq\.([^&]+)/.exec(path)
      const id = m ? decodeURIComponent(m[1]) : ''
      const hit = dueSteps.find((s) => s.id === id)
      return hit ? [{ id: hit.id, trang_thai: hit.trang_thai }] : []
    }
    if (path.startsWith('/data/cham_soc_buoc?id=eq.') && opts?.method === 'PATCH') {
      const m = /id=eq\.([^&]+)/.exec(path)
      stepPatches.push({ id: m ? decodeURIComponent(m[1]) : '', body: opts.body as Record<string, unknown> })
      return []
    }
    if (path === '/data/tuong_tac_fb' && opts?.method === 'POST') {
      loggedOut.push(opts.body as Record<string, unknown>)
      return []
    }
    if (path.startsWith('/data/hoi_thoai?sender_id=eq.')) {
      const sid = decodeURIComponent(/sender_id=eq\.([^&]+)/.exec(path)?.[1] ?? '')
      if (sid === 'sandbox_err') return [{ sender_id: sid, ho_ten: 'Lỗi Test', san_pham: 'IELTS', khach_nhan_cuoi: '2026-12-18T00:00:00Z', dong_y_uu_dai: false, uu_dai_token: '', tu_choi_cham_soc: false }]
      if (sid === 'sandbox_call_1') return [{ sender_id: sid, ho_ten: 'Nguyễn Hải', san_pham: 'IELTS 6.5', chi_nhanh: 'Quận 1', khach_nhan_cuoi: '2026-12-18T00:00:00Z', dong_y_uu_dai: false, uu_dai_token: '', tu_choi_cham_soc: false }]
      if (sid === 'sandbox_nosdt') return [{ sender_id: sid, ho_ten: 'Không SĐT', khach_nhan_cuoi: '2026-12-18T00:00:00Z', dong_y_uu_dai: false, uu_dai_token: '', tu_choi_cham_soc: false }]
      if (sid === 'sandbox_notoken') return [{ sender_id: sid, ho_ten: 'Thiếu Token', san_pham: 'TOEIC', khach_nhan_cuoi: '2026-12-18T00:00:00Z', dong_y_uu_dai: true, uu_dai_token: '', tu_choi_cham_soc: false }]
      if (sid === '26184736251234') return [{ sender_id: sid, ho_ten: 'Khách Thật', san_pham: 'IELTS 6.5', khach_nhan_cuoi: '2026-12-18T00:00:00Z', dong_y_uu_dai: true, uu_dai_token: 'nm_tok_123', tu_choi_cham_soc: false }]
      if (sid === 'sandbox_in24') return [{ sender_id: sid, ho_ten: 'Khách Trong 24h', san_pham: 'IELTS 6.5', khach_nhan_cuoi: '2026-12-20T05:00:00Z', dong_y_uu_dai: false, uu_dai_token: '', tu_choi_cham_soc: false }]
      if (sid === 'sandbox_held_cs') return [{ sender_id: sid, ho_ten: 'Đang Giữ', khach_nhan_cuoi: '2026-12-20T05:00:00Z', dong_y_uu_dai: false, uu_dai_token: '', tu_choi_cham_soc: false }]
      return []
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.')) {
      const sid = decodeURIComponent(/sender_id=eq\.([^&]+)/.exec(path)?.[1] ?? '')
      if (path.includes('process_instance_id=not.is.null')) {
        if (sid === 'sandbox_held_cs') return [{ id: 'k-held', sender_id: sid, process_instance_id: 'pi-held-cs' }]
        return []
      }
      if (sid === 'sandbox_err') return [{ id: 'k-err', sender_id: sid, sdt: '0901111111', giai_doan: 'da-bao-gia', process_instance_id: null }]
      if (sid === 'sandbox_call_1') return [{ id: 'k-call', sender_id: sid, ho_ten: 'Nguyễn Hải', sdt: '0909888777', san_pham: 'IELTS 6.5', chi_nhanh: 'Quận 1', giai_doan: 'da-bao-gia', process_instance_id: null }]
      if (sid === 'sandbox_nosdt') return [{ id: 'k-nosdt', sender_id: sid, sdt: '', giai_doan: 'da-bao-gia', process_instance_id: null }]
      if (sid === 'sandbox_notoken') return [{ id: 'k-notok', sender_id: sid, ho_ten: 'Thiếu Token', sdt: '0907666555', san_pham: 'TOEIC', giai_doan: 'da-bao-gia', process_instance_id: null }]
      return []
    }
    if (path.startsWith('/data/khach_tu_kenh') && (opts?.method === 'POST' || opts?.method === 'PATCH')) {
      return [{ id: 'k-updated', ...(opts.body as Record<string, unknown>) }]
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def2', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/runtime/process-instances/pi-held-cs') return { id: 'pi-held-cs' }
    if (path === '/workflow/query/tasks') {
      const body = (opts?.body ?? {}) as { processInstanceId?: string }
      if (body.processInstanceId === 'pi-held-cs') return { data: [{ id: 't-held-cs', assignee: 'nv.lan' }] }
      return { data: [] }
    }
    if (path === '/workflow/runtime/tasks/t-held-cs/identitylinks') return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    return []
  }

  const deps = makeDeps({
    gw,
    now: () => now,
    env: { TRUYEN_THONG_WORKER: 'off', FB_PAGE_ACCESS_TOKEN: 'secret-live-token', FB_PAGE_ID: '999888' },
    fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
      graphCalls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null })
      return new Response(JSON.stringify({ message_id: 'mid_cs_1' }), { status: 200 })
    }) as typeof fetch,
    startRequest: async (_svc, username, defId, values) => {
      const v = values as Record<string, unknown>
      if (v.senderId === 'sandbox_err') throw new Error('Simulated Flowable error access_token=secret-live-token')
      started.push({ username, defId, values: v })
      return { process_instance_id: `pi-cs-${started.length}` }
    },
  })

  await chayWorkerKenhKhach(deps)

  const patchOf = (id: string) => stepPatches.find((p) => p.id === id)?.body

  // Step 1 failed -> marked 'loi' with token redacted, did NOT abort later steps
  assert.equal(patchOf('cs-err')?.trang_thai, 'loi')
  assert.doesNotMatch(String(patchOf('cs-err')?.ket_qua), /secret-live-token/)

  // Step 2 (goi-dien + sdt) -> opened Flowable case ('Đến hạn gọi điện') and marked da-gui + ket_qua='lap-ho-so' (never 'viec')
  assert.equal(patchOf('cs-call-ok')?.trang_thai, 'da-gui')
  assert.equal(patchOf('cs-call-ok')?.ket_qua, 'lap-ho-so')
  const callCase = started.find((s) => s.values.senderId === 'sandbox_call_1')
  assert.ok(callCase, 'call step with phone must open Flowable case')
  assert.equal(callCase.username, TRO_LY)
  assert.equal(callCase.values.lyDoCanNguoi, 'Đến hạn gọi điện')

  // Step 3 (goi-dien without sdt) -> bo-qua
  assert.equal(patchOf('cs-call-nosdt')?.trang_thai, 'bo-qua')
  assert.equal(started.find((s) => s.values.senderId === 'sandbox_nosdt'), undefined)

  // Step 4 (gui-token missing uu_dai_token + has sdt) -> fallback to lap-ho-so-goi
  assert.equal(patchOf('cs-notoken-fallback')?.trang_thai, 'da-gui')
  assert.equal(patchOf('cs-notoken-fallback')?.ket_qua, 'lap-ho-so')
  const fallbackCase = started.find((s) => s.values.senderId === 'sandbox_notoken')
  assert.ok(fallbackCase, 'missing uu_dai_token with sdt must fall back to opening call case')
  assert.equal(fallbackCase.values.lyDoCanNguoi, 'Đến hạn gọi điện')

  // Step 5 (gui-token with token on real PSID) -> called Graph API with notification_messages_token
  assert.equal(patchOf('cs-token-live')?.trang_thai, 'da-gui')
  assert.equal(graphCalls.length, 1, 'Graph API must only be called for real numeric PSID, never sandbox')
  assert.deepEqual((graphCalls[0].body as { recipient?: unknown }).recipient, { notification_messages_token: 'nm_tok_123' })

  // Step 6 (in-24h sandbox sender) -> NEVER called Graph API, still logged tuong_tac_fb & marked da-gui
  assert.equal(patchOf('cs-sbx-in24')?.trang_thai, 'da-gui')
  assert.ok(loggedOut.some((m) => m.sender_id === 'sandbox_in24' && m.che_do === 'sandbox'))

  // Step 7 (held by consultant) -> marked tam-dung
  assert.equal(patchOf('cs-held')?.trang_thai, 'tam-dung')

  // Never uses deprecated 'viec' status anywhere
  assert.ok(stepPatches.every((p) => p.body.trang_thai !== 'viec'))
})

test('Task 7: khách đang trong lịch day-du nhắn lại → dừng lịch và lập hồ sơ (Khách đang chăm sóc nhắn lại); nhắn Dừng hoặc đang lịch 24h không lập hồ sơ', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const bpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  const started: Array<{ username: string; values: Record<string, unknown> }> = []
  const nurtureRows: ChamSocBuocRow[] = [
    { id: 'c-d1', sender_id: 'sandbox_daydu_1', buoc: 2, loai: 'uu-dai', tieu_de: 'Ưu đãi', noi_dung: 'N2', gui_luc: '2026-12-19T20:00:00Z', trang_thai: 'cho', ket_qua: '', nguoi_phu_trach: '' },
    { id: 'c-d2', sender_id: 'sandbox_daydu_1', buoc: 3, loai: 'goi-dien', tieu_de: 'Gọi điện', noi_dung: 'N3', gui_luc: '2026-12-20T00:00:00Z', trang_thai: 'cho', ket_qua: '', nguoi_phu_trach: '' },
    { id: 'c-stop', sender_id: 'sandbox_daydu_stop', buoc: 3, loai: 'goi-dien', tieu_de: 'Gọi điện', noi_dung: 'N3', gui_luc: '2026-12-20T00:00:00Z', trang_thai: 'cho', ket_qua: '', nguoi_phu_trach: '' },
    { id: 'c-24h', sender_id: 'sandbox_only24', buoc: 2, loai: 'uu-dai', tieu_de: 'Ưu đãi', noi_dung: 'N2', gui_luc: '2026-12-19T20:00:00Z', trang_thai: 'cho', ket_qua: '', nguoi_phu_trach: '' },
  ]

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, bat_cham_soc: true, che_do: 'sandbox', quy_trinh_khach: 'ghi-danh-hoc-vien', nguon_slug: 'chuong_trinh' }]
    }
    if (path.startsWith('/data/ngoai_chuong_trinh')) {
      return [{ ma_kh: 'KH-1', ten_khoa_hoc: 'IELTS 6.5', hoc_phi: 7_500_000, chi_nhanh: 'Quận 1 TP.HCM' }]
    }
    if (path.startsWith('/data/cham_soc_buoc')) {
      const m = /sender_id=eq\.([^&]+)/.exec(path)
      const sid = m ? decodeURIComponent(m[1]) : ''
      if (opts?.method === 'PATCH') {
        const patch = opts.body as Partial<ChamSocBuocRow>
        for (const r of nurtureRows) {
          if (r.sender_id === sid && (r.trang_thai === 'cho' || r.trang_thai === 'tam-dung')) {
            Object.assign(r, patch)
          }
        }
        return []
      }
      if (opts?.method === 'POST') {
        const items = opts.body as Array<Omit<ChamSocBuocRow, 'id'>>
        for (const it of items) nurtureRows.push({ id: `c-new-${nurtureRows.length + 1}`, ...it })
        return items
      }
      return nurtureRows.filter((r) => r.sender_id === sid && (r.trang_thai === 'cho' || r.trang_thai === 'tam-dung'))
    }
    if (path.startsWith('/data/hoi_thoai')) {
      const m = /sender_id=eq\.([^&]+)/.exec(path)
      const sid = m ? decodeURIComponent(m[1]) : ''
      return [{ sender_id: sid, ho_ten: 'Khách Chăm Sóc', san_pham: 'IELTS 6.5', chi_nhanh: 'Quận 1', tu_choi_cham_soc: false }]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (path.includes('process_instance_id=not.is.null')) return []
      if (opts?.method === 'POST' || opts?.method === 'PATCH') return [{ id: 'k-cs', ...(opts.body as Record<string, unknown>) }]
      return []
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
      const body = opts.body as { variables?: Array<{ name: string; value: unknown }> }
      const vm: Record<string, unknown> = {}
      for (const v of body.variables ?? []) vm[v.name] = v.value
      started.push({ username: String(vm.initiator ?? ''), values: vm })
      return { id: `pi-daydu-${started.length}` }
    }
    if (path === '/data/requests' && opts?.method === 'POST') return [opts.body]
    if (path === '/workflow/query/tasks') return { data: [] }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.lan', ['nhan-vien', 'tu-van-quan-1']),
    chat: (async () => ({ content: 'Chào bạn, trung tâm có lớp buổi tối thứ 2-4-6 tại Quận 1 TP.HCM ạ.' })) as never,
  })
  t.after(() => app.close())

  // 1) Customer in 'day-du' sends normal reply -> stops pending steps AND opens case ('Khách đang chăm sóc nhắn lại')
  const r1 = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/chat-thu',
    headers: { authorization: 'Bearer x' },
    payload: { senderId: 'sandbox_daydu_1', senderName: 'Khách Chăm Sóc', message: 'Tháng sau có lớp buổi tối không ạ?' },
  })
  assert.equal(r1.statusCode, 200, r1.body)
  assert.equal(r1.json().hoSoMoi, true)
  assert.ok(nurtureRows.filter((r) => r.sender_id === 'sandbox_daydu_1').every((r) => r.trang_thai === 'bo-qua'))
  assert.equal(started.length, 1)
  assert.equal(started[0].values.lyDoCanNguoi, 'Khách đang chăm sóc nhắn lại')

  // 2) Customer in 'day-du' replies "Không nhận nữa" -> stops pending steps, does NOT open case
  const r2 = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/chat-thu',
    headers: { authorization: 'Bearer x' },
    payload: { senderId: 'sandbox_daydu_stop', senderName: 'Khách Dừng', message: 'Không nhận nữa' },
  })
  assert.equal(r2.statusCode, 200, r2.body)
  assert.equal(r2.json().hoSoMoi, false)
  assert.equal(nurtureRows.find((r) => r.id === 'c-stop')?.trang_thai, 'bo-qua')
  assert.equal(started.length, 1)

  // 3) Customer in '24h' only replies -> stops pending steps, does NOT open case
  const r3 = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/chat-thu',
    headers: { authorization: 'Bearer x' },
    payload: { senderId: 'sandbox_only24', senderName: 'Khách 24h', message: 'Lớp buổi tối học mấy giờ?' },
  })
  assert.equal(r3.statusCode, 200, r3.body)
  assert.equal(r3.json().hoSoMoi, false)
  assert.equal(nurtureRows.find((r) => r.id === 'c-24h')?.trang_thai, 'bo-qua')
  assert.equal(started.length, 1)
})

test('Task 7: khách hỏi giá chưa có hồ sơ → tự tạo lịch 24h (không nhân đôi); câu không báo giá không tạo lịch', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const nurtureRows: ChamSocBuocRow[] = []
  let botReply = 'Khóa IELTS 6.5 học phí 7.500.000đ tại Quận 1 TP.HCM ạ.'

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, bat_cham_soc: true, che_do: 'sandbox', quy_trinh_khach: 'ghi-danh-hoc-vien', nguon_slug: 'chuong_trinh' }]
    }
    if (path.startsWith('/data/ngoai_chuong_trinh')) {
      return [{ ma_kh: 'KH-1', ten_khoa_hoc: 'IELTS 6.5', hoc_phi: 7_500_000, chi_nhanh: 'Quận 1 TP.HCM' }]
    }
    if (path.startsWith('/data/cham_soc_buoc')) {
      const m = /sender_id=eq\.([^&]+)/.exec(path)
      const sid = m ? decodeURIComponent(m[1]) : ''
      if (opts?.method === 'POST') {
        const items = opts.body as Array<Omit<ChamSocBuocRow, 'id'>>
        for (const it of items) nurtureRows.push({ id: `c-q-${nurtureRows.length + 1}`, ...it })
        return items
      }
      if (opts?.method === 'PATCH') {
        const patch = opts.body as Partial<ChamSocBuocRow>
        for (const r of nurtureRows) {
          if (r.sender_id === sid && (r.trang_thai === 'cho' || r.trang_thai === 'tam-dung')) Object.assign(r, patch)
        }
        return []
      }
      return nurtureRows.filter((r) => r.sender_id === sid && (r.trang_thai === 'cho' || r.trang_thai === 'tam-dung'))
    }
    if (path.startsWith('/data/hoi_thoai')) {
      const m = /sender_id=eq\.([^&]+)/.exec(path)
      const sid = m ? decodeURIComponent(m[1]) : ''
      return [{ sender_id: sid, ho_ten: 'Khách Hỏi Giá', san_pham: 'IELTS 6.5', tu_choi_cham_soc: false }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.lan', ['nhan-vien', 'tu-van-quan-1']),
    chat: (async () => ({ content: botReply })) as never,
  })
  t.after(() => app.close())

  // 1) Bot replies with price -> creates 2-step '24h' schedule
  const rQuote = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/chat-thu',
    headers: { authorization: 'Bearer x' },
    payload: { senderId: 'sandbox_quote_1', senderName: 'Khách Hỏi Giá', message: 'Học phí IELTS 6.5 bao nhiêu vậy?' },
  })
  assert.equal(rQuote.statusCode, 200, rQuote.body)
  assert.equal(rQuote.json().hoSoMoi, false)
  const activeQuote = nurtureRows.filter((r) => r.sender_id === 'sandbox_quote_1' && r.trang_thai === 'cho')
  assert.equal(activeQuote.length, 2)
  assert.deepEqual(activeQuote.map((r) => ({ buoc: r.buoc, loai: r.loai })), [
    { buoc: 1, loai: 'messenger' },
    { buoc: 2, loai: 'uu-dai' },
  ])

  // 2) Calling sauBot again while 'cho' steps exist does NOT duplicate
  await sauBot(makeDeps({ gw: fakeGw as unknown as GwFn }), {
    senderId: 'sandbox_quote_1',
    hoTen: 'Khách Hỏi Giá',
    tinNhan: 'Học phí bao nhiêu?',
    traLoi: 'Khóa IELTS 6.5 học phí 7.500.000đ ạ.',
    sdt: '',
    sanPham: 'IELTS 6.5',
    chiNhanh: 'Quận 1 TP.HCM',
    baiId: null,
    biChan: false,
    lyDoChan: '',
    nguonKenh: 'sandbox-chat',
  })
  const stillTwo = nurtureRows.filter((r) => r.sender_id === 'sandbox_quote_1' && r.trang_thai === 'cho')
  assert.equal(stillTwo.length, 2)

  // 3) Bot reply WITHOUT price or % -> does NOT create '24h' schedule
  botReply = 'Trung tâm mở cửa từ 8 giờ sáng đến 9 giờ tối tại Quận 1 TP.HCM ạ.'
  const rNoQuote = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/chat-thu',
    headers: { authorization: 'Bearer x' },
    payload: { senderId: 'sandbox_noquote_1', senderName: 'Khách Hỏi Giờ', message: 'Trung tâm mở cửa mấy giờ?' },
  })
  assert.equal(rNoQuote.statusCode, 200, rNoQuote.body)
  assert.equal(nurtureRows.filter((r) => r.sender_id === 'sandbox_noquote_1').length, 0)
})

test('Task 7: POST /viec/:taskId/da-quyet với chamSoc=co + tu-choi tạo đúng lịch day-du 5 bước thay thế lịch cũ', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  const createdBatches: Array<Array<Omit<ChamSocBuocRow, 'id'>>> = []
  let cancelledCount = 0

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, bat_cham_soc: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path === '/workflow/history/historic-task-instances/t-dq-full') {
      return { id: 't-dq-full', processInstanceId: 'pi-dq-full', assignee: 'nv.lan', processDefinitionId: 'ghi-danh-hoc-vien:2:def2', endTime: '2026-12-18T11:00:00Z' }
    }
    if (path.startsWith('/workflow/history/historic-variable-instances?processInstanceId=pi-dq-full')) {
      return {
        data: [
          { variable: { name: 'senderId', value: 'sandbox_dq_full' } },
          { variable: { name: 'decision', value: 'tu-choi' } },
          { variable: { name: 'hoTenKhach', value: 'Phạm Minh' } },
          { variable: { name: 'sanPham', value: 'IELTS 6.5' } },
        ],
      }
    }
    if (path.startsWith('/data/hoi_thoai')) {
      return [{ sender_id: 'sandbox_dq_full', ho_ten: 'Phạm Minh', san_pham: 'IELTS 6.5', tu_choi_cham_soc: false }]
    }
    if (path === '/data/cham_soc_buoc' && opts?.method === 'POST') {
      createdBatches.push(opts.body as Array<Omit<ChamSocBuocRow, 'id'>>)
      return opts.body
    }
    if (path.startsWith('/data/cham_soc_buoc?') && opts?.method === 'PATCH') {
      cancelledCount++
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.lan', ['nhan-vien', 'tu-van-quan-1']),
  })
  t.after(() => app.close())

  const res = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/t-dq-full/da-quyet',
    headers: { authorization: 'Bearer x' },
    payload: { chamSoc: 'co' },
  })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(cancelledCount, 1, 'old nurture schedule must be replaced cleanly')
  assert.equal(createdBatches.length, 1)
  assert.deepEqual(
    createdBatches[0].map((s) => ({ buoc: s.buoc, loai: s.loai })),
    [
      { buoc: 2, loai: 'uu-dai' },
      { buoc: 3, loai: 'goi-dien' },
      { buoc: 4, loai: 'uu-dai' },
      { buoc: 5, loai: 'uu-dai' },
      { buoc: 6, loai: 'uu-dai' },
    ],
  )
})

// ---------------- Task 7 Review Fix Round 1 Regression Tests ----------------

test('Task 7 fix 1: khách quay lại sau hồ sơ cũ đã chốt (da-chot) vẫn nhận bước chăm sóc 24h (da-gui); PATCH /khach/:id chốt/ngừng dừng lịch chăm sóc', async (t) => {
  xoaToanBoCacheGiu()
  const now = Date.parse('2026-12-20T10:00:00Z')
  const stepPatches: Array<{ id: string; body: Record<string, unknown> }> = []
  const loggedOut: Array<Record<string, unknown>> = []

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, bat_cham_soc: true, che_do: 'sandbox', quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?trang_thai=eq.cho')) {
      return [{
        id: 'cs-returning-24h',
        sender_id: 'sandbox_ret_closed',
        buoc: 1,
        loai: 'messenger',
        tieu_de: 'Nhắc nhẹ',
        noi_dung: 'Chào bạn, khóa IELTS mới đang mở đăng ký ạ!',
        gui_luc: '2026-12-20T09:50:00Z',
        trang_thai: 'cho',
        ket_qua: '',
        nguoi_phu_trach: '',
      }]
    }
    if (path.startsWith('/data/cham_soc_buoc?id=eq.cs-returning-24h') && !opts?.method) {
      return [{ id: 'cs-returning-24h', trang_thai: 'cho' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?id=eq.') && opts?.method === 'PATCH') {
      const m = /id=eq\.([^&]+)/.exec(path)
      stepPatches.push({ id: m ? decodeURIComponent(m[1]) : '', body: opts.body as Record<string, unknown> })
      return []
    }
    if (path === '/data/tuong_tac_fb' && opts?.method === 'POST') {
      loggedOut.push(opts.body as Record<string, unknown>)
      return []
    }
    if (path.startsWith('/data/hoi_thoai?sender_id=eq.sandbox_ret_closed')) {
      return [{
        sender_id: 'sandbox_ret_closed',
        ho_ten: 'Khách Quay Lại',
        san_pham: 'IELTS 7.0',
        khach_nhan_cuoi: '2026-12-20T06:00:00Z', // 4h ago -> inside 24h window
        dong_y_uu_dai: false,
        uu_dai_token: '',
        tu_choi_cham_soc: false,
      }]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.sandbox_ret_closed')) {
      if (path.includes('process_instance_id=not.is.null')) {
        return [{ id: 'k-old-closed', sender_id: 'sandbox_ret_closed', process_instance_id: 'pi-old-closed' }]
      }
      return [{ id: 'k-old-closed', sender_id: 'sandbox_ret_closed', sdt: '0901234567', giai_doan: 'da-chot', ho_ten: 'Khách Quay Lại', san_pham: 'IELTS 6.5', chi_nhanh: 'Quận 1', bai_id: null }]
    }
    if (path === '/workflow/runtime/process-instances/pi-old-closed') {
      throw new HttpError(404, 'Ended')
    }
    if (path === '/workflow/query/tasks') return { data: [] }
    return []
  }

  await chayWorkerKenhKhach(makeDeps({ gw, now: () => now }))

  const patch = stepPatches.find((p) => p.id === 'cs-returning-24h')?.body
  assert.equal(patch?.trang_thai, 'da-gui', 'returning customer after previous da-chot must receive new 24h step, not bo-qua')
  assert.ok(loggedOut.some((m) => m.sender_id === 'sandbox_ret_closed'))

  // Also verify PATCH /api/truyen-thong/khach/:id stops active nurture when giaiDoan becomes da-chot / ngung
  xoaCacheNhomTuVan()
  let nurtureStoppedByPatch = 0
  const fakeGwApp = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/khach_tu_kenh?id=eq.33333333-4444-5555-6666-777777777777') && (!opts?.method || opts.method === 'GET')) {
      return [{ id: '33333333-4444-5555-6666-777777777777', sender_id: 'sandbox_patch_stop', process_instance_id: null }]
    }
    if (path.startsWith('/data/khach_tu_kenh?id=eq.33333333-4444-5555-6666-777777777777') && opts?.method === 'PATCH') {
      return [{ id: '33333333-4444-5555-6666-777777777777', sender_id: 'sandbox_patch_stop', ...(opts.body as Record<string, unknown>) }]
    }
    if (path.startsWith('/data/cham_soc_buoc?sender_id=eq.sandbox_patch_stop') && opts?.method === 'PATCH') {
      nurtureStoppedByPatch++
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGwApp,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.lan', ['nhan-vien', 'tu-van-quan-1']),
  })
  t.after(() => app.close())

  const patchRes = await app.inject({
    method: 'PATCH',
    url: '/api/truyen-thong/khach/33333333-4444-5555-6666-777777777777',
    headers: { authorization: 'Bearer x' },
    payload: { giaiDoan: 'da-chot' },
  })
  assert.equal(patchRes.statusCode, 200, patchRes.body)
  assert.equal(nurtureStoppedByPatch, 1, 'PATCH /khach/:id with da-chot must stop active nurture')
})

test('Task 7 fix 2: Flowable lỗi 500 tạm thời (nguoiGiu="?") không đánh dấu tam-dung, giữ bước ở cho để thử lại lượt sau', async () => {
  xoaToanBoCacheGiu()
  const now = Date.parse('2026-12-20T10:00:00Z')
  const stepPatches: Array<{ id: string; body: Record<string, unknown> }> = []
  let warnCount = 0

  const gw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, bat_cham_soc: true, che_do: 'sandbox', quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?trang_thai=eq.cho')) {
      return [
        {
          id: 'cs-flowable-500',
          sender_id: 'sandbox_flw_down',
          buoc: 1,
          loai: 'messenger',
          tieu_de: 'Nhắc nhẹ',
          noi_dung: 'Nhắc nhẹ',
          gui_luc: '2026-12-20T09:50:00Z',
          trang_thai: 'cho',
          ket_qua: '',
          nguoi_phu_trach: '',
        },
        {
          id: 'cs-still-ok',
          sender_id: 'sandbox_healthy',
          buoc: 1,
          loai: 'messenger',
          tieu_de: 'Nhắc nhẹ',
          noi_dung: 'Nhắc nhẹ khách khỏe',
          gui_luc: '2026-12-20T09:55:00Z',
          trang_thai: 'cho',
          ket_qua: '',
          nguoi_phu_trach: '',
        },
      ]
    }
    if (path.startsWith('/data/cham_soc_buoc?id=eq.') && !opts?.method) {
      const m = /id=eq\.([^&]+)/.exec(path)
      const id = m ? decodeURIComponent(m[1]) : ''
      return [{ id, trang_thai: 'cho' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?id=eq.') && opts?.method === 'PATCH') {
      const m = /id=eq\.([^&]+)/.exec(path)
      stepPatches.push({ id: m ? decodeURIComponent(m[1]) : '', body: opts.body as Record<string, unknown> })
      return []
    }
    if (path.startsWith('/data/hoi_thoai?sender_id=eq.sandbox_flw_down')) {
      return [{ sender_id: 'sandbox_flw_down', khach_nhan_cuoi: '2026-12-20T06:00:00Z', dong_y_uu_dai: false, tu_choi_cham_soc: false }]
    }
    if (path.startsWith('/data/hoi_thoai?sender_id=eq.sandbox_healthy')) {
      return [{ sender_id: 'sandbox_healthy', khach_nhan_cuoi: '2026-12-20T06:00:00Z', dong_y_uu_dai: false, tu_choi_cham_soc: false }]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.sandbox_flw_down') && path.includes('process_instance_id=not.is.null')) {
      return [{ id: 'k-flw', sender_id: 'sandbox_flw_down', process_instance_id: 'pi-flw-500' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-flw-500') {
      throw new HttpError(500, 'Flowable temporary 500')
    }
    if (path === '/workflow/query/tasks') return { data: [] }
    return []
  }

  await chayWorkerKenhKhach(makeDeps({
    gw,
    now: () => now,
    log: { info() {}, warn() { warnCount++ }, error() {} },
  }))

  assert.equal(
    stepPatches.find((p) => p.id === 'cs-flowable-500'),
    undefined,
    'transient Flowable failure (nguoiGiu="?") must NOT patch cham_soc_buoc so step stays cho for retry',
  )
  assert.ok(warnCount >= 1, 'must log warning when deferring due to Flowable outage')
  assert.equal(stepPatches.find((p) => p.id === 'cs-still-ok')?.body.trang_thai, 'da-gui')
})

test('Task 7 minor: POST /viec/:taskId/da-quyet thiếu decision trong Flowable fail-safe dừng lịch chăm sóc dù chamSoc=co', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()
  let created = 0
  let stopped = 0

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, bat_cham_soc: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path === '/workflow/history/historic-task-instances/t-dq-missing-dec') {
      return { id: 't-dq-missing-dec', processInstanceId: 'pi-dq-missing', assignee: 'nv.lan', processDefinitionId: 'ghi-danh-hoc-vien:2:def2', endTime: '2026-12-18T11:00:00Z' }
    }
    if (path.startsWith('/workflow/history/historic-variable-instances?processInstanceId=pi-dq-missing')) {
      return {
        data: [
          { variable: { name: 'senderId', value: 'sandbox_dq_missing' } },
          // decision intentionally absent!
        ],
      }
    }
    if (path === '/data/cham_soc_buoc' && opts?.method === 'POST') {
      created++
      return []
    }
    if (path.startsWith('/data/cham_soc_buoc?') && opts?.method === 'PATCH') {
      stopped++
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.lan', ['nhan-vien', 'tu-van-quan-1']),
  })
  t.after(() => app.close())

  const res = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/viec/t-dq-missing-dec/da-quyet',
    headers: { authorization: 'Bearer x' },
    payload: { chamSoc: 'co' },
  })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(created, 0, 'missing Flowable decision must NOT start day-du nurture')
  assert.equal(stopped, 1, 'missing Flowable decision must fail-safe to stopping nurture')
})

test('GET /api/truyen-thong/kpi trả thêm batKenhKhach, khachMoi7Ngay, choNguoi, biChan7Ngay (đếm chieu=ra không nhân đôi, ngắn mạch khi tắt)', async (t) => {
  let batKenh = true
  let failFlowable = false
  const taskQueries: Array<Record<string, unknown>> = []
  const blockedQueries: string[] = []
  const leads7dQueries: string[] = []

  const blockedRows = [
    // Paired blocked Messenger turn: luong-khach writes canh_bao on both vao and ra rows -> must count once!
    { chieu: 'vao', canh_bao: [{ loai: 'gia-sai', giaTri: '50%', lyDo: 'Ngoài bảng giá' }] },
    { chieu: 'ra', canh_bao: [{ loai: 'gia-sai', giaTri: '50%', lyDo: 'Ngoài bảng giá' }] },
    { chieu: 'ra', canh_bao: [] },
    { chieu: 'ra', canh_bao: null },
    { chieu: 'ra', canh_bao: [{ loai: 'tu-cam', giaTri: 'cam kết 100%', lyDo: 'Từ cấm' }] },
  ]

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: batKenh, quy_trinh_khach: 'ghi-danh-hoc-vien' }]
    }
    if (path.startsWith('/data/bai_truyen_thong')) {
      return [{ trang_thai: 'da-dang', kiem_soat: { soLoiDaChan: 1 } }]
    }
    if (path.startsWith('/data/tuong_tac_fb') && path.includes('select=canh_bao')) {
      blockedQueries.push(path)
      return path.includes('chieu=eq.ra')
        ? blockedRows.filter((r) => r.chieu === 'ra').map(({ canh_bao }) => ({ canh_bao }))
        : blockedRows.map(({ canh_bao }) => ({ canh_bao }))
    }
    if (path.startsWith('/data/tuong_tac_fb')) {
      return [
        { loai: 'binh-luan', chieu: 'vao', kiem_soat_ok: true },
        { loai: 'messenger', chieu: 'ra', kiem_soat_ok: false },
      ]
    }
    if (path.startsWith('/data/khach_tu_kenh') && path.includes('select=id&')) {
      leads7dQueries.push(path)
      return [{ id: 'k1' }, { id: 'k2' }, { id: 'k3' }]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      return [
        { id: 'k1', sdt: '0901234567', process_instance_id: 'pi-1' },
        { id: 'k2', sdt: '', process_instance_id: null },
      ]
    }
    if (path === '/workflow/query/tasks' && opts?.method === 'POST') {
      taskQueries.push(opts.body as Record<string, unknown>)
      if (failFlowable) throw new Error('Flowable down')
      return { total: 4, data: [{ id: 't1' }, { id: 't2' }] }
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('gd', ['ban-giam-doc']),
  })
  t.after(() => app.close())

  // 1) Enabled + Flowable healthy: chieu=eq.ra avoids double-counting paired vao+ra turn
  const res1 = await app.inject({ method: 'GET', url: '/api/truyen-thong/kpi?days=30', headers: { authorization: 'Bearer x' } })
  assert.equal(res1.statusCode, 200, res1.body)
  const body1 = res1.json()
  assert.equal(body1.batKenhKhach, true)
  assert.equal(body1.khachMoi7Ngay, 3)
  assert.equal(body1.choNguoi, 4)
  assert.equal(body1.biChan7Ngay, 2)
  assert.match(blockedQueries[0] ?? '', /chieu=eq\.ra/)
  assert.equal(body1.baiDaDang, 1)
  assert.equal(body1.khachTuFacebook, 1)
  assert.equal(body1.loiQuyCheDaChan, 2)
  assert.deepEqual(taskQueries[0], {
    processDefinitionKey: 'ghi-danh-hoc-vien',
    unassigned: true,
    withoutCategory: true,
    size: 100,
  })

  // 2) Flowable fails -> choNguoi falls back to 0 cleanly
  failFlowable = true
  const res2 = await app.inject({ method: 'GET', url: '/api/truyen-thong/kpi?days=30', headers: { authorization: 'Bearer x' } })
  assert.equal(res2.statusCode, 200, res2.body)
  assert.equal(res2.json().choNguoi, 0)

  // 3) Module disabled -> batKenhKhach=false, short-circuits 7d & Flowable queries
  failFlowable = false
  batKenh = false
  const blockedBefore = blockedQueries.length
  const leads7dBefore = leads7dQueries.length
  const tasksBefore = taskQueries.length
  const res3 = await app.inject({ method: 'GET', url: '/api/truyen-thong/kpi?days=30', headers: { authorization: 'Bearer x' } })
  assert.equal(res3.statusCode, 200, res3.body)
  const body3 = res3.json()
  assert.equal(body3.batKenhKhach, false)
  assert.equal(body3.khachMoi7Ngay, 0)
  assert.equal(body3.choNguoi, 0)
  assert.equal(body3.biChan7Ngay, 0)
  assert.equal(blockedQueries.length, blockedBefore)
  assert.equal(leads7dQueries.length, leads7dBefore)
  assert.equal(taskQueries.length, tasksBefore)
})

test('Task 10 fix: PATCH /api/truyen-thong/khach/:id enforces bat_kenh_khach, group/holder authorization, and SĐT validation', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()

  const LEAD_ID = '44444444-5555-6666-7777-888888888888'
  let batKenh = true
  let leadExists = true
  let openCase = true
  let caseHolder = 'nv.linh'
  let caseGroup = 'tu-van-quan-1'
  let activeUser = user('nv.linh', ['nhan-vien', 'tu-van-quan-1'])
  const patchedPayloads: Array<Record<string, unknown>> = []

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: batKenh,
        quy_trinh_khach: 'ghi-danh-hoc-vien',
        nhom_tiep_khach: 'tu-van-tuyen-sinh',
      }]
    }
    if (path.startsWith('/workflow/repository/process-definitions?key=ghi-danh-hoc-vien')) {
      return { data: [{ id: 'ghi-danh-hoc-vien:1:def1', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A1%3Adef1/resourcedata') {
      return readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?key=')) {
      return { data: [{ deploymentId: 'dep1', resourceName: 'ghi-danh-hoc-vien.chia-khach.dmn' }] }
    }
    if (path === '/workflow-dmn/dmn-repository/deployments/dep1/resourcedata/ghi-danh-hoc-vien.chia-khach.dmn') {
      return readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.chia-khach.dmn', 'utf8')
    }
    if (path.startsWith(`/data/khach_tu_kenh?id=eq.${LEAD_ID}`) && (!opts?.method || opts.method === 'GET')) {
      return leadExists
        ? [{ id: LEAD_ID, sender_id: 'sb_sdt_1', ho_ten: 'Hoàng Thành', sdt: '', process_instance_id: openCase ? 'pi-sdt-1' : null }]
        : []
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.sb_sdt_1')) {
      return openCase
        ? [{ id: LEAD_ID, sender_id: 'sb_sdt_1', ho_ten: 'Hoàng Thành', sdt: '', process_instance_id: 'pi-sdt-1' }]
        : []
    }
    if (path === '/workflow/runtime/process-instances/pi-sdt-1') {
      if (!openCase) throw new HttpError(404, 'not found')
      return { id: 'pi-sdt-1', ended: false }
    }
    if (path === '/workflow/query/tasks') {
      return { data: openCase ? [{ id: 'task-sdt-1', assignee: caseHolder || null }] : [] }
    }
    if (path === '/workflow/runtime/tasks/task-sdt-1/identitylinks') {
      return [{ type: 'candidate', group: caseGroup }]
    }
    if (path.startsWith(`/data/khach_tu_kenh?id=eq.${LEAD_ID}`) && opts?.method === 'PATCH') {
      const b = opts.body as Record<string, unknown>
      patchedPayloads.push(b)
      return [{ id: LEAD_ID, sender_id: 'sb_sdt_1', ho_ten: 'Hoàng Thành', ...b }]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => activeUser,
  })
  t.after(() => app.close())

  // 1) Disabled module -> 403
  batKenh = false
  const resOff = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '0909123456' },
  })
  assert.equal(resOff.statusCode, 403, resOff.body)
  batKenh = true

  // 2) Missing lead -> 404
  leadExists = false
  const res404 = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '0909123456' },
  })
  assert.equal(res404.statusCode, 404, res404.body)
  leadExists = true

  // 3) Non-consultant role -> 403 (both with open case and without open case)
  activeUser = user('nv.other', ['nhan-vien'])
  const resNonConsult = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '0909123456' },
  })
  assert.equal(resNonConsult.statusCode, 403, resNonConsult.body)

  openCase = false
  const resNonConsultNoCase = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '0909123456' },
  })
  assert.equal(resNonConsultNoCase.statusCode, 403, resNonConsultNoCase.body)
  openCase = true

  // 4) Different-branch consultant -> 403
  activeUser = user('nv.bt', ['nhan-vien', 'tu-van-tuyen-sinh'])
  caseGroup = 'tu-van-quan-1'
  caseHolder = ''
  const resDiffBranch = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '0909123456' },
  })
  assert.equal(resDiffBranch.statusCode, 403, resDiffBranch.body)

  // 5) Same-branch consultant who is NOT the current holder -> 403
  activeUser = user('nv.khac', ['nhan-vien', 'tu-van-quan-1'])
  caseHolder = 'nv.linh'
  const resNotHolder = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '0909123456' },
  })
  assert.equal(resNotHolder.statusCode, 403, resNotHolder.body)

  // 6) Holder sends invalid SĐT -> 400
  activeUser = user('nv.linh', ['nhan-vien', 'tu-van-quan-1'])
  for (const badSdt of ['abc', '12345', '0909-abc-123', '+84 12345678901234567890']) {
    const resBad = await app.inject({
      method: 'PATCH',
      url: `/api/truyen-thong/khach/${LEAD_ID}`,
      headers: { authorization: 'Bearer x' },
      payload: { sdt: badSdt },
    })
    assert.equal(resBad.statusCode, 400, `expected 400 for "${badSdt}", got ${resBad.statusCode}: ${resBad.body}`)
  }

  // 7) Holder sends valid SĐT -> 200 and saves trimmed value; empty string clears SĐT -> 200
  const resOk = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: ' +84 909-123-456 ' },
  })
  assert.equal(resOk.statusCode, 200, resOk.body)
  assert.equal(patchedPayloads.at(-1)?.sdt, '+84 909-123-456')

  const resClear = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '   ' },
  })
  assert.equal(resClear.statusCode, 200, resClear.body)
  assert.equal(patchedPayloads.at(-1)?.sdt, '')

  // 8) Manager allowed even when another consultant holds the case -> 200
  activeUser = user('gd', ['ban-giam-doc'])
  const resMgr = await app.inject({
    method: 'PATCH',
    url: `/api/truyen-thong/khach/${LEAD_ID}`,
    headers: { authorization: 'Bearer x' },
    payload: { sdt: '0912 345 678' },
  })
  assert.equal(resMgr.statusCode, 200, resMgr.body)
  assert.equal(patchedPayloads.at(-1)?.sdt, '0912 345 678')
})

test('Final review guards: /khach, /bam-duoi, /theo-sender/:sid/bot (hoSo=null), /phan-hoi-thu-cong (hoSo=null), and missing procKey fail closed', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()

  const LEAD_ID = '44444444-5555-6666-7777-888888888888'
  const BAI_ID = '55555555-6666-7777-8888-999999999999'
  let batKenh = false
  let activeUser = user('nv.kho', ['nhan-vien'])
  let openCaseMode: 'none' | 'held-other' | 'held-self' | 'other-group' | 'error' = 'none'
  let sentFollowUps = 0
  let unclaimedTask = false

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: batKenh,
        quy_trinh_khach: 'ghi-danh-hoc-vien',
        nhom_tiep_khach: 'tu-van-quan-1',
      }]
    }
    if (path.startsWith(`/data/bai_truyen_thong?id=eq.${BAI_ID}`)) {
      return [{ id: BAI_ID, che_do: 'sandbox', san_pham_snapshot: [] }]
    }
    if (path.startsWith(`/data/khach_tu_kenh?id=eq.${LEAD_ID}`)) {
      if (opts?.method === 'PATCH') {
        sentFollowUps += 1
        return [{ id: LEAD_ID, sender_id: 's-lead-1', ho_ten: 'Khách A', san_pham: 'IELTS' }]
      }
      return [{ id: LEAD_ID, sender_id: 's-lead-1', ho_ten: 'Khách A', san_pham: 'IELTS', so_lan_bam_duoi: 0 }]
    }
    if (path.startsWith('/data/khach_tu_kenh?order=')) {
      return [{ id: LEAD_ID, sender_id: 's-lead-1', ho_ten: 'Khách A', san_pham: 'IELTS', giai_doan: 'da-bao-gia' }]
    }
    if (path.startsWith('/data/khach_tu_kenh?sender_id=eq.s-lead-1&process_instance_id=not.is.null')) {
      if (openCaseMode === 'error') throw new HttpError(503, 'PostgREST unavailable')
      if (openCaseMode === 'none') return []
      return [{ id: LEAD_ID, sender_id: 's-lead-1', process_instance_id: 'pi-lead-1' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-lead-1') return { id: 'pi-lead-1' }
    if (path === '/workflow/query/tasks') {
      const assignee = openCaseMode === 'held-other' ? 'nv.linh' : (openCaseMode === 'held-self' ? activeUser.username : null)
      return { data: [{ id: 'task-lead-1', assignee }] }
    }
    if (path === '/workflow/runtime/tasks/task-lead-1/identitylinks') {
      return [{ type: 'candidate', group: openCaseMode === 'other-group' ? 'tu-van-ha-noi' : 'tu-van-quan-1' }]
    }
    if (path === '/workflow/runtime/tasks/task-lead-1' && opts?.method === 'POST') {
      if ((opts.body as { assignee?: unknown })?.assignee === null) unclaimedTask = true
      return null
    }
    // Missing processDefinitionId -> keyOf() returns null -> must fail closed with 400
    if (path === '/workflow/runtime/tasks/task-no-def') {
      return { id: 'task-no-def', processInstanceId: 'pi-no-def', processDefinitionId: 'bare-uuid-without-colon', assignee: activeUser.username }
    }
    if (path === '/workflow/history/historic-task-instances/task-hist-no-def') {
      return { id: 'task-hist-no-def', processInstanceId: 'pi-no-def', assignee: activeUser.username, endTime: '2026-12-20T00:00:00Z' }
    }
    if (path.startsWith('/data/tuong_tac_fb') && opts?.method === 'POST') return []
    if (path.startsWith('/data/khach_tu_kenh') && (opts?.method === 'POST' || opts?.method === 'PATCH')) return []
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => activeUser,
  })
  t.after(() => app.close())

  // 1) Module OFF -> GET /khach and POST /khach/:id/bam-duoi rejected with 403
  activeUser = user('gd', ['ban-giam-doc'])
  assert.equal((await app.inject({ method: 'GET', url: '/api/truyen-thong/khach', headers: { authorization: 'Bearer x' } })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: `/api/truyen-thong/khach/${LEAD_ID}/bam-duoi`, headers: { authorization: 'Bearer x' }, payload: { noiDungTuyChinh: 'Xin chào' },
  })).statusCode, 403)

  // 2) Module ON: non-consultant outsider -> 403 on GET /khach, POST /bam-duoi, PATCH /theo-sender/:sid/bot (hoSo=null), POST /phan-hoi-thu-cong (hoSo=null)
  batKenh = true
  openCaseMode = 'none'
  activeUser = user('nv.kho', ['nhan-vien'])
  assert.equal((await app.inject({ method: 'GET', url: '/api/truyen-thong/khach', headers: { authorization: 'Bearer x' } })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: `/api/truyen-thong/khach/${LEAD_ID}/bam-duoi`, headers: { authorization: 'Bearer x' }, payload: { noiDungTuyChinh: 'Xin chào' },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'PATCH', url: '/api/truyen-thong/khach/theo-sender/s-no-case/bot', headers: { authorization: 'Bearer x' }, payload: { botTamDung: true },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: `/api/truyen-thong/bai/${BAI_ID}/phan-hoi-thu-cong`,
    headers: { authorization: 'Bearer x' }, payload: { loai: 'messenger', senderId: 's-no-case', noiDung: 'Chào', tamDungBot: true },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: `/api/truyen-thong/bai/${BAI_ID}/phan-hoi-thu-cong`,
    headers: { authorization: 'Bearer x' }, payload: { loai: 'binh-luan', commentId: 'sbx_c1', noiDung: 'Chào' },
  })).statusCode, 403)

  // 3) Consultant can read GET /khach; POST /bam-duoi enforces open-case group, active holder (409), and fail-closed on timHoSoMo error
  activeUser = user('nv.q1', ['nhan-vien', 'tu-van-quan-1'])
  assert.equal((await app.inject({ method: 'GET', url: '/api/truyen-thong/khach', headers: { authorization: 'Bearer x' } })).statusCode, 200)

  openCaseMode = 'other-group'
  assert.equal((await app.inject({
    method: 'POST', url: `/api/truyen-thong/khach/${LEAD_ID}/bam-duoi`, headers: { authorization: 'Bearer x' }, payload: { noiDungTuyChinh: 'Chào bạn' },
  })).statusCode, 403)

  openCaseMode = 'held-other'
  assert.equal((await app.inject({
    method: 'POST', url: `/api/truyen-thong/khach/${LEAD_ID}/bam-duoi`, headers: { authorization: 'Bearer x' }, payload: { noiDungTuyChinh: 'Chào bạn' },
  })).statusCode, 409)

  // Even manager gets 409 on /bam-duoi when another consultant actively holds the case
  activeUser = user('gd', ['ban-giam-doc'])
  assert.equal((await app.inject({
    method: 'POST', url: `/api/truyen-thong/khach/${LEAD_ID}/bam-duoi`, headers: { authorization: 'Bearer x' }, payload: { noiDungTuyChinh: 'Chào bạn' },
  })).statusCode, 409)

  // timHoSoMo error fails closed (503) without sending follow-up
  openCaseMode = 'error'
  activeUser = user('nv.q1', ['nhan-vien', 'tu-van-quan-1'])
  const errRes = await app.inject({
    method: 'POST', url: `/api/truyen-thong/khach/${LEAD_ID}/bam-duoi`, headers: { authorization: 'Bearer x' }, payload: { noiDungTuyChinh: 'Chào bạn' },
  })
  assert.equal(errRes.statusCode, 503)
  assert.equal(sentFollowUps, 0)

  // Active holder succeeds on /bam-duoi -> 200
  openCaseMode = 'held-self'
  const okFollow = await app.inject({
    method: 'POST', url: `/api/truyen-thong/khach/${LEAD_ID}/bam-duoi`, headers: { authorization: 'Bearer x' }, payload: { noiDungTuyChinh: 'Chào bạn ạ' },
  })
  assert.equal(okFollow.statusCode, 200, okFollow.body)
  assert.equal(sentFollowUps, 1)

  // Manager can unclaim via PATCH /theo-sender/:sid/bot with botTamDung=false (laQuanLy)
  openCaseMode = 'held-other'
  activeUser = user('gd', ['ban-giam-doc'])
  const unclaimRes = await app.inject({
    method: 'PATCH', url: '/api/truyen-thong/khach/theo-sender/s-lead-1/bot', headers: { authorization: 'Bearer x' }, payload: { botTamDung: false },
  })
  assert.equal(unclaimRes.statusCode, 200, unclaimRes.body)
  assert.equal(unclaimedTask, true)

  // 4) routes-kenh-khach: missing/unparseable procKey fails closed with 400 on readIntakeTask and /da-quyet
  activeUser = user('nv.q1', ['nhan-vien', 'tu-van-quan-1'])
  const noDefGui = await app.inject({
    method: 'POST', url: '/api/truyen-thong/viec/task-no-def/gui',
    headers: { authorization: 'Bearer x' }, payload: { noiDung: 'Xin chào' },
  })
  assert.equal(noDefGui.statusCode, 400, noDefGui.body)

  const noDefDaQuyet = await app.inject({
    method: 'POST', url: '/api/truyen-thong/viec/task-hist-no-def/da-quyet',
    headers: { authorization: 'Bearer x' }, payload: { chamSoc: 'khong' },
  })
  assert.equal(noDefDaQuyet.statusCode, 400, noDefDaQuyet.body)
})

test('GET /api/truyen-thong/hoi-thoai returns danhSachTuVan from intake groups enriched with full names from ns_can_bo', async (t) => {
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
    if (path.startsWith('/data/ns_can_bo')) {
      return [
        { ma_cb: 'nv.tuvanq1', ho_ten: 'Nguyễn Thảo Vy' },
        { ma_cb: 'nv.tuvanbt', ho_ten: 'Trần Minh Quân' },
        { ma_cb: 'nv.tuvansinh', ho_ten: 'Võ Khánh Linh' },
      ]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const fakeIdp = (async (path: string) => {
    if (path.startsWith('/roles/tu-van-quan-1/users')) {
      return {
        status: 200,
        body: [
          { username: 'nv.tuvanq1', firstName: 'Thảo Vy', lastName: 'Nguyễn', enabled: true },
          { username: TRO_LY, firstName: 'Trợ lý', lastName: '', enabled: true },
          { username: 'service-account-placetflow-bff', enabled: true },
        ],
        headers: new Headers(),
      }
    }
    if (path.startsWith('/roles/tu-van-binh-thanh/users')) {
      return {
        status: 200,
        body: [{ username: 'nv.tuvanbt', firstName: 'Minh Quân', lastName: 'Trần', enabled: true }],
        headers: new Headers(),
      }
    }
    if (path.startsWith('/roles/tu-van-tuyen-sinh/users')) {
      return {
        status: 200,
        body: [
          { username: 'nv.tuvansinh', enabled: true },
          { username: 'nv.tuvanq1', enabled: true },
        ],
        headers: new Headers(),
      }
    }
    return { status: 404, body: [], headers: new Headers() }
  }) as unknown as typeof import('../../infra/platform.ts').idp

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    idp: fakeIdp,
    bffToken: async () => 'svc',
    verifyUser: async () => user('quan.tri', ['quan-tri-he-thong'], 'Quản trị'),
  })
  t.after(() => app.close())

  const res = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai', headers: { authorization: 'Bearer x' } })
  assert.equal(res.statusCode, 200, res.body)
  const data = res.json() as { danhSachTuVan: Array<{ username: string; ten: string; nhom: string[] }> }
  assert.equal(data.danhSachTuVan.length, 3)
  assert.ok(!data.danhSachTuVan.some((u) => u.username === TRO_LY || u.username.startsWith('service-account-')))
  const q1 = data.danhSachTuVan.find((u) => u.username === 'nv.tuvanq1')
  assert.deepEqual(q1, { username: 'nv.tuvanq1', ten: 'Nguyễn Thảo Vy', nhom: ['tu-van-quan-1', 'tu-van-tuyen-sinh'] })
  const bt = data.danhSachTuVan.find((u) => u.username === 'nv.tuvanbt')
  assert.deepEqual(bt, { username: 'nv.tuvanbt', ten: 'Trần Minh Quân', nhom: ['tu-van-binh-thanh'] })
  const ts = data.danhSachTuVan.find((u) => u.username === 'nv.tuvansinh')
  assert.deepEqual(ts, { username: 'nv.tuvansinh', ten: 'Võ Khánh Linh', nhom: ['tu-van-tuyen-sinh'] })
})

test('GET /api/truyen-thong/hoi-thoai enriches chamSoc rows preferring cho over tam-dung and formatting tam-dung-only as "Tạm dừng: <tieu_de>"', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()

  // Unit-check VN time formatting for same-day vs different-day
  const nowFixed = Date.parse('2026-12-20T09:00:00Z') // 16:00 VN on 20/12/2026
  assert.equal(formatShortVnTime('2026-12-20T16:06:00Z', nowFixed), '23:06')
  assert.equal(formatShortVnTime('2026-12-22T03:00:00Z', nowFixed), '22/12 10:00')

  const sameDayIso = new Date().toISOString()
  const sameDayExpected = formatShortVnTime(sameDayIso)
  const earlierIso = '2026-12-19T03:00:00.000Z'
  const otherDayIso = '2028-12-22T03:00:00.000Z' // 22/12 10:00 VN

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path.startsWith('/data/hoi_thoai')) {
      return [
        { sender_id: 's-cs-today', ho_ten: 'Khách Hôm Nay', san_pham: 'IELTS', chi_nhanh: 'Quận 1', cap_nhat_luc: sameDayIso },
        { sender_id: 's-cs-mixed', ho_ten: 'Khách Có Chờ + Tạm Dừng', san_pham: 'IELTS', chi_nhanh: 'Quận 1', cap_nhat_luc: sameDayIso },
        { sender_id: 's-cs-paused', ho_ten: 'Khách Chỉ Tạm Dừng', san_pham: 'TOEIC', chi_nhanh: 'Quận 1', cap_nhat_luc: sameDayIso },
      ]
    }
    if (path.startsWith('/data/cham_soc_buoc')) {
      assert.match(path, /trang_thai=in\.\(cho,tam-dung\)/)
      assert.match(path, /select=sender_id,tieu_de,gui_luc,trang_thai/)
      assert.match(path, /order=gui_luc\.asc/)
      assert.match(path, /limit=2000/)
      return [
        { sender_id: 's-cs-today', tieu_de: 'Nhắc nhẹ', gui_luc: sameDayIso, trang_thai: 'cho' },
        { sender_id: 's-cs-today', tieu_de: 'Gửi ưu đãi', gui_luc: otherDayIso, trang_thai: 'cho' },
        // Earlier tam-dung must lose to later cho step
        { sender_id: 's-cs-mixed', tieu_de: 'Nhắc cũ tạm dừng', gui_luc: earlierIso, trang_thai: 'tam-dung' },
        { sender_id: 's-cs-mixed', tieu_de: 'Gửi ưu đãi', gui_luc: otherDayIso, trang_thai: 'cho' },
        // Only tam-dung steps -> "Tạm dừng: <tieu_de>"
        { sender_id: 's-cs-paused', tieu_de: 'Gọi điện / nhắn Zalo', gui_luc: otherDayIso, trang_thai: 'tam-dung' },
      ]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => user('nv.q1', ['nhan-vien', 'tu-van-quan-1'], 'Tư vấn Q1'),
  })
  t.after(() => app.close())

  const res = await app.inject({ method: 'GET', url: '/api/truyen-thong/hoi-thoai', headers: { authorization: 'Bearer x' } })
  assert.equal(res.statusCode, 200, res.body)
  const data = res.json() as { nhom: { chamSoc: Array<{ senderId: string; lyDo: string }> } }
  const todayRow = data.nhom.chamSoc.find((r) => r.senderId === 's-cs-today')
  const mixedRow = data.nhom.chamSoc.find((r) => r.senderId === 's-cs-mixed')
  const pausedRow = data.nhom.chamSoc.find((r) => r.senderId === 's-cs-paused')
  assert.equal(todayRow?.lyDo, `Bước tiếp: Nhắc nhẹ · ${sameDayExpected}`)
  assert.equal(mixedRow?.lyDo, 'Bước tiếp: Gửi ưu đãi · 22/12 10:00')
  assert.equal(pausedRow?.lyDo, 'Tạm dừng: Gọi điện / nhắn Zalo')
})

test('POST /hoi-thoai/:sid/cham-soc/chay-ngay & /dung: auth (403), held (409), empty (404), happy paths (200)', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()

  let batKenh = false
  let openMode: 'none' | 'held' | 'other-group' | 'unassigned' = 'none'
  let steps: ChamSocBuocRow[] = []
  const sentInteractions: Array<Record<string, unknown>> = []
  let activeUser = user('nv.q1', ['nhan-vien', 'tu-van-quan-1'], 'Lan Q1')

  const resetSteps = () => {
    const nowIso = new Date().toISOString()
    steps = [
      {
        id: 'cs-step-1',
        sender_id: 'sb_nurture_1',
        buoc: 1,
        loai: 'messenger',
        tieu_de: 'Nhắc nhẹ',
        noi_dung: 'Chào anh/chị, mình cần thêm thông tin lớp IELTS không ạ?',
        gui_luc: nowIso,
        trang_thai: 'cho',
        ket_qua: '',
        nguoi_phu_trach: '',
      },
      {
        id: 'cs-step-2',
        sender_id: 'sb_nurture_1',
        buoc: 2,
        loai: 'uu-dai',
        tieu_de: 'Gửi ưu đãi',
        noi_dung: 'Ưu đãi giảm 10% học phí khi đăng ký trước khai giảng ạ!',
        gui_luc: '2028-12-22T03:00:00.000Z',
        trang_thai: 'cho',
        ket_qua: '',
        nguoi_phu_trach: '',
      },
    ]
  }
  resetSteps()

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: batKenh, che_do: 'sandbox', quy_trinh_khach: 'ghi-danh-hoc-vien', nhom_tiep_khach: 'tu-van-quan-1' }]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (openMode === 'none') return []
      return [{ id: 'k-cs-1', sender_id: 'sb_nurture_1', process_instance_id: 'pi-cs-1', sdt: '' }]
    }
    if (path === '/workflow/runtime/process-instances/pi-cs-1') return { id: 'pi-cs-1', ended: false }
    if (path === '/workflow/query/tasks') {
      if (openMode === 'held') return { data: [{ id: 't-cs-1', assignee: 'nv.lan' }] }
      if (openMode === 'other-group') return { data: [{ id: 't-cs-1', assignee: null }] }
      if (openMode === 'unassigned') return { data: [{ id: 't-cs-1', assignee: null }] }
      return { data: [] }
    }
    if (path === '/workflow/runtime/tasks/t-cs-1/identitylinks') {
      return [{ type: 'candidate', group: openMode === 'other-group' ? 'tu-van-binh-thanh' : 'tu-van-quan-1' }]
    }
    if (path.startsWith('/data/hoi_thoai')) {
      return [{
        sender_id: 'sb_nurture_1',
        ho_ten: 'Tuấn Anh',
        san_pham: 'IELTS 6.5+',
        chi_nhanh: 'Quận 1',
        khach_nhan_cuoi: new Date(Date.now() - 30 * 60_000).toISOString(),
        dong_y_uu_dai: false,
        tu_choi_cham_soc: false,
      }]
    }
    if (path.startsWith('/data/tuong_tac_fb') && opts?.method === 'POST') {
      sentInteractions.push(opts.body as Record<string, unknown>)
      return []
    }
    if (path.startsWith('/data/cham_soc_buoc')) {
      if (opts?.method === 'PATCH') {
        const body = opts.body as Partial<ChamSocBuocRow>
        const idMatch = path.match(/[?&]id=eq\.([^&]+)/)
        if (idMatch) {
          assert.match(path, /trang_thai=in\.\(cho,tam-dung\)/, 'mark() PATCH must guard active states')
          const target = steps.find((s) => s.id === decodeURIComponent(idMatch[1]))
          if (target && (target.trang_thai === 'cho' || target.trang_thai === 'tam-dung')) {
            Object.assign(target, body)
          }
        } else if (path.includes('trang_thai=in.(cho,tam-dung)')) {
          for (const s of steps) {
            if (s.trang_thai === 'cho' || s.trang_thai === 'tam-dung') Object.assign(s, body)
          }
        }
        return steps
      }
      const idGet = path.match(/[?&]id=eq\.([^&]+)/)
      if (idGet) {
        const target = steps.find((s) => s.id === decodeURIComponent(idGet[1]))
        return target ? [{ id: target.id, trang_thai: target.trang_thai }] : []
      }
      if (path.includes('trang_thai=in.(cho,tam-dung)')) {
        return steps.filter((s) => s.trang_thai === 'cho' || s.trang_thai === 'tam-dung').slice(0, 1)
      }
      return [...steps]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => activeUser,
  })
  t.after(() => app.close())

  // 1) Module disabled -> 403 on both routes
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })).statusCode, 403)

  // 2) Unauthorized outsider -> 403 on both routes
  batKenh = true
  activeUser = user('ke.toan', ['nhan-vien', 'ke-toan'])
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })).statusCode, 403)

  // 3) Consultant outside open case's candidate group -> 403 on both routes
  activeUser = user('nv.q1', ['nhan-vien', 'tu-van-quan-1'], 'Lan Q1')
  openMode = 'other-group'
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })).statusCode, 403)
  assert.equal((await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })).statusCode, 403)

  // 4) Held by consultant -> 409 on chay-ngay
  openMode = 'held'
  const heldRes = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })
  assert.equal(heldRes.statusCode, 409, heldRes.body)
  assert.match(heldRes.json().message, /đang được tư vấn viên giữ/)
  assert.equal(sentInteractions.length, 0)

  // 5) Happy path chay-ngay (no open case, within 24h) -> 200, logs interaction, marks step 1 da-gui
  openMode = 'none'
  const runRes = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })
  assert.equal(runRes.statusCode, 200, runRes.body)
  const runBody = runRes.json() as {
    ok: boolean
    buoc: number
    tieuDe: string
    quyetDinh: string
    ketQua: string
    lich: ChamSocBuocRow[]
  }
  assert.equal(runBody.ok, true)
  assert.equal(runBody.buoc, 1)
  assert.equal(runBody.tieuDe, 'Nhắc nhẹ')
  assert.equal(runBody.quyetDinh, 'gui')
  assert.match(runBody.ketQua, /Đã gửi trong 24 giờ/)
  assert.equal(sentInteractions.length, 1)
  assert.equal(sentInteractions[0].sender_name, 'Chăm sóc tự động')
  assert.equal(runBody.lich[0].trang_thai, 'da-gui')
  assert.equal(runBody.lich[1].trang_thai, 'cho')

  // 6) Stop remaining steps via POST /cham-soc/dung -> 200, remaining step becomes bo-qua with manual reason
  const stopRes = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })
  assert.equal(stopRes.statusCode, 200, stopRes.body)
  const stopBody = stopRes.json() as { ok: boolean; lich: ChamSocBuocRow[] }
  assert.equal(stopBody.ok, true)
  assert.equal(stopBody.lich[0].trang_thai, 'da-gui')
  assert.equal(stopBody.lich[1].trang_thai, 'bo-qua')
  assert.equal(stopBody.lich[1].ket_qua, 'Dừng thủ công bởi nv.q1')

  // 7) No pending/paused step left -> chay-ngay returns 404
  const emptyRes = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_nurture_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })
  assert.equal(emptyRes.statusCode, 404, emptyRes.body)
  assert.match(emptyRes.json().message, /không còn bước chăm sóc nào đang chờ/)
})

test('Nurture hardening: serialNurture serialization, atomic state re-read (worker skip & chay-ngay 409), conditional mark() error surfacing', async (t) => {
  xoaToanBoCacheGiu()
  xoaCacheNhomTuVan()

  // 1) serialNurture runs same-sender tasks strictly sequentially even across rejections
  const order: string[] = []
  let releaseFirst!: () => void
  const firstGate = new Promise<void>((r) => { releaseFirst = r })
  const p1 = serialNurture('sb_serial_1', async () => {
    order.push('a-start')
    await firstGate
    order.push('a-end')
    return 'A'
  })
  const p2 = serialNurture('sb_serial_1', async () => {
    order.push('b-start')
    throw new Error('boom-b')
  })
  const p3 = serialNurture('sb_serial_1', async () => {
    order.push('c-start')
    return 'C'
  })
  await Promise.resolve()
  assert.deepEqual(order, ['a-start'], 'second task must wait behind first for same senderId')
  releaseFirst()
  assert.equal(await p1, 'A')
  await assert.rejects(() => p2, /boom-b/)
  assert.equal(await p3, 'C')
  assert.deepEqual(order, ['a-start', 'a-end', 'b-start', 'c-start'])

  // 2) Worker skips without sending if step was already stopped ('bo-qua') before re-read
  let liveSent = 0
  const dueStep: ChamSocBuocRow = {
    id: 'cs-race-1',
    sender_id: '26184736259999',
    buoc: 1,
    loai: 'messenger',
    tieu_de: 'Nhắc nhẹ',
    noi_dung: 'Tin nhắn không được gửi trùng',
    gui_luc: '2026-12-20T09:00:00Z',
    trang_thai: 'cho',
    ket_qua: '',
    nguoi_phu_trach: '',
  }
  const workerGw: GwFn = async (_svc, path) => {
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ ...DEFAULT_CAU_HINH, bat_kenh_khach: true, bat_cham_soc: true, che_do: 'facebook', page_id: '999888' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?trang_thai=eq.cho')) return [dueStep]
    if (path.startsWith('/data/cham_soc_buoc?id=eq.cs-race-1&select=id,trang_thai')) {
      return [{ id: 'cs-race-1', trang_thai: 'bo-qua' }]
    }
    return []
  }
  await chayWorkerKenhKhach(makeDeps({
    gw: workerGw,
    env: { TRUYEN_THONG_WORKER: 'off', FB_PAGE_ACCESS_TOKEN: 'tok', FB_PAGE_ID: '999888' },
    fetchFn: (async () => { liveSent++; return new Response('{}', { status: 200 }) }) as typeof fetch,
  }))
  assert.equal(liveSent, 0, 'worker must skip without calling Graph API when re-read shows step is already bo-qua')

  // 3) chayMotBuocChamSoc mark() failure AFTER sending logs error and returns quyetDinh='loi' (not silent success); strict=true throws
  const errorLogs: string[] = []
  let sawConditionalPatch = false
  const patchFailGw: GwFn = async (_svc, path, opts) => {
    if (path.startsWith('/data/cham_soc_buoc?id=eq.cs-mark-fail&select=id,trang_thai')) {
      return [{ id: 'cs-mark-fail', trang_thai: 'cho' }]
    }
    if (path.startsWith('/data/cham_soc_buoc?id=eq.cs-mark-fail') && opts?.method === 'PATCH') {
      sawConditionalPatch = path.includes('trang_thai=in.(cho,tam-dung)')
      throw new HttpError(502, 'PostgREST PATCH down')
    }
    if (path.startsWith('/data/hoi_thoai')) {
      return [{ sender_id: 'sb_mark_fail', khach_nhan_cuoi: new Date(Date.now() - 10 * 60_000).toISOString(), dong_y_uu_dai: false, tu_choi_cham_soc: false }]
    }
    return []
  }
  const failStep: ChamSocBuocRow = {
    id: 'cs-mark-fail',
    sender_id: 'sb_mark_fail',
    buoc: 1,
    loai: 'messenger',
    tieu_de: 'Nhắc nhẹ',
    noi_dung: 'Xin chào',
    gui_luc: new Date().toISOString(),
    trang_thai: 'cho',
    ket_qua: '',
    nguoi_phu_trach: '',
  }
  const now = Date.now()
  const markFailRes = await chayMotBuocChamSoc(
    makeDeps({
      gw: patchFailGw,
      log: { info() {}, warn() {}, error(_obj: unknown, msg?: string) { errorLogs.push(String(msg ?? '')) } },
    }),
    {
      svc: 'svc',
      cauHinh: { ...DEFAULT_CAU_HINH, che_do: 'sandbox' },
      live: false,
      token: '',
      pageId: '',
      now,
      nowIso: new Date(now).toISOString(),
      precheckedHolder: { coHoSoMo: false, nguoiGiu: '' },
    },
    failStep,
  )
  assert.equal(sawConditionalPatch, true, 'mark() must include &trang_thai=in.(cho,tam-dung)')
  assert.equal(markFailRes.quyetDinh, 'loi', 'mark() failure after send must not return fake success')
  assert.match(markFailRes.ketQua, /Đã gửi tin nhưng chưa lưu được trạng thái bước/)
  assert.ok(errorLogs.length >= 1, 'mark() failure must be logged')

  await assert.rejects(
    () => chayMotBuocChamSoc(
      makeDeps({ gw: patchFailGw }),
      {
        svc: 'svc',
        cauHinh: { ...DEFAULT_CAU_HINH, che_do: 'sandbox' },
        live: false,
        token: '',
        pageId: '',
        now,
        nowIso: new Date(now).toISOString(),
        precheckedHolder: { coHoSoMo: false, nguoiGiu: '' },
        strict: true,
      },
      failStep,
    ),
    /PostgREST PATCH down/,
  )

  // 4) Route-level checks: bat_cham_soc kill switch, single-holder RBAC on /dung, bo-qua-trung -> 409,
  //    quyetDinh='loi'/'hoan' -> ok:false, /dung PostgREST error -> 502, and lich ordering prevents truncation
  let batChamSoc = false
  let holder: string | null = 'nv.lan'
  let stepStatusOnReread: ChamSocBuocRow['trang_thai'] | 'fail-read' = 'cho'
  let failStopPatch = false
  let failStepPatch = false
  let activeUser = user('nv.hung', ['nhan-vien', 'tu-van-quan-1'], 'Hùng Q1')
  const seenLichQueries: string[] = []
  let steps: ChamSocBuocRow[] = [
    {
      id: 'cs-hard-1',
      sender_id: 'sb_hard_1',
      buoc: 1,
      loai: 'messenger',
      tieu_de: 'Nhắc nhẹ',
      noi_dung: 'Nhắc nhẹ học phí',
      gui_luc: new Date().toISOString(),
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: '',
      tao_luc: '2026-12-20T10:00:00Z',
    },
  ]

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{
        ...DEFAULT_CAU_HINH,
        bat_kenh_khach: true,
        bat_cham_soc: batChamSoc,
        che_do: 'sandbox',
        quy_trinh_khach: 'ghi-danh-hoc-vien',
        nhom_tiep_khach: 'tu-van-quan-1',
      }]
    }
    if (path.startsWith('/data/khach_tu_kenh')) {
      if (holder !== null) return [{ id: 'k-h1', sender_id: 'sb_hard_1', process_instance_id: 'pi-h1', sdt: '' }]
      return []
    }
    if (path === '/workflow/runtime/process-instances/pi-h1') return { id: 'pi-h1', ended: false }
    if (path === '/workflow/query/tasks') {
      return holder !== null ? { data: [{ id: 't-h1', assignee: holder || null }] } : { data: [] }
    }
    if (path === '/workflow/runtime/tasks/t-h1/identitylinks') {
      return [{ type: 'candidate', group: 'tu-van-quan-1' }]
    }
    if (path.startsWith('/data/hoi_thoai')) {
      return [{
        sender_id: 'sb_hard_1',
        ho_ten: 'Khách Kiểm Thử',
        khach_nhan_cuoi: new Date(Date.now() - 15 * 60_000).toISOString(),
        dong_y_uu_dai: false,
        tu_choi_cham_soc: false,
      }]
    }
    if (path.startsWith('/data/cham_soc_buoc')) {
      if (opts?.method === 'PATCH') {
        if (/[?&]id=eq\./.test(path)) {
          if (failStepPatch) throw new HttpError(502, 'PATCH step failed')
          return []
        }
        if (failStopPatch) throw new HttpError(502, 'PostgREST stop failed')
        for (const s of steps) {
          if (s.trang_thai === 'cho' || s.trang_thai === 'tam-dung') {
            s.trang_thai = 'bo-qua'
            s.ket_qua = String((opts.body as { ket_qua?: string })?.ket_qua ?? '')
          }
        }
        return steps
      }
      if (path.includes('select=id,trang_thai')) {
        if (stepStatusOnReread === 'fail-read') throw new HttpError(503, 'PostgREST read blip')
        return [{ id: 'cs-hard-1', trang_thai: stepStatusOnReread }]
      }
      if (path.includes('trang_thai=in.(cho,tam-dung)')) {
        return steps.filter((s) => s.trang_thai === 'cho' || s.trang_thai === 'tam-dung').slice(0, 1)
      }
      seenLichQueries.push(path)
      return [...steps]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', GEMINI_API_KEY: '' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => activeUser,
  })
  t.after(() => app.close())

  // 4a) bat_cham_soc === false -> chay-ngay blocked with 403, while /dung still works for holder/manager!
  const offRun = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })
  assert.equal(offRun.statusCode, 403, offRun.body)
  assert.equal(offRun.json().message, 'Chăm sóc tự động đang tắt trong Cài đặt.')

  // 4b) Single-holder RBAC on /dung: nv.hung (same group, NOT holder, NOT manager) -> 403
  const otherStop = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })
  assert.equal(otherStop.statusCode, 403, otherStop.body)
  assert.equal(otherStop.json().message, 'Hội thoại này đang được nhân viên khác phụ trách, bạn không thể dừng lịch chăm sóc.')

  // 4c) Holder (nv.lan) CAN stop even while bat_cham_soc === false!
  activeUser = user('nv.lan', ['nhan-vien', 'tu-van-quan-1'], 'Lan Q1')
  const holderStop = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })
  assert.equal(holderStop.statusCode, 200, holderStop.body)
  assert.equal(holderStop.json().ok, true)

  // 4d) Manager CAN stop even when nv.lan holds the case
  steps[0].trang_thai = 'cho'
  activeUser = user('gd', ['nhan-vien', 'ban-giam-doc'], 'Giám đốc')
  const mgrStop = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })
  assert.equal(mgrStop.statusCode, 200, mgrStop.body)

  // 4e) /dung propagates PostgREST error (502, NOT fake 200)
  steps[0].trang_thai = 'cho'
  failStopPatch = true
  const stopDbErr = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/dung', headers: { authorization: 'Bearer x' },
  })
  assert.equal(stopDbErr.statusCode, 502, stopDbErr.body)
  failStopPatch = false

  // 4f) chay-ngay: re-read sees already stopped ('bo-qua') -> 409
  batChamSoc = true
  holder = null
  steps[0].trang_thai = 'cho'
  stepStatusOnReread = 'bo-qua'
  const dupRes = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })
  assert.equal(dupRes.statusCode, 409, dupRes.body)
  assert.match(dupRes.json().message, /đã được xử lý hoặc đã dừng/)

  // 4g) chay-ngay: transient read error -> quyetDinh='hoan', ok=false
  stepStatusOnReread = 'fail-read'
  const hoanRes = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })
  assert.equal(hoanRes.statusCode, 200, hoanRes.body)
  assert.equal(hoanRes.json().ok, false)
  assert.equal(hoanRes.json().quyetDinh, 'hoan')

  // 4h) chay-ngay: mark() PATCH fails after send -> quyetDinh='loi', ok=false
  stepStatusOnReread = 'cho'
  failStepPatch = true
  const loiRes = await app.inject({
    method: 'POST', url: '/api/truyen-thong/hoi-thoai/sb_hard_1/cham-soc/chay-ngay', headers: { authorization: 'Bearer x' },
  })
  assert.equal(loiRes.statusCode, 200, loiRes.body)
  assert.equal(loiRes.json().ok, false)
  assert.equal(loiRes.json().quyetDinh, 'loi')
  assert.match(loiRes.json().ketQua, /Đã gửi tin nhưng chưa lưu được trạng thái bước/)

  // 4i) GET /hoi-thoai/:senderId & chay-ngay/dung query latest cycle first (tao_luc.desc,buoc.asc,gui_luc.asc&limit=30)
  const detailRes = await app.inject({
    method: 'GET', url: '/api/truyen-thong/hoi-thoai/sb_hard_1', headers: { authorization: 'Bearer x' },
  })
  assert.equal(detailRes.statusCode, 200, detailRes.body)
  assert.ok(seenLichQueries.length >= 3)
  for (const q of seenLichQueries) {
    assert.match(q, /order=tao_luc\.desc,buoc\.asc,gui_luc\.asc&limit=30/, `expected non-truncating lich query, got: ${q}`)
  }
})
