// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {
  boNhan,
  CACHE_GIU_TTL_MS,
  chuanHoaNhuCau,
  damBaoHoSo,
  damBaoTroLy,
  dienMauChung,
  giaoLai,
  nguoiGiu,
  nhanViec,
  timHoSoMo,
  TRO_LY,
  xoaCacheGiu,
  xoaToanBoCacheGiu,
  type HoSoDeps,
} from '../ho-so-khach.ts'
import { HttpError } from '../../errors.ts'
import { DEFAULT_CAU_HINH, type GwFn } from '../nguon-tri-thuc.ts'
import { kiemHopDong } from '../hop-dong-quy-trinh.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { packageToGraph } from '../../canvas/read.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { checkGraph, checkGraphShape } from '../../canvas/check.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { ENTERPRISE_SOURCES } from '../../../test/support/test-sources.ts'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'

const ADMIN_USER: AuthUser = {
  id: 'u-admin',
  token: 'tok-admin',
  username: 'quan.tri',
  name: 'Quản trị Hệ thống',
  exp: Math.floor(Date.now() / 1000) + 3600,
  azp: 'placetflow-web',
  roles: ['nhan-vien', 'quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh'],
  email: 'admin@example.com',
  firstName: 'Hệ thống',
  lastName: 'Quản trị',
  acr: null,
  authTime: null,
  sid: null,
}

test('damBaoTroLy upsert đúng bảng và khóa', async () => {
  const calls: Array<{ path: string; opts: GwOptions | undefined }> = []
  await damBaoTroLy(async (_s, path, opts) => { calls.push({ path, opts }); return [] }, 'svc', 'tuyen-sinh')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/data/ns_can_bo?on_conflict=ma_cb')
  assert.equal(calls[0].opts?.method, 'POST')
  assert.equal(calls[0].opts?.prefer, 'resolution=merge-duplicates')
  assert.deepEqual(calls[0].opts?.body, {
    ma_cb: TRO_LY,
    ho_ten: 'Trợ lý tiếp nhận',
    don_vi: 'tuyen-sinh',
    chuc_vu: 'Trợ lý AI',
  })
})

test('mẫu chung sau khi điền nhóm đạt hợp đồng, không còn {{NHOM}}, qua validatePackage và mở sửa được trên khung vẽ', () => {
  const bpmnRaw = readFileSync('processes/kenh-khach/tiep-nhan-khach.bpmn20.xml', 'utf8')
  const dmnRaw = readFileSync('processes/kenh-khach/tiep-nhan-khach.chia-khach.dmn', 'utf8')
  const r = dienMauChung(bpmnRaw, dmnRaw, 'le-tan')

  assert.doesNotMatch(r.bpmn + r.dmn, /\{\{NHOM\}\}/)
  assert.deepEqual(kiemHopDong(r.bpmn), { ok: true, loi: [], buocTiepKhach: ['tuVan'] })

  const validated = validatePackage({ bpmn: r.bpmn, dmns: [r.dmn] }, ENTERPRISE_SOURCES, availableTemplates(false))
  assert.deepEqual(validated, { key: 'tiep-nhan-khach', decisions: ['tiepNhanKhach_chiaKhach'] })

  const templates = availableTemplates(false)
  const { graph } = packageToGraph(
    { bpmn: r.bpmn, dmns: [{ name: 'tiep-nhan-khach.chia-khach.dmn', xml: r.dmn }] },
    { sources: ENTERPRISE_SOURCES, templates },
  )
  assert.equal(graph.viewOnly, null, `tiep-nhan-khach viewOnly: ${JSON.stringify(graph.viewOnly)}`)
  assert.deepEqual(graph.dropped, [])
  assert.equal(checkGraphShape(graph).ok, true)

  const checked = checkGraph(graph, {
    sources: ENTERPRISE_SOURCES,
    templates,
    roles: ['nhan-vien', 'ban-giam-doc', 'le-tan'],
    callerGroups: ['ban-giam-doc', 'quan-tri-quy-trinh'],
    isNewKey: false,
  })
  assert.deepEqual(checked.findings.filter((f) => f.severity === 'error'), [])

  const written = graphToPackage(graph, { sources: ENTERPRISE_SOURCES })
  assert.deepEqual(
    validatePackage({ bpmn: written.bpmn, dmns: Object.values(written.dmns) }, ENTERPRISE_SOURCES, templates),
    { key: 'tiep-nhan-khach', decisions: ['tiepNhanKhach_chiaKhach'] },
  )
  assert.deepEqual(kiemHopDong(written.bpmn), { ok: true, loi: [], buocTiepKhach: ['tuVan'] })
})

test('dienMauChung từ chối mã nhóm không hợp lệ', () => {
  assert.throws(() => dienMauChung('<a/>', '<b/>', ''), /nhóm tiếp khách/i)
  assert.throws(() => dienMauChung('<a/>', '<b/>', 'Le Tan!'), /nhóm tiếp khách/i)
  assert.throws(() => dienMauChung('<a/>', '<b/>', 'a'.repeat(41)), /nhóm tiếp khách/i)
})

test('040_kenh_khach_hang.sql khai báo 2 cột cấu hình, chỉ mục khach_tu_kenh và reload schema', () => {
  const sql = readFileSync('sql/040_kenh_khach_hang.sql', 'utf8')
  assert.match(sql, /ALTER TABLE api\.truyen_thong_cau_hinh ADD COLUMN IF NOT EXISTS bat_kenh_khach boolean NOT NULL DEFAULT true/i)
  assert.match(sql, /ALTER TABLE api\.truyen_thong_cau_hinh ADD COLUMN IF NOT EXISTS nhom_tiep_khach text NOT NULL DEFAULT ''/i)
  assert.match(sql, /CREATE INDEX IF NOT EXISTS khach_tu_kenh_sender_moi ON api\.khach_tu_kenh \(sender_id, tao_luc DESC\)/i)
  assert.match(sql, /NOTIFY pgrst,\s*'reload schema'/i)
})

test('PUT /api/truyen-thong/cau-hinh bật mô-đun: chặn 422 khi quy trình sai hợp đồng và không lưu bat_kenh_khach=true', async (t) => {
  const badBpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
    .replace('id="sdt" name="Số điện thoại" type="string"', 'id="sdt" name="Số điện thoại" type="string" required="true"')
  let savedConfig: Record<string, unknown> | null = null
  let upsertedTroLy = false

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      if (opts?.method === 'POST') {
        savedConfig = opts.body as Record<string, unknown>
        return [savedConfig]
      }
      return [{ bat_kenh_khach: false, quy_trinh_khach: 'ghi-danh-hoc-vien', nguoi_nhan_mac_dinh: 'nv.tuvansinh' }]
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:1:def-bad', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A1%3Adef-bad/resourcedata') {
      return badBpmn
    }
    if (path === '/data/ns_can_bo?on_conflict=ma_cb') {
      upsertedTroLy = true
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => ADMIN_USER,
  })
  t.after(() => app.close())

  const res = await app.inject({
    method: 'PUT',
    url: '/api/truyen-thong/cau-hinh',
    headers: { authorization: 'Bearer tok-admin' },
    payload: { bat_kenh_khach: true },
  })
  assert.equal(res.statusCode, 422, res.body)
  assert.match(res.json().message, /sdt/i)
  assert.equal(savedConfig, null)
  assert.equal(upsertedTroLy, false)
})

test('PUT /api/truyen-thong/cau-hinh bật mô-đun khi chưa có quy trình riêng: kiểm vai trò, triển khai mẫu chung và tạo trợ lý từ đơn vị dự phòng', async (t) => {
  const deployed: { bpmn: string | null; dmn: string | null } = { bpmn: null, dmn: null }
  let configRow: Record<string, unknown> = {
    bat_kenh_khach: false,
    quy_trinh_khach: 'tu-van-khach-hang',
    nhom_tiep_khach: '',
    nguoi_nhan_mac_dinh: 'nguoi.khong.ton.tai',
  }
  const troLyCalls: Array<Record<string, unknown>> = []

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/nguon_du_lieu')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      if (opts?.method === 'POST') {
        configRow = { ...configRow, ...(opts.body as Record<string, unknown>) }
        return [configRow]
      }
      return [configRow]
    }
    if (path === '/data/vai_tro?select=ma') return [{ ma: 'nhan-vien' }, { ma: 'le-tan' }]
    if (path.startsWith('/data/can_bo?ma_cb=eq.')) return []
    if (path === '/data/ns_don_vi?select=ma_dv&limit=1') return [{ ma_dv: 'hanh-chinh' }]
    if (path === '/data/ns_can_bo?on_conflict=ma_cb' && opts?.method === 'POST') {
      troLyCalls.push(opts.body as Record<string, unknown>)
      return []
    }
    if (path === '/workflow/repository/process-definitions?key=tu-van-khach-hang&latest=true') {
      return { data: [] }
    }
    if (path === '/workflow/repository/process-definitions?key=tiep-nhan-khach&latest=true') {
      return deployed.bpmn ? { data: [{ id: 'tiep-nhan-khach:1:def-ok', key: 'tiep-nhan-khach', deploymentId: 'dep-1' }] } : { data: [] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?key=')) return { total: 0 }
    if (path === '/workflow-dmn/dmn-repository/deployments' && opts?.method === 'POST') {
      const form = opts.form as FormData
      const file = form.get('file') as Blob
      deployed.dmn = await file.text()
      return { id: 'dmn-dep-1' }
    }
    if (path.startsWith('/workflow/repository/deployments?deploymentName=tiep-nhan-khach%40') && opts?.method === 'POST') {
      const form = opts.form as FormData
      const file = form.get('file') as Blob
      deployed.bpmn = await file.text()
      return { id: 'dep-1' }
    }
    if (path === '/workflow/repository/process-definitions/tiep-nhan-khach%3A1%3Adef-ok/resourcedata') {
      return deployed.bpmn
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off' },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => ADMIN_USER,
  })
  t.after(() => app.close())

  // Invalid format -> 400
  const badFmt = await app.inject({
    method: 'PUT',
    url: '/api/truyen-thong/cau-hinh',
    headers: { authorization: 'Bearer tok-admin' },
    payload: { bat_kenh_khach: true, nhom_tiep_khach: 'Nhom Sai!' },
  })
  assert.equal(badFmt.statusCode, 400, badFmt.body)

  // Missing nhom_tiep_khach when no deployed process -> 422
  const missingGroup = await app.inject({
    method: 'PUT',
    url: '/api/truyen-thong/cau-hinh',
    headers: { authorization: 'Bearer tok-admin' },
    payload: { bat_kenh_khach: true, nhom_tiep_khach: '' },
  })
  assert.equal(missingGroup.statusCode, 422, missingGroup.body)

  // Unknown role not in /data/vai_tro -> 422
  const unknownRole = await app.inject({
    method: 'PUT',
    url: '/api/truyen-thong/cau-hinh',
    headers: { authorization: 'Bearer tok-admin' },
    payload: { bat_kenh_khach: true, nhom_tiep_khach: 'khong-co' },
  })
  assert.equal(unknownRole.statusCode, 422, unknownRole.body)

  // Valid role -> deploys shared template, verifies contract, upserts tro-ly-tiep-nhan with fallback unit
  const ok = await app.inject({
    method: 'PUT',
    url: '/api/truyen-thong/cau-hinh',
    headers: { authorization: 'Bearer tok-admin' },
    payload: { bat_kenh_khach: true, nhom_tiep_khach: 'le-tan' },
  })
  assert.equal(ok.statusCode, 200, ok.body)
  const body = ok.json() as { cauHinh: { bat_kenh_khach: boolean; nhom_tiep_khach: string; quy_trinh_khach: string } }
  assert.equal(body.cauHinh.bat_kenh_khach, true)
  assert.equal(body.cauHinh.nhom_tiep_khach, 'le-tan')
  assert.equal(body.cauHinh.quy_trinh_khach, 'tiep-nhan-khach')
  assert.ok(deployed.bpmn && deployed.bpmn.includes('candidateGroups="le-tan"'))
  assert.ok(deployed.dmn && deployed.dmn.includes('"le-tan"'))
  assert.equal(troLyCalls.length, 1)
  assert.deepEqual(troLyCalls[0], {
    ma_cb: TRO_LY,
    ho_ten: 'Trợ lý tiếp nhận',
    don_vi: 'hanh-chinh',
    chuc_vu: 'Trợ lý AI',
  })
})

test('PUT /api/truyen-thong/cau-hinh bật mô-đun với quy trình gói hợp lệ lấy đơn vị từ /data/can_bo và tắt mô-đun khiến webhook bỏ qua', async (t) => {
  const secret = 'meta-webhook-secret'
  const goodBpmn = readFileSync('goi/dao-tao/processes/ghi-danh-hoc-vien.bpmn20.xml', 'utf8')
  let configRow: Record<string, unknown> = {
    bat_kenh_khach: false,
    quy_trinh_khach: 'ghi-danh-hoc-vien',
    nhom_tiep_khach: 'tu-van-tuyen-sinh',
    nguoi_nhan_mac_dinh: 'nv.tuvansinh',
  }
  const troLyCalls: Array<Record<string, unknown>> = []
  let interactionWrites = 0

  const fakeGw = (async (_tok: string, path: string, opts?: GwOptions) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      if (opts?.method === 'POST') {
        configRow = { ...configRow, ...(opts.body as Record<string, unknown>) }
        return [configRow]
      }
      return [configRow]
    }
    if (path === '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true') {
      return { data: [{ id: 'ghi-danh-hoc-vien:2:def-ok', key: 'ghi-danh-hoc-vien' }] }
    }
    if (path === '/workflow/repository/process-definitions/ghi-danh-hoc-vien%3A2%3Adef-ok/resourcedata') {
      return goodBpmn
    }
    if (path === '/data/can_bo?ma_cb=eq.nv.tuvansinh&select=don_vi') {
      return [{ don_vi: 'tuyen-sinh' }]
    }
    if (path === '/data/ns_can_bo?on_conflict=ma_cb' && opts?.method === 'POST') {
      troLyCalls.push(opts.body as Record<string, unknown>)
      return []
    }
    if (path.startsWith('/data/tuong_tac_fb') && opts?.method === 'POST') {
      interactionWrites++
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    env: { ...process.env, TRUYEN_THONG_WORKER: 'off', FB_APP_SECRET: secret },
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => ADMIN_USER,
  })
  t.after(() => app.close())

  // Enable with valid pack process -> uses can_bo unit 'tuyen-sinh'
  const enableRes = await app.inject({
    method: 'PUT',
    url: '/api/truyen-thong/cau-hinh',
    headers: { authorization: 'Bearer tok-admin' },
    payload: { bat_kenh_khach: true },
  })
  assert.equal(enableRes.statusCode, 200, enableRes.body)
  assert.equal(troLyCalls.length, 1)
  assert.equal(troLyCalls[0].don_vi, 'tuyen-sinh')

  // Disable module -> succeeds without re-deploying
  const disableRes = await app.inject({
    method: 'PUT',
    url: '/api/truyen-thong/cau-hinh',
    headers: { authorization: 'Bearer tok-admin' },
    payload: { bat_kenh_khach: false },
  })
  assert.equal(disableRes.statusCode, 200, disableRes.body)
  assert.equal(disableRes.json().cauHinh.bat_kenh_khach, false)

  // Webhook while disabled -> 200 { ok: true, ignored: 'kenh-khach-tat' } without processing
  const payload = JSON.stringify({
    object: 'page',
    entry: [{ id: '123', messaging: [{ sender: { id: '999999' }, message: { mid: 'm1', text: 'Xin chào' } }] }],
  })
  const sig = `sha256=${createHmac('sha256', secret).update(payload, 'utf8').digest('hex')}`
  const hookRes = await app.inject({
    method: 'POST',
    url: '/webhook/facebook',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig },
    payload,
  })
  assert.equal(hookRes.statusCode, 200, hookRes.body)
  assert.deepEqual(hookRes.json(), { ok: true, ignored: 'kenh-khach-tat' })
  assert.equal(interactionWrites, 0)
})

// ---------------- Task 5: Flowable-backed customer case, holder cache, claim/reassign ----------------

type FakeRoute =
  | ((path: string, opts?: GwOptions) => unknown | Promise<unknown>)
  | Record<string, unknown>
  | unknown[]
  | string
  | number
  | boolean
  | null

function fakeGw(
  routes: Record<string, FakeRoute>,
  calls: Array<{ method: string; path: string; body?: unknown }> = [],
): GwFn {
  return async (_svc: string, path: string, opts?: GwOptions) => {
    calls.push({ method: opts?.method ?? 'GET', path, body: opts?.body })
    for (const [prefix, handler] of Object.entries(routes)) {
      if (path.startsWith(prefix)) {
        return typeof handler === 'function'
          ? (handler as (p: string, o?: GwOptions) => unknown)(path, opts)
          : handler
      }
    }
    return []
  }
}

const NOOP_LOG = {
  info() {},
  warn() {},
  error() {},
}

function makeDeps(overrides: Partial<HoSoDeps> = {}): HoSoDeps {
  return {
    gw: fakeGw({}),
    svc: 'svc',
    cauHinh: { ...DEFAULT_CAU_HINH, quy_trinh_khach: 'ghi-danh-hoc-vien', che_do: 'sandbox' },
    startRequest: async () => ({ process_instance_id: 'pi-default' }),
    log: NOOP_LOG,
    ...overrides,
  }
}

test('timHoSoMo: trả null khi chưa có hồ sơ hoặc process instance đã đóng (404)', async () => {
  const gwEmpty = fakeGw({ '/data/khach_tu_kenh': [] })
  assert.equal(await timHoSoMo(gwEmpty, 'svc', 's-empty'), null)

  const gwClosed = fakeGw({
    '/data/khach_tu_kenh': [{ id: 'k-old', sender_id: 's-closed', process_instance_id: 'p-closed' }],
    '/workflow/runtime/process-instances/p-closed': () => {
      throw new HttpError(404, 'Not found')
    },
  })
  assert.equal(await timHoSoMo(gwClosed, 'svc', 's-closed'), null)
})

test('timHoSoMo: trả hồ sơ mở kèm người giữ, nhóm candidate và cho phép taskId null khi đang chạy sàng lọc', async () => {
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const gwOpen = fakeGw(
    {
      '/data/khach_tu_kenh': [{ id: 'k1', sender_id: 's1', process_instance_id: 'p1' }],
      '/workflow/runtime/process-instances/p1': { id: 'p1' },
      '/workflow/query/tasks': { data: [{ id: 't1', assignee: 'nv.lan' }] },
      '/workflow/runtime/tasks/t1/identitylinks': [
        { type: 'candidate', group: 'tu-van-quan-1', user: null },
        { type: 'participant', group: null, user: 'tro-ly-tiep-nhan' },
        { type: 'candidate', group: 'tu-van-tuyen-sinh', user: null },
        { type: 'candidate', group: 'tu-van-quan-1', user: null },
      ],
    },
    calls,
  )

  const hoSo = await timHoSoMo(gwOpen, 'svc', 's1')
  assert.deepEqual(hoSo, {
    processInstanceId: 'p1',
    taskId: 't1',
    nguoiGiu: 'nv.lan',
    nhom: ['tu-van-quan-1', 'tu-van-tuyen-sinh'],
    khachId: 'k1',
  })
  assert.ok(calls.some((c) => c.path.includes('process_instance_id=not.is.null')))
  assert.deepEqual(
    calls.find((c) => c.path === '/workflow/query/tasks')?.body,
    { processInstanceId: 'p1', includeProcessVariables: false },
  )

  // Process is alive, but still before userTask -> taskId is null
  const gwScreening = fakeGw({
    '/data/khach_tu_kenh': [{ id: 'k2', sender_id: 's2', process_instance_id: 'p2' }],
    '/workflow/runtime/process-instances/p2': { id: 'p2' },
    '/workflow/query/tasks': { data: [] },
  })
  assert.deepEqual(await timHoSoMo(gwScreening, 'svc', 's2'), {
    processInstanceId: 'p2',
    taskId: null,
    nguoiGiu: '',
    nhom: [],
    khachId: 'k2',
  })
})

test('timHoSoMo: lỗi 5xx/mạng trên Flowable không bị coi là hồ sơ đã đóng mà ném lỗi ra ngoài', async () => {
  const gwErr = fakeGw({
    '/data/khach_tu_kenh': [{ id: 'k1', sender_id: 's1', process_instance_id: 'p1' }],
    '/workflow/runtime/process-instances/p1': () => {
      throw new HttpError(502, 'Gateway down')
    },
  })
  await assert.rejects(() => timHoSoMo(gwErr, 'svc', 's1'), /Gateway down/)
})

test('damBaoHoSo: đã có hồ sơ mở thì không startRequest, chỉ PATCH khach_tu_kenh và trả moi=false', async () => {
  xoaToanBoCacheGiu()
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': (path, opts) => {
        if (opts?.method === 'PATCH') return [{ id: 'k1', process_instance_id: 'p1' }]
        return [{ id: 'k1', sender_id: 's-open', process_instance_id: 'p1', sdt: '', ghi_chu_nho: 'Khách xin gặp người tư vấn' }]
      },
      '/workflow/runtime/process-instances/p1': { id: 'p1' },
      '/workflow/query/tasks': { data: [{ id: 't1', assignee: null }] },
      '/workflow/runtime/tasks/t1/identitylinks': [{ type: 'candidate', group: 'tu-van-quan-1' }],
    },
    calls,
  )

  const deps = makeDeps({
    gw,
    startRequest: async () => {
      throw new Error('startRequest must not be called when an open case exists')
    },
  })

  const res = await damBaoHoSo(deps, {
    senderId: 's-open',
    hoTen: 'Nguyễn An',
    sdt: '0901234567',
    sanPham: 'IELTS 6.5',
    chiNhanh: 'Quận 1',
    nhuCau: 'Muốn đăng ký lớp tối',
    nguonKenh: 'messenger',
    baiId: null,
    lyDo: { lyDo: 'de-sdt', moTa: 'Khách để lại số điện thoại' },
  })

  assert.equal(res.moi, false)
  assert.deepEqual(res.hoSo, {
    processInstanceId: 'p1',
    taskId: 't1',
    nguoiGiu: '',
    nhom: ['tu-van-quan-1'],
    khachId: 'k1',
  })

  const patchCall = calls.find((c) => c.method === 'PATCH' && c.path === '/data/khach_tu_kenh?id=eq.k1')
  assert.ok(patchCall, 'must PATCH existing khach_tu_kenh row')
  const patchBody = patchCall.body as Record<string, unknown>
  assert.equal(patchBody.sdt, '0901234567')
  assert.match(String(patchBody.ghi_chu_nho), /Khách xin gặp người tư vấn/)
  assert.match(String(patchBody.ghi_chu_nho), /Khách để lại số điện thoại/)

  // Calling again with empty sdt must NOT erase existing sdt
  calls.length = 0
  await damBaoHoSo(deps, {
    senderId: 's-open',
    hoTen: 'Nguyễn An',
    sdt: '   ',
    sanPham: 'IELTS 6.5',
    chiNhanh: 'Quận 1',
    nhuCau: 'Hỏi thêm',
    nguonKenh: 'messenger',
    baiId: null,
    lyDo: { lyDo: 'bi-chan', moTa: 'Trả lời tự động bị Quy chế giữ lại: giảm giá 40%' },
  })
  const patch2 = calls.find((c) => c.method === 'PATCH' && c.path === '/data/khach_tu_kenh?id=eq.k1')
  assert.ok(patch2)
  assert.equal('sdt' in (patch2.body as Record<string, unknown>), false)
})

test('damBaoHoSo: không có hồ sơ mở thì startRequest với initiator tro-ly-tiep-nhan, sdt rỗng được, mặc định trường bắt buộc', async () => {
  xoaToanBoCacheGiu()
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const capturedStarts: Array<{ svc: string; username: string; defId: string; values: Record<string, unknown> }> = []

  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': (_path, opts) => {
        if (opts?.method === 'POST') return [{ id: 'k-new', process_instance_id: 'pi-new' }]
        return []
      },
      '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
        data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
      },
      '/workflow/query/tasks': { data: [{ id: 't-new', assignee: null }] },
      '/workflow/runtime/tasks/t-new/identitylinks': [{ type: 'candidate', group: 'tu-van-tuyen-sinh' }],
    },
    calls,
  )

  const deps = makeDeps({
    gw,
    startRequest: async (svc, username, defId, values) => {
      capturedStarts.push({ svc, username, defId, values: values as Record<string, unknown> })
      return { process_instance_id: 'pi-new' }
    },
  })

  const res = await damBaoHoSo(deps, {
    senderId: 'sandbox_101',
    hoTen: '  ',
    sdt: '  ',
    sanPham: '',
    chiNhanh: '',
    nhuCau: 'Tôi muốn gặp người tư vấn',
    nguonKenh: 'sandbox-chat',
    baiId: null,
    lyDo: { lyDo: 'can-nguoi', moTa: 'Khách xin gặp người tư vấn' },
  })

  assert.equal(res.moi, true)
  assert.deepEqual(res.hoSo, {
    processInstanceId: 'pi-new',
    taskId: 't-new',
    nguoiGiu: '',
    nhom: ['tu-van-tuyen-sinh'],
    khachId: 'k-new',
  })

  assert.equal(capturedStarts.length, 1)
  const capturedStart = capturedStarts[0]
  assert.equal(capturedStart.username, TRO_LY)
  assert.equal(capturedStart.defId, 'ghi-danh-hoc-vien:3:def-3')
  assert.equal(capturedStart.values.hoTenKhach, 'Khách từ Facebook')
  assert.equal(capturedStart.values.sanPham, 'Chưa rõ')
  assert.equal(capturedStart.values.chiNhanh, 'Chưa rõ')
  assert.equal(capturedStart.values.sdt, '')
  assert.equal(capturedStart.values.title, 'Khách Khách từ Facebook - Chưa rõ')
  assert.equal(capturedStart.values.senderId, 'sandbox_101')
  assert.equal(capturedStart.values.lyDoCanNguoi, 'Khách xin gặp người tư vấn')
  assert.equal(capturedStart.values.baiId, '')

  const postCall = calls.find((c) => c.method === 'POST' && c.path === '/data/khach_tu_kenh')
  assert.ok(postCall, 'must POST new khach_tu_kenh row')
  const postBody = postCall.body as Record<string, unknown>
  assert.equal(postBody.process_instance_id, 'pi-new')
  assert.equal(postBody.giai_doan, 'da-mo-ho-so')
  assert.equal(postBody.nguoi_phu_trach, '')
  assert.equal(postBody.quy_trinh, 'ghi-danh-hoc-vien')
  assert.equal(postBody.che_do, 'sandbox')
})

test('damBaoHoSo: có dòng khách tiềm năng chưa có process_instance_id thì PATCH gắn hồ sơ mới, không tạo trùng', async () => {
  xoaToanBoCacheGiu()
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const startValuesList: Array<Record<string, unknown>> = []

  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': (path, opts) => {
        if (opts?.method === 'PATCH') return [{ id: 'k-prospect', process_instance_id: 'pi-2' }]
        if (!path.includes('process_instance_id=not.is.null')) {
          return [{ id: 'k-prospect', sender_id: '26184736251234', process_instance_id: null, ghi_chu_nho: 'Hỏi học phí' }]
        }
        return []
      },
      '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
        data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
      },
      '/workflow/query/tasks': { data: [{ id: 't-2', assignee: null }] },
      '/workflow/runtime/tasks/t-2/identitylinks': [{ type: 'candidate', group: 'tu-van-quan-1' }],
    },
    calls,
  )

  const deps = makeDeps({
    gw,
    cauHinh: { ...DEFAULT_CAU_HINH, quy_trinh_khach: 'ghi-danh-hoc-vien', che_do: 'facebook' },
    startRequest: async (_s, _u, _d, values) => {
      startValuesList.push(values as Record<string, unknown>)
      return { process_instance_id: 'pi-2' }
    },
  })

  const res = await damBaoHoSo(deps, {
    senderId: '26184736251234',
    hoTen: 'Trần Minh',
    sdt: '0912345678',
    sanPham: 'IELTS Intensive',
    chiNhanh: 'Quận 1',
    nhuCau: 'Đăng ký học tối',
    nguonKenh: 'messenger',
    baiId: '11111111-1111-1111-1111-111111111111',
    lyDo: { lyDo: 'de-sdt', moTa: 'Khách để lại số điện thoại' },
  })

  assert.equal(res.moi, true)
  assert.equal(res.hoSo.khachId, 'k-prospect')
  assert.equal(startValuesList[0]?.title, 'Khách Trần Minh (0912345678) - IELTS Intensive')
  assert.equal(calls.some((c) => c.method === 'POST' && c.path === '/data/khach_tu_kenh'), false)
  const patch = calls.find((c) => c.method === 'PATCH' && c.path === '/data/khach_tu_kenh?id=eq.k-prospect')
  assert.ok(patch)
  const body = patch.body as Record<string, unknown>
  assert.equal(body.process_instance_id, 'pi-2')
  assert.equal(body.giai_doan, 'da-mo-ho-so')
  assert.equal(body.nguoi_phu_trach, '')
  assert.equal(body.sdt, '0912345678')
  assert.match(String(body.ghi_chu_nho), /Hỏi học phí/)
  assert.match(String(body.ghi_chu_nho), /Khách để lại số điện thoại/)
})

test('damBaoHoSo: quy trình chưa triển khai → ném HttpError 422 và không ghi khach_tu_kenh', async () => {
  xoaToanBoCacheGiu()
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': [],
      '/workflow/repository/process-definitions': { data: [] },
    },
    calls,
  )

  const deps = makeDeps({
    gw,
    startRequest: async () => {
      throw new Error('must not start when definition missing')
    },
  })

  await assert.rejects(
    () =>
      damBaoHoSo(deps, {
        senderId: 's-nodef',
        hoTen: 'Khách A',
        sdt: '',
        sanPham: 'Khóa A',
        chiNhanh: 'Quận 1',
        nhuCau: 'Hỏi tư vấn',
        nguonKenh: 'messenger',
        baiId: null,
        lyDo: { lyDo: 'can-nguoi', moTa: 'Khách xin gặp người tư vấn' },
      }),
    (err: unknown) => err instanceof HttpError && err.status === 422,
  )
  assert.equal(calls.some((c) => c.method === 'POST' || c.method === 'PATCH'), false)
})

test('nhanViec: đã có người khác giữ → da-co-nguoi, không gọi claim', async () => {
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const gw = fakeGw(
    {
      '/workflow/runtime/tasks/t1': { id: 't1', assignee: 'nv.b' },
    },
    calls,
  )

  const result = await nhanViec(gw, 'svc', 't1', 'nv.a', 's-1')
  assert.equal(result, 'da-co-nguoi')
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
})

test('nhanViec: người đang giữ là chính mình → ok không gọi claim; chưa ai giữ → claim và bắt 409', async () => {
  const sameCalls: Array<{ method: string; path: string; body?: unknown }> = []
  const gwSame = fakeGw({ '/workflow/runtime/tasks/t1': { id: 't1', assignee: 'nv.a' } }, sameCalls)
  assert.equal(await nhanViec(gwSame, 'svc', 't1', 'nv.a'), 'ok')
  assert.equal(sameCalls.filter((c) => c.method === 'POST').length, 0)

  // Unassigned -> claim succeeds
  const claimCalls: Array<{ method: string; path: string; body?: unknown }> = []
  const gwFree = fakeGw(
    {
      '/workflow/runtime/tasks/t2': (_p, opts) => (opts?.method === 'POST' ? null : { id: 't2', assignee: null }),
    },
    claimCalls,
  )
  assert.equal(await nhanViec(gwFree, 'svc', 't2', 'nv.a', 's-2'), 'ok')
  const postClaim = claimCalls.find((c) => c.method === 'POST')
  assert.deepEqual(postClaim?.body, { action: 'claim', assignee: 'nv.a' })

  // Direct 409 HttpError -> da-co-nguoi
  const gw409Direct = fakeGw({
    '/workflow/runtime/tasks/t3': (_p, opts) => {
      if (opts?.method === 'POST') throw new HttpError(409, 'Already claimed')
      return { id: 't3', assignee: null }
    },
  })
  assert.equal(await nhanViec(gw409Direct, 'svc', 't3', 'nv.a'), 'da-co-nguoi')

  // Real gw() style 409 wrapped as HttpError(502) with detail '-> 409' -> da-co-nguoi
  const gw409Upstream = fakeGw({
    '/workflow/runtime/tasks/t4': (_p, opts) => {
      if (opts?.method === 'POST') {
        const err = new HttpError(502, 'Nền tảng từ chối yêu cầu')
        err.detail = 'POST /workflow/runtime/tasks/t4 -> 409 {"message":"Task already claimed"}'
        throw err
      }
      return { id: 't4', assignee: null }
    },
  })
  assert.equal(await nhanViec(gw409Upstream, 'svc', 't4', 'nv.a'), 'da-co-nguoi')
})

test('boNhan và giaoLai gọi đúng claim null / claim toUser và xóa cache người giữ', async () => {
  xoaToanBoCacheGiu()
  let currentAssignee: string | null = 'nv.a'
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': [{ id: 'k1', sender_id: 's-giao', process_instance_id: 'p1' }],
      '/workflow/runtime/process-instances/p1': { id: 'p1' },
      '/workflow/query/tasks': () => ({ data: [{ id: 't1', assignee: currentAssignee }] }),
      '/workflow/runtime/tasks/t1/identitylinks': [{ type: 'candidate', group: 'tu-van' }],
      '/workflow/runtime/tasks/t1': (_p, opts) => {
        if (opts?.method === 'POST') {
          currentAssignee = (opts.body as { assignee: string | null }).assignee
          return null
        }
        return { id: 't1', assignee: currentAssignee }
      },
    },
    calls,
  )

  // Warm cache
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-giao', { now: 1_000 }), { coHoSoMo: true, nguoiGiu: 'nv.a' })

  // boNhan clears cache and sends assignee: null
  calls.length = 0
  await boNhan(gw, 'svc', 't1', 's-giao')
  assert.deepEqual(calls, [{ method: 'POST', path: '/workflow/runtime/tasks/t1', body: { action: 'claim', assignee: null } }])
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-giao', { now: 2_000 }), { coHoSoMo: true, nguoiGiu: '' })

  // giaoLai unclaims then claims toUser and clears cache
  calls.length = 0
  await giaoLai(gw, 'svc', 't1', 'nv.c', 's-giao')
  assert.deepEqual(calls, [
    { method: 'POST', path: '/workflow/runtime/tasks/t1', body: { action: 'claim', assignee: null } },
    { method: 'POST', path: '/workflow/runtime/tasks/t1', body: { action: 'claim', assignee: 'nv.c' } },
  ])
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-giao', { now: 3_000 }), { coHoSoMo: true, nguoiGiu: 'nv.c' })
})

test('nguoiGiu: lỗi gw → coi như có người giữ (?) và không lưu cache lỗi', async () => {
  xoaToanBoCacheGiu()
  let shouldFail = true
  let warnCalls = 0
  const gw: GwFn = async (_svc, path) => {
    if (shouldFail) throw new Error('ECONNREFUSED')
    if (path.startsWith('/data/khach_tu_kenh')) return []
    return []
  }

  const first = await nguoiGiu(gw, 'svc', 's-err', {
    now: 10_000,
    log: { info() {}, error() {}, warn() { warnCalls++ } },
  })
  assert.deepEqual(first, { coHoSoMo: true, nguoiGiu: '?' })
  assert.equal(warnCalls, 1)

  // Once Flowable recovers, immediately succeeds (error was NOT cached)
  shouldFail = false
  const second = await nguoiGiu(gw, 'svc', 's-err', { now: 11_000 })
  assert.deepEqual(second, { coHoSoMo: false, nguoiGiu: '' })
})

test('nguoiGiu dùng cache 30s, hết hạn sau 30s và xoaCacheGiu làm mới ngay', async () => {
  xoaToanBoCacheGiu()
  let queryCount = 0
  let assignee: string | null = null
  const gw = fakeGw({
    '/data/khach_tu_kenh': () => {
      queryCount++
      return [{ id: 'k1', sender_id: 's-cache', process_instance_id: 'p1' }]
    },
    '/workflow/runtime/process-instances/p1': { id: 'p1' },
    '/workflow/query/tasks': () => ({ data: [{ id: 't1', assignee }] }),
    '/workflow/runtime/tasks/t1/identitylinks': [],
  })

  const t0 = 100_000
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-cache', { now: t0 }), { coHoSoMo: true, nguoiGiu: '' })
  assert.equal(queryCount, 1)

  // Within 30s TTL -> served from cache without calling gw
  assignee = 'nv.a'
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-cache', { now: t0 + CACHE_GIU_TTL_MS - 1 }), { coHoSoMo: true, nguoiGiu: '' })
  assert.equal(queryCount, 1)

  // Explicit cache invalidation -> refreshes immediately even within 30s
  xoaCacheGiu('s-cache')
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-cache', { now: t0 + CACHE_GIU_TTL_MS - 1 }), { coHoSoMo: true, nguoiGiu: 'nv.a' })
  assert.equal(queryCount, 2)

  // After 30s TTL expires -> refreshes automatically
  assignee = 'nv.b'
  assert.deepEqual(
    await nguoiGiu(gw, 'svc', 's-cache', { now: t0 + CACHE_GIU_TTL_MS - 1 + CACHE_GIU_TTL_MS }),
    { coHoSoMo: true, nguoiGiu: 'nv.b' },
  )
  assert.equal(queryCount, 3)
})

test('damBaoHoSo: hồ sơ cũ đã đóng (404) thì lập hồ sơ mới, giữ nguyên dòng cũ và làm mới cache nguoiGiu', async () => {
  xoaToanBoCacheGiu()
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  let activePid: string | null = null

  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': (path, opts) => {
        if (opts?.method === 'POST') {
          activePid = (opts.body as { process_instance_id: string }).process_instance_id
          return [{ id: 'k-new-2', process_instance_id: activePid }]
        }
        if (path.includes('process_instance_id=is.null')) return []
        if (activePid) return [{ id: 'k-new-2', sender_id: 's-reopen', process_instance_id: activePid }]
        return [{ id: 'k-old-closed', sender_id: 's-reopen', process_instance_id: 'p-old' }]
      },
      '/workflow/runtime/process-instances/p-old': () => {
        throw new HttpError(404, 'Process ended')
      },
      '/workflow/runtime/process-instances/p-new-2': { id: 'p-new-2' },
      '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
        data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
      },
      '/workflow/query/tasks': { data: [{ id: 't-new-2', assignee: null }] },
      '/workflow/runtime/tasks/t-new-2/identitylinks': [{ type: 'candidate', group: 'tu-van-tuyen-sinh' }],
    },
    calls,
  )

  // Warm cache: closed case -> coHoSoMo=false (NOT fail-closed!)
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-reopen', { now: 50_000 }), { coHoSoMo: false, nguoiGiu: '' })

  const res = await damBaoHoSo(
    makeDeps({
      gw,
      startRequest: async () => ({ process_instance_id: 'p-new-2' }),
    }),
    {
      senderId: 's-reopen',
      hoTen: 'Lê Hoa',
      sdt: '',
      sanPham: 'Giao tiếp',
      chiNhanh: 'Bình Thạnh',
      nhuCau: 'Học tiếp khóa mới',
      nguonKenh: 'messenger',
      baiId: '   ',
      lyDo: { lyDo: 'cham-soc', moTa: 'Khách đang chăm sóc nhắn lại' },
    },
  )

  assert.equal(res.moi, true)
  assert.equal(res.hoSo.processInstanceId, 'p-new-2')
  assert.equal(res.hoSo.khachId, 'k-new-2')
  // Preserved closed row (no PATCH on k-old-closed), inserted new row with bai_id=null
  assert.equal(calls.some((c) => c.method === 'PATCH'), false)
  const post = calls.find((c) => c.method === 'POST' && c.path === '/data/khach_tu_kenh')
  assert.ok(post)
  assert.equal((post.body as Record<string, unknown>).bai_id, null)

  // Cache was cleared by damBaoHoSo -> nguoiGiu immediately sees new open case even within 30s
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-reopen', { now: 51_000 }), { coHoSoMo: true, nguoiGiu: '' })
})

test('nhanViec: ném lại lỗi không phải 409 và xóa cache người giữ khi claim thành công', async () => {
  xoaToanBoCacheGiu()
  let assignee: string | null = null
  const gw = fakeGw({
    '/data/khach_tu_kenh': [{ id: 'k1', sender_id: 's-claim', process_instance_id: 'p1' }],
    '/workflow/runtime/process-instances/p1': { id: 'p1' },
    '/workflow/query/tasks': () => ({ data: [{ id: 't-claim', assignee }] }),
    '/workflow/runtime/tasks/t-claim/identitylinks': [],
    '/workflow/runtime/tasks/t-claim': (_p, opts) => {
      if (opts?.method === 'POST') {
        assignee = (opts.body as { assignee: string | null }).assignee
        return null
      }
      return { id: 't-claim', assignee }
    },
    '/workflow/runtime/tasks/t-500': (_p, opts) => {
      if (opts?.method === 'POST') throw new HttpError(500, 'Flowable internal error')
      return { id: 't-500', assignee: null }
    },
  })

  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-claim', { now: 20_000 }), { coHoSoMo: true, nguoiGiu: '' })
  assert.equal(await nhanViec(gw, 'svc', 't-claim', 'nv.minh', 's-claim'), 'ok')
  assert.deepEqual(await nguoiGiu(gw, 'svc', 's-claim', { now: 21_000 }), { coHoSoMo: true, nguoiGiu: 'nv.minh' })

  await assert.rejects(() => nhanViec(gw, 'svc', 't-500', 'nv.minh'), /Flowable internal error/)
})

test('damBaoHoSo: không tái sử dụng dòng prospect cũ hơn hồ sơ đã đóng để timHoSoMo luôn thấy hồ sơ mới', async () => {
  xoaToanBoCacheGiu()
  type Row = {
    id: string
    sender_id: string
    ho_ten: string
    sdt: string
    san_pham: string
    chi_nhanh: string
    nhu_cau: string
    process_instance_id: string | null
    ghi_chu_nho: string
    tao_luc: string
  }
  const rows: Row[] = [
    {
      id: 'k-old-prospect',
      sender_id: 's-order',
      ho_ten: 'Khách Cũ',
      sdt: '',
      san_pham: 'IELTS 5.0',
      chi_nhanh: 'Quận 1',
      nhu_cau: 'Hỏi giá',
      process_instance_id: null,
      ghi_chu_nho: 'Hỏi lần đầu',
      tao_luc: '2026-12-18T08:00:00.000Z',
    },
    {
      id: 'k-closed-newer',
      sender_id: 's-order',
      ho_ten: 'Khách Cũ',
      sdt: '0909111222',
      san_pham: 'IELTS 6.5',
      chi_nhanh: 'Quận 1',
      nhu_cau: 'Đăng ký',
      process_instance_id: 'p-old',
      ghi_chu_nho: 'Đã xong',
      tao_luc: '2026-12-18T09:00:00.000Z',
    },
  ]
  const livePids = new Set<string>()
  const calls: Array<{ method: string; path: string; body?: unknown }> = []

  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': (path, opts) => {
        if (opts?.method === 'POST') {
          const b = opts.body as Record<string, unknown>
          const created: Row = {
            id: `k-new-${rows.length + 1}`,
            sender_id: String(b.sender_id ?? ''),
            ho_ten: String(b.ho_ten ?? ''),
            sdt: String(b.sdt ?? ''),
            san_pham: String(b.san_pham ?? ''),
            chi_nhanh: String(b.chi_nhanh ?? ''),
            nhu_cau: String(b.nhu_cau ?? ''),
            process_instance_id: (b.process_instance_id as string | null) ?? null,
            ghi_chu_nho: String(b.ghi_chu_nho ?? ''),
            tao_luc: '2026-12-18T10:00:00.000Z',
          }
          rows.push(created)
          return [created]
        }
        if (opts?.method === 'PATCH') {
          const idMatch = /id=eq\.([^&]+)/.exec(path)
          const id = idMatch ? decodeURIComponent(idMatch[1]) : ''
          const target = rows.find((r) => r.id === id)
          if (target) Object.assign(target, opts.body as Record<string, unknown>)
          return target ? [target] : []
        }
        let filtered = rows.filter((r) => r.sender_id === 's-order')
        if (path.includes('process_instance_id=not.is.null')) {
          filtered = filtered.filter((r) => r.process_instance_id !== null)
        } else if (path.includes('process_instance_id=is.null')) {
          filtered = filtered.filter((r) => r.process_instance_id === null)
        }
        filtered.sort((a, b) => b.tao_luc.localeCompare(a.tao_luc))
        return filtered.slice(0, 1)
      },
      '/workflow/runtime/process-instances/': (path) => {
        const pid = path.split('/').pop() ?? ''
        if (!livePids.has(pid)) throw new HttpError(404, 'Process ended')
        return { id: pid }
      },
      '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
        data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
      },
      '/workflow/query/tasks': (_p, opts) => {
        const pid = (opts?.body as { processInstanceId?: string })?.processInstanceId
        return { data: pid && livePids.has(pid) ? [{ id: `t-${pid}`, assignee: null }] : [] }
      },
      '/workflow/runtime/tasks/': [{ type: 'candidate', group: 'tu-van-quan-1' }],
    },
    calls,
  )

  const res = await damBaoHoSo(
    makeDeps({
      gw,
      startRequest: async () => {
        livePids.add('p-new')
        return { process_instance_id: 'p-new' }
      },
    }),
    {
      senderId: 's-order',
      hoTen: '',
      sdt: '',
      sanPham: '',
      chiNhanh: '',
      nhuCau: 'Hỏi khóa nâng cao',
      nguonKenh: 'messenger',
      baiId: null,
      lyDo: { lyDo: 'can-nguoi', moTa: 'Khách xin gặp người tư vấn' },
    },
  )

  assert.equal(res.moi, true)
  assert.equal(res.hoSo.processInstanceId, 'p-new')
  // Must NOT have patched the older T1 prospect row (leaving T1 < T2)
  assert.equal(rows.find((r) => r.id === 'k-old-prospect')?.process_instance_id, null)
  // timHoSoMo MUST see the newly opened case
  const open = await timHoSoMo(gw, 'svc', 's-order')
  assert.ok(open, 'timHoSoMo must find the newly opened case')
  assert.equal(open.processInstanceId, 'p-new')
  assert.equal(open.taskId, 't-p-new')
})

test('damBaoHoSo: đầu vào thưa giữ nguyên thông tin thật từ dòng prospect gần nhất và cắt gọn lyDoCanNguoi', async () => {
  xoaToanBoCacheGiu()
  const startValuesList: Array<Record<string, unknown>> = []
  const calls: Array<{ method: string; path: string; body?: unknown }> = []
  const prospect = {
    id: 'k-real',
    sender_id: 's-sparse',
    ho_ten: 'Nguyễn Thu Hà',
    sdt: '0988777666',
    san_pham: 'IELTS 7.0',
    chi_nhanh: 'Quận 1',
    nhu_cau: 'Cần lớp cuối tuần',
    bai_id: '22222222-2222-2222-2222-222222222222',
    process_instance_id: null as string | null,
    ghi_chu_nho: 'Quan tâm IELTS 7.0',
    tao_luc: '2026-12-18T09:30:00.000Z',
  }

  const gw = fakeGw(
    {
      '/data/khach_tu_kenh': (path, opts) => {
        if (opts?.method === 'PATCH') {
          Object.assign(prospect, opts.body as Record<string, unknown>)
          return [prospect]
        }
        if (path.includes('process_instance_id=not.is.null')) {
          return prospect.process_instance_id ? [prospect] : []
        }
        return [prospect]
      },
      '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
        data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
      },
      '/workflow/query/tasks': { data: [{ id: 't-sparse', assignee: null }] },
      '/workflow/runtime/tasks/t-sparse/identitylinks': [{ type: 'candidate', group: 'tu-van-quan-1' }],
    },
    calls,
  )

  const longReason = `   ${'Lý do dài '.repeat(70)}   `
  const res = await damBaoHoSo(
    makeDeps({
      gw,
      startRequest: async (_s, _u, _d, values) => {
        startValuesList.push(values as Record<string, unknown>)
        return { process_instance_id: 'pi-sparse' }
      },
    }),
    {
      senderId: 's-sparse',
      hoTen: '  ',
      sdt: '',
      sanPham: '',
      chiNhanh: ' ',
      nhuCau: '',
      nguonKenh: 'messenger',
      baiId: null,
      lyDo: { lyDo: 'nhan-vien-nhan', moTa: longReason },
    },
  )

  assert.equal(res.moi, true)
  assert.equal(res.hoSo.khachId, 'k-real')
  assert.equal(startValuesList.length, 1)
  const vals = startValuesList[0]
  assert.equal(vals.hoTenKhach, 'Nguyễn Thu Hà')
  assert.equal(vals.sdt, '0988777666')
  assert.equal(vals.sanPham, 'IELTS 7.0')
  assert.equal(vals.chiNhanh, 'Quận 1')
  assert.equal(vals.nhuCau, 'Cần lớp cuối tuần')
  assert.equal(vals.baiId, '22222222-2222-2222-2222-222222222222')
  assert.equal(vals.title, 'Khách Nguyễn Thu Hà (0988777666) - IELTS 7.0')
  assert.equal(String(vals.lyDoCanNguoi), longReason.trim().slice(0, 500))

  // Stored prospect row preserved real data (no placeholder overwrite)
  assert.equal(prospect.ho_ten, 'Nguyễn Thu Hà')
  assert.equal(prospect.sdt, '0988777666')
  assert.equal(prospect.san_pham, 'IELTS 7.0')
  assert.equal(prospect.chi_nhanh, 'Quận 1')
  assert.equal(prospect.nhu_cau, 'Cần lớp cuối tuần')
  assert.equal(prospect.process_instance_id, 'pi-sparse')
})

test('nguoiGiu: xoaCacheGiu xảy ra khi truy vấn đang bay không ghi đè giá trị cũ vào cache', async () => {
  xoaToanBoCacheGiu()
  let assignee: string | null = null
  let queryCount = 0
  let releaseFirst!: () => void
  const firstInFlight = new Promise<void>((resolve) => {
    releaseFirst = resolve
  })
  let markEntered!: () => void
  const entered = new Promise<void>((resolve) => {
    markEntered = resolve
  })

  const gw = fakeGw({
    '/data/khach_tu_kenh': async () => {
      queryCount++
      if (queryCount === 1) {
        markEntered()
        await firstInFlight
      }
      return [{ id: 'k1', sender_id: 's-race', process_instance_id: 'p1' }]
    },
    '/workflow/runtime/process-instances/p1': { id: 'p1' },
    '/workflow/query/tasks': () => ({ data: [{ id: 't1', assignee: queryCount === 1 ? null : assignee }] }),
    '/workflow/runtime/tasks/t1/identitylinks': [],
  })

  const p1 = nguoiGiu(gw, 'svc', 's-race', { now: 1_000 })
  await entered
  // State changes and cache is invalidated while p1 is still in-flight
  assignee = 'nv.moi'
  xoaCacheGiu('s-race')
  releaseFirst()

  const r1 = await p1
  assert.deepEqual(r1, { coHoSoMo: true, nguoiGiu: '' })
  // Next call within 30s must NOT see stale cached '' — it must re-query and return 'nv.moi'
  const r2 = await nguoiGiu(gw, 'svc', 's-race', { now: 2_000 })
  assert.deepEqual(r2, { coHoSoMo: true, nguoiGiu: 'nv.moi' })
  assert.equal(queryCount, 2)
})

test('damBaoHoSo: hai yêu cầu đồng thời cùng senderId chỉ startRequest đúng một lần', async () => {
  xoaToanBoCacheGiu()
  const rows: Array<Record<string, unknown>> = []
  let startCount = 0

  const gw = fakeGw({
    '/data/khach_tu_kenh': (path, opts) => {
      if (opts?.method === 'POST') {
        const row = { id: `k-${rows.length + 1}`, ...(opts.body as Record<string, unknown>), tao_luc: new Date().toISOString() }
        rows.push(row)
        return [row]
      }
      if (opts?.method === 'PATCH') {
        const idMatch = /id=eq\.([^&]+)/.exec(path)
        const id = idMatch ? decodeURIComponent(idMatch[1]) : ''
        const found = rows.find((r) => r.id === id)
        if (found) Object.assign(found, opts.body as Record<string, unknown>)
        return found ? [found] : []
      }
      if (path.includes('process_instance_id=not.is.null')) {
        return rows.filter((r) => r.process_instance_id != null).slice(-1)
      }
      return rows.slice(-1)
    },
    '/workflow/runtime/process-instances/': { id: 'pi-once' },
    '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
      data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
    },
    '/workflow/query/tasks': { data: [{ id: 't-once', assignee: null }] },
    '/workflow/runtime/tasks/t-once/identitylinks': [{ type: 'candidate', group: 'tu-van-quan-1' }],
  })

  const deps = makeDeps({
    gw,
    startRequest: async () => {
      startCount++
      await new Promise((r) => setTimeout(r, 20))
      return { process_instance_id: 'pi-once' }
    },
  })

  const inputBase = {
    senderId: 's-concurrent',
    hoTen: 'Phạm Hùng',
    sdt: '0901234567',
    sanPham: 'IELTS 6.5',
    chiNhanh: 'Quận 1',
    nhuCau: 'Đăng ký',
    nguonKenh: 'messenger',
    baiId: null,
  }

  const [r1, r2] = await Promise.all([
    damBaoHoSo(deps, { ...inputBase, lyDo: { lyDo: 'can-nguoi', moTa: 'Khách xin gặp người tư vấn' } }),
    damBaoHoSo(deps, { ...inputBase, lyDo: { lyDo: 'de-sdt', moTa: 'Khách để lại số điện thoại' } }),
  ])

  assert.equal(startCount, 1)
  assert.equal(r1.moi, true)
  assert.equal(r2.moi, false)
  assert.equal(r1.hoSo.processInstanceId, 'pi-once')
  assert.equal(r2.hoSo.processInstanceId, 'pi-once')
})

test('chuanHoaNhuCau: thay tin nhắn đòi giảm giá / gặp người / ghi chú nội bộ bằng tóm tắt nhu cầu gọn và giữ nguyên nhu cầu thật', () => {
  assert.equal(
    chuanHoaNhuCau('giảm cho em 30% nhé', 'Lập Trình Web Fullstack AI', 'Bình Thạnh TP.HCM'),
    'Tư vấn đăng ký Lập Trình Web Fullstack AI (Bình Thạnh TP.HCM)',
  )
  assert.equal(
    chuanHoaNhuCau('cho em gặp tư vấn viên', 'IELTS 6.5', 'Chưa rõ'),
    'Tư vấn đăng ký IELTS 6.5',
  )
  assert.equal(
    chuanHoaNhuCau('  ', 'Chưa rõ', 'Chưa rõ'),
    'Tư vấn chương trình phù hợp',
  )
  assert.equal(
    chuanHoaNhuCau('Nhân viên chủ động nhận khách', 'Lập Trình Web Fullstack AI', 'Quận 1'),
    'Tư vấn đăng ký Lập Trình Web Fullstack AI (Quận 1)',
  )
  assert.equal(
    chuanHoaNhuCau('Quản lý giao khách cho nv.linh', 'IELTS 6.5', ''),
    'Tư vấn đăng ký IELTS 6.5',
  )
  assert.equal(
    chuanHoaNhuCau('Đến hạn gọi điện chăm sóc khách hàng', 'Chưa rõ', 'Quận 1'),
    'Tư vấn chương trình phù hợp',
  )
  assert.equal(
    chuanHoaNhuCau('Khách đề nghị giảm giá ngoài bảng giá chuẩn', 'IELTS 6.5', 'Quận 1'),
    'Tư vấn đăng ký IELTS 6.5 (Quận 1)',
  )
  assert.equal(
    chuanHoaNhuCau('Khách xin gặp người tư vấn', 'Chưa rõ', 'Chưa rõ'),
    'Tư vấn chương trình phù hợp',
  )
  assert.equal(
    chuanHoaNhuCau('Muốn học tối 2-4-6 để thi IELTS 6.5', 'IELTS 6.5', 'Quận 1'),
    'Muốn học tối 2-4-6 để thi IELTS 6.5',
  )
})

test('damBaoHoSo: chuẩn hóa nhuCau khi tin kích hoạt là đòi giảm giá và ưu tiên giữ nhu_cau thật đã lưu trước đó', async () => {
  xoaToanBoCacheGiu()
  const startedValues: Array<Record<string, unknown>> = []

  // Case A: Prospect row already holds genuine customer need; incoming trigger is a discount request
  const prospectWithRealNeed = {
    id: 'k-real-need',
    sender_id: 's-keep-need',
    ho_ten: 'Trần Minh',
    sdt: '0901112222',
    san_pham: 'IELTS 6.5',
    chi_nhanh: 'Quận 1',
    nhu_cau: 'Muốn học tối 2-4-6 để thi IELTS 6.5',
    process_instance_id: null as string | null,
    ghi_chu_nho: '',
  }
  const gwA = fakeGw({
    '/data/khach_tu_kenh': (path, opts) => {
      if (opts?.method === 'PATCH') {
        Object.assign(prospectWithRealNeed, opts.body as Record<string, unknown>)
        return [prospectWithRealNeed]
      }
      if (path.includes('process_instance_id=not.is.null')) return []
      return [prospectWithRealNeed]
    },
    '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
      data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
    },
    '/workflow/query/tasks': { data: [{ id: 't-a', assignee: null }] },
    '/workflow/runtime/tasks/t-a/identitylinks': [{ type: 'candidate', group: 'tu-van-quan-1' }],
  })
  await damBaoHoSo(
    makeDeps({
      gw: gwA,
      startRequest: async (_s, _u, _d, values) => {
        startedValues.push(values as Record<string, unknown>)
        return { process_instance_id: 'pi-a' }
      },
    }),
    {
      senderId: 's-keep-need',
      hoTen: 'Trần Minh',
      sdt: '0901112222',
      sanPham: 'IELTS 6.5',
      chiNhanh: 'Quận 1',
      nhuCau: 'giảm cho em 30% nhé',
      nguonKenh: 'sandbox-chat',
      baiId: null,
      lyDo: { lyDo: 'can-nguoi', moTa: 'Khách đề nghị giảm giá ngoài bảng giá chuẩn' },
    },
  )
  assert.equal(startedValues[0]?.nhuCau, 'Muốn học tối 2-4-6 để thi IELTS 6.5')
  assert.equal(prospectWithRealNeed.nhu_cau, 'Muốn học tối 2-4-6 để thi IELTS 6.5')

  // Case B: No genuine stored need; incoming trigger is a discount request -> clean summary
  const gwB = fakeGw({
    '/data/khach_tu_kenh': (_path, opts) => {
      if (opts?.method === 'POST') return [{ id: 'k-b', process_instance_id: 'pi-b' }]
      return []
    },
    '/workflow/repository/process-definitions?key=ghi-danh-hoc-vien&latest=true': {
      data: [{ id: 'ghi-danh-hoc-vien:3:def-3', key: 'ghi-danh-hoc-vien' }],
    },
    '/workflow/query/tasks': { data: [{ id: 't-b', assignee: null }] },
    '/workflow/runtime/tasks/t-b/identitylinks': [{ type: 'candidate', group: 'tu-van-tuyen-sinh' }],
  })
  await damBaoHoSo(
    makeDeps({
      gw: gwB,
      startRequest: async (_s, _u, _d, values) => {
        startedValues.push(values as Record<string, unknown>)
        return { process_instance_id: 'pi-b' }
      },
    }),
    {
      senderId: 's-no-need',
      hoTen: 'Lê Khoa',
      sdt: '0909888777',
      sanPham: 'Lập Trình Web Fullstack AI',
      chiNhanh: 'Bình Thạnh TP.HCM',
      nhuCau: 'giảm cho em 30% nhé',
      nguonKenh: 'sandbox-chat',
      baiId: null,
      lyDo: { lyDo: 'can-nguoi', moTa: 'Khách đề nghị giảm giá ngoài bảng giá chuẩn' },
    },
  )
  assert.equal(startedValues[1]?.nhuCau, 'Tư vấn đăng ký Lập Trình Web Fullstack AI (Bình Thạnh TP.HCM)')
})
