// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validatePackage } from '../../workflow/validate.ts'
import { BASE_SOURCES } from '../../../test/support/test-sources.ts'
import { publishHandler } from '../worker.ts'
import { xoaCacheNhomTuVan } from '../routes-kenh-khach.ts'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'

const BPMN_URL = new URL('../../../processes/doanh-nghiep/duyet-truyen-thong.bpmn20.xml', import.meta.url)
const DMN_URL = new URL('../../../processes/doanh-nghiep/duyet-truyen-thong.dieu-kien.dmn', import.meta.url)

test('duyet-truyen-thong.bpmn20.xml + DMN passes Flowable allow-list validator with Marketing approver & facebook-publish -> issue-document', () => {
  const xml = readFileSync(BPMN_URL, 'utf8')
  const dmn = readFileSync(DMN_URL, 'utf8')
  const res = validatePackage({ bpmn: xml, dmns: [dmn] }, BASE_SOURCES)
  assert.equal(res.key, 'duyet-truyen-thong')
  assert.ok(res.key.length <= 22)
  assert.match(xml, /flowable:candidateGroups="tp-mkt"/)
  assert.match(xml, /duyetTruyenThong_dieuKien/)
  assert.match(xml, /flowable:topic="facebook-publish"/)
  assert.match(xml, /flowable:topic="issue-document"/)
})

test('publishHandler in sandbox mode marks bai da-dang with sbx_post_ id and returns Flowable variables', async () => {
  const patches: Array<{ path: string; body: Record<string, unknown> }> = []
  const fakeGw = (async (_svc: string, path: string, opts?: { method?: string; body?: unknown }) => {
    if (path.startsWith('/data/bai_truyen_thong?id=eq.') && (!opts?.method || opts.method === 'GET')) {
      return [{
        id: '11111111-2222-3333-4444-555555555555',
        brief: 'Ra mắt gói dịch vụ',
        nguon_slug: 'san_pham',
        san_pham_ids: ['SP-01'],
        san_pham_snapshot: [],
        ban_a: 'Nội dung bản A',
        ban_b: 'Nội dung bản B',
        phuong_an_chon: 'A',
        poster_key: 'truyen-thong/p1.png',
        poster_nguon: 'svg',
        poster_sha256: 'a'.repeat(64),
        kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
        trang_thai: 'cho-duyet',
        che_do: 'sandbox',
        process_instance_id: 'pi-tt-1',
        hop_den_seq: null,
        fb_post_id: null,
        fb_permalink: null,
        loi_dang: null,
        tao_boi: 'nv.kinhdoanh',
        tao_luc: '2026-12-17T00:00:00Z',
        dang_luc: null,
        cap_nhat_luc: '2026-12-17T00:00:00Z',
      }]
    }
    if (path.startsWith('/data/truyen_thong_cau_hinh')) return [{ che_do: 'sandbox', page_id: '', page_name: 'Demo Page' }]
    if (path.startsWith('/data/hop_den?')) return [{ seq: 42 }]
    if (opts?.method === 'PATCH' && path.startsWith('/data/bai_truyen_thong')) {
      patches.push({ path, body: opts.body as Record<string, unknown> })
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const handler = publishHandler(
    { info: () => {}, warn: () => {}, error: () => {} },
    { gw: fakeGw, bffToken: async () => 'svc', getFile: async () => new Response(Buffer.from('png')) },
  )

  const vars = await handler(
    { id: 'job-1', processInstanceId: 'pi-tt-1', processDefinitionId: 'duyet-truyen-thong:1:def1' },
    { baiId: '11111111-2222-3333-4444-555555555555', phuongAnChon: 'B' },
  )

  const fbPostId = vars.find((v) => v.name === 'fbPostId')?.value
  const fbPublished = vars.find((v) => v.name === 'fbPublished')?.value
  assert.equal(typeof fbPostId, 'string')
  assert.match(String(fbPostId), /^sbx_post_/)
  assert.equal(fbPublished, true)
  assert.equal(patches.length, 1)
  assert.equal(patches[0].body.trang_thai, 'da-dang')
  assert.equal(patches[0].body.phuong_an_chon, 'B')
  assert.equal(patches[0].body.hop_den_seq, 42)
})

test('completing tpReview on duyet-truyen-thong patches phuong_an_chon BEFORE Flowable complete, strips phuongAnChon from Flowable variables, and seals truyenThong metadata', async (t) => {
  const xml = readFileSync(BPMN_URL, 'utf8')
  const delivered: Array<Record<string, unknown>> = []
  const callOrder: string[] = []
  let completeVariables: Array<{ name: string; value: unknown }> = []
  let patchedVariant: unknown = null
  const fakeOutbox = {
    stage: async () => 'stage-tt-1',
    confirm: async () => {},
    discard: async () => {},
    markReconciling: async () => {},
    deliverNow: async (_svc: string, payload: Record<string, unknown>) => { delivered.push(payload) },
    start: () => {},
    stop: () => {},
  }

  const leader: AuthUser = {
    token: 'tok-tp',
    id: 'u-tp',
    username: 'tp.kinhdoanh',
    name: 'Trưởng Phòng KD',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'tp-kd'],
    email: 'tp@example.com',
    firstName: 'KD',
    lastName: 'Trưởng Phòng',
    acr: null,
    authTime: null,
    sid: null,
  }

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/runtime/tasks/task-tt-1') {
      if (opts?.method === 'POST') {
        callOrder.push('flowable-complete')
        completeVariables = (opts.body?.variables as Array<{ name: string; value: unknown }>) ?? []
        return null
      }
      return {
        id: 'task-tt-1',
        name: 'Trưởng phòng duyệt bài truyền thông',
        taskDefinitionKey: 'tpReview',
        processInstanceId: 'pi-tt-9',
        processDefinitionId: 'duyet-truyen-thong:1:def1',
        assignee: null,
      }
    }
    if (path === '/workflow/runtime/tasks/task-tt-1/identitylinks') {
      return [{ type: 'candidate', group: 'tp-kd' }]
    }
    if (path.startsWith('/workflow/form/form-data?taskId=task-tt-1')) {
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
              { id: 'bo-sung', name: 'Yêu cầu bổ sung' },
            ],
          },
          { id: 'comment', name: 'Ý kiến', type: 'string', writable: true, required: false },
        ],
      }
    }
    if (path === '/workflow/runtime/process-instances/pi-tt-9/variables') {
      return [
        { name: 'initiator', value: 'nv.kinhdoanh' },
        { name: 'title', value: 'Bài truyền thông Gói Kho Pro' },
        { name: 'baiId', value: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
      ]
    }
    if (path.endsWith('/resourcedata')) {
      return xml
    }
    if (opts?.method === 'PATCH' && path.startsWith('/data/bai_truyen_thong')) {
      callOrder.push('patch-variant')
      patchedVariant = opts.body?.phuong_an_chon ?? null
      return []
    }
    if (path.startsWith('/data/bai_truyen_thong?')) {
      return [{
        id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        phuong_an_chon: 'A',
        ban_a: 'Bản A gốc',
        ban_b: 'Bản B được chọn duyệt',
        poster_key: 'truyen-thong/p.png',
        poster_sha256: 'b'.repeat(64),
        kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
        che_do: 'sandbox',
      }]
    }
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ quy_che_ma: 'quy-che-truyen-thong' }]
    }
    if (path.startsWith('/data/quy_che?ma=eq.quy-che-truyen-thong')) {
      return [{ ma: 'quy-che-truyen-thong', ten: 'Quy chế truyền thông', phien_ban: 2 }]
    }
    if (path.startsWith('/data/quy_che_dieu?ma=eq.quy-che-truyen-thong')) {
      return [
        { ref: 'Điều 1', tieu_de: 'Đúng giá EKG', noi_dung: 'Giá đăng tải phải khớp dữ liệu EKG.', bam: 'abc123' },
      ]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => leader,
    hopDenOutbox: fakeOutbox as unknown as AppDeps['hopDenOutbox'],
  })
  t.after(() => app.close())

  // 1) Top-level phuongAnChon: 'B'
  const res = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-tt-1',
    headers: { authorization: 'Bearer tok-tp' },
    payload: { values: { decision: 'duyet', comment: 'Nội dung tốt, duyệt đăng!' }, phuongAnChon: 'B' },
  })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(callOrder, ['patch-variant', 'flowable-complete'], 'variant must be patched BEFORE Flowable complete')
  assert.equal(patchedVariant, 'B')
  assert.equal(completeVariables.some((v) => v.name === 'phuongAnChon'), false, 'phuongAnChon must not be sent as a Flowable form variable')
  assert.equal(delivered.length, 1)
  assert.equal(delivered[0].quy_trinh, 'duyet-truyen-thong')
  const noiDung = delivered[0].noi_dung as {
    truyenThong?: { phuongAnChon?: string; posterSha256?: string }
    quyChe?: Array<{ ma?: string; ref?: string; phienBan?: number }>
  }
  assert.equal(noiDung.truyenThong?.phuongAnChon, 'B')
  assert.equal(noiDung.truyenThong?.posterSha256, 'b'.repeat(64))
  assert.equal(noiDung.quyChe?.length, 1)
  assert.equal(noiDung.quyChe?.[0]?.ma, 'quy-che-truyen-thong')
  assert.equal(noiDung.quyChe?.[0]?.ref, 'Điều 1')
  assert.equal(noiDung.quyChe?.[0]?.phienBan, 2)

  // 2) Backwards compatibility: values.phuongAnChon: 'B' still patches BEFORE complete and strips from Flowable variables
  callOrder.length = 0
  completeVariables = []
  patchedVariant = null
  const legacyRes = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-tt-1',
    headers: { authorization: 'Bearer tok-tp' },
    payload: { values: { decision: 'duyet', phuongAnChon: 'B', comment: 'Legacy payload' } },
  })
  assert.equal(legacyRes.statusCode, 200, legacyRes.body)
  assert.deepEqual(callOrder, ['patch-variant', 'flowable-complete'])
  assert.equal(patchedVariant, 'B')
  assert.equal(completeVariables.some((v) => v.name === 'phuongAnChon'), false)

  // 3) Invalid phuongAnChon returns 400
  const badVariant = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-tt-1',
    headers: { authorization: 'Bearer tok-tp' },
    payload: { values: { decision: 'duyet' }, phuongAnChon: 'C' },
  })
  assert.equal(badVariant.statusCode, 400)
})

test('when pre-complete bai_truyen_thong PATCH fails, completeTask rejects 503 without staging hop_den, without completing Flowable, and releases passkey touch', async (t) => {
  const xmlWithPasskey = readFileSync(BPMN_URL, 'utf8').replace(
    '<startEvent',
    '<dataObject id="passkeySteps" name="s" itemSubjectRef="xsd:string"><extensionElements><flowable:value>[&quot;tpReview&quot;]</flowable:value></extensionElements></dataObject>\n    <startEvent',
  )
  const callOrder: string[] = []
  let stageCalls = 0
  let completeCalls = 0
  let patchFails = true
  const delivered: Array<Record<string, unknown>> = []
  const fakeOutbox = {
    stage: async () => {
      stageCalls += 1
      callOrder.push('stage-outbox')
      return 'stage-tt-fail'
    },
    confirm: async () => {},
    discard: async () => {},
    markReconciling: async () => {},
    deliverNow: async (_svc: string, payload: Record<string, unknown>) => { delivered.push(payload) },
    start: () => {},
    stop: () => {},
  }

  const leader: AuthUser = {
    token: 'tok-tp-pk',
    id: 'u-tp-pk',
    username: 'tp.kinhdoanh',
    name: 'Trưởng Phòng KD',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'tp-kd'],
    email: 'tp@example.com',
    firstName: 'KD',
    lastName: 'Trưởng Phòng',
    acr: 'passkey',
    authTime: Math.floor(Date.now() / 1000) - 5,
    sid: 'sid-tt-fail-1',
  }

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/runtime/tasks/task-tt-fail') {
      if (opts?.method === 'POST') {
        completeCalls += 1
        callOrder.push('flowable-complete')
        return null
      }
      return {
        id: 'task-tt-fail',
        name: 'Trưởng phòng duyệt bài truyền thông',
        taskDefinitionKey: 'tpReview',
        processInstanceId: 'pi-tt-fail',
        processDefinitionId: 'duyet-truyen-thong:1:def-pk',
        assignee: null,
      }
    }
    if (path === '/workflow/runtime/tasks/task-tt-fail/identitylinks') {
      return [{ type: 'candidate', group: 'tp-kd' }]
    }
    if (path.startsWith('/workflow/form/form-data?taskId=task-tt-fail')) {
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
    if (path === '/workflow/runtime/process-instances/pi-tt-fail/variables') {
      return [
        { name: 'initiator', value: 'nv.kinhdoanh' },
        { name: 'title', value: 'Bài truyền thông lỗi PATCH' },
        { name: 'baiId', value: 'cccccccc-dddd-eeee-ffff-000000000000' },
      ]
    }
    if (path.endsWith('/resourcedata')) return xmlWithPasskey
    if (opts?.method === 'PATCH' && path.startsWith('/data/bai_truyen_thong')) {
      callOrder.push('patch-variant')
      if (patchFails) throw new Error('PostgREST 503 unavailable')
      return []
    }
    if (path.startsWith('/data/bai_truyen_thong?')) {
      return [{
        id: 'cccccccc-dddd-eeee-ffff-000000000000',
        phuong_an_chon: 'A',
        ban_a: 'Bản A',
        ban_b: 'Bản B',
        poster_key: 'truyen-thong/p.png',
        poster_sha256: 'd'.repeat(64),
        kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
        che_do: 'sandbox',
      }]
    }
    if (path.startsWith('/data/truyen_thong_cau_hinh')) return [{ quy_che_ma: 'quy-che-truyen-thong' }]
    if (path.startsWith('/data/quy_che')) return []
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => leader,
    hopDenOutbox: fakeOutbox as unknown as AppDeps['hopDenOutbox'],
  })
  t.after(() => app.close())

  // 1) PATCH fails -> 503 fail-closed, no outbox stage, no Flowable complete
  const failed = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-tt-fail',
    headers: { authorization: 'Bearer tok-tp-pk' },
    payload: { values: { decision: 'duyet', comment: 'Duyệt bản B' }, phuongAnChon: 'B' },
  })
  assert.equal(failed.statusCode, 503, failed.body)
  assert.equal((failed.json() as { message: string }).message, 'Chưa lưu được phương án đăng bài, vui lòng thử lại')
  assert.equal(stageCalls, 0, 'hop_den outbox must not be staged when variant PATCH fails')
  assert.equal(completeCalls, 0, 'Flowable task must not be completed when variant PATCH fails')
  assert.equal(delivered.length, 0)

  // 2) Passkey touch was released, so retrying after PATCH recovers succeeds in order patch -> stage -> complete
  callOrder.length = 0
  patchFails = false
  const recovered = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-tt-fail',
    headers: { authorization: 'Bearer tok-tp-pk' },
    payload: { values: { decision: 'duyet', comment: 'Duyệt bản B' }, phuongAnChon: 'B' },
  })
  assert.equal(recovered.statusCode, 200, recovered.body)
  assert.deepEqual(callOrder, ['patch-variant', 'stage-outbox', 'flowable-complete'])
  assert.equal(stageCalls, 1)
  assert.equal(completeCalls, 1)
})

test('POST /api/tasks/:id blocks approving duyet-truyen-thong when selected variant still has compliance violations', async (t) => {
  const xml = readFileSync(BPMN_URL, 'utf8')
  const mktHead: AuthUser = {
    id: 'u-tp-mkt',
    token: 'tok-mkt',
    username: 'tp.marketing',
    name: 'Trưởng Phòng Marketing',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'truong-marketing'],
    email: 'tp.marketing@example.com',
    firstName: 'Tuấn',
    lastName: 'Phạm Minh',
    acr: null,
    authTime: null,
    sid: null,
  }

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/runtime/tasks/task-tt-bad') {
      return {
        id: 'task-tt-bad',
        name: 'Trưởng phòng Marketing duyệt bài',
        taskDefinitionKey: 'tpReview',
        processInstanceId: 'pi-tt-bad',
        processDefinitionId: 'duyet-truyen-thong:1:def1',
        assignee: null,
      }
    }
    if (path === '/workflow/runtime/tasks/task-tt-bad/identitylinks') {
      return [{ type: 'candidate', group: 'truong-marketing' }]
    }
    if (path.startsWith('/data/bai_truyen_thong?process_instance_id=eq.pi-tt-bad')) {
      return [{
        id: 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff',
        phuong_an_chon: 'A',
        poster_key: 'truyen-thong/p.png',
        kiem_soat: {
          A: { trangThai: 'chan', loi: [{ loai: 'tu-cam', giaTri: 'cam kết 100%', lyDo: 'Chứa từ cấm' }] },
          B: { trangThai: 'hop-le', loi: [] },
        },
      }]
    }
    if (path.endsWith('/resourcedata')) return xml
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => mktHead,
  })
  t.after(() => app.close())

  const res = await app.inject({
    method: 'POST',
    url: '/api/tasks/task-tt-bad',
    headers: { authorization: 'Bearer tok-mkt' },
    payload: { values: { decision: 'duyet', phuongAnChon: 'A' } },
  })
  assert.equal(res.statusCode, 400, res.body)
  assert.match(res.body, /lỗi quy chế/i)
})

test('GET /api/requests/:pid/timeline allows admin/manager to view duyet-truyen-thong initiated by another user', async (t) => {
  const xml = readFileSync(BPMN_URL, 'utf8')
  const admin: AuthUser = {
    id: 'u-admin',
    token: 'tok-admin',
    username: 'quan.tri',
    name: 'Quản trị Hệ thống',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'quan-tri-he-thong', 'ban-giam-doc'],
    email: 'admin@example.com',
    firstName: 'Hệ thống',
    lastName: 'Quản trị',
    acr: null,
    authTime: null,
    sid: null,
  }

  const fakeGw = (async (_tok: string, path: string) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path === '/workflow/history/historic-process-instances/pi-tt-open') {
      return {
        id: 'pi-tt-open',
        processDefinitionId: 'duyet-truyen-thong:1:def1',
        processDefinitionName: 'Duyệt bài truyền thông',
        startTime: '2026-12-17T08:00:00Z',
        endTime: '2026-12-17T08:15:00Z',
        endActivityId: 'end-approved',
      }
    }
    if (path.startsWith('/workflow/history/historic-variable-instances?processInstanceId=pi-tt-open')) {
      return {
        data: [
          { variable: { name: 'initiator', value: 'nv.marketing' } },
          { variable: { name: 'title', value: 'Duyệt bài tuyển sinh IELTS' } },
        ],
      }
    }
    if (path.endsWith('/resourcedata')) return xml
    if (path.startsWith('/data/phieu_du_lieu')) return []
    if (path.startsWith('/data/hop_den')) return []
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => admin,
  })
  t.after(() => app.close())

  const res = await app.inject({
    method: 'GET',
    url: '/api/requests/pi-tt-open/timeline',
    headers: { authorization: 'Bearer tok-admin' },
  })
  assert.equal(res.statusCode, 200, res.body)
  const body = JSON.parse(res.body) as { processInstanceId: string; status: string }
  assert.equal(body.processInstanceId, 'pi-tt-open')
  assert.equal(body.status, 'Đã duyệt')
})

test('POST /api/truyen-thong/bai/:id/sua-ai supports 1-click poster-only, caption-only, and blocks published posts', async (t) => {
  const author: AuthUser = {
    id: 'u-nv',
    token: 'tok-nv',
    username: 'nv.marketing',
    name: 'Nhân viên Marketing',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien'],
    email: 'nv@example.com',
    firstName: 'An',
    lastName: 'Nguyễn',
    acr: null,
    authTime: null,
    sid: null,
  }

  let baiState = {
    id: '11111111-2222-3333-4444-555555555555',
    brief: 'Giới thiệu khóa IELTS Thực Chiến 6.5+',
    nguon_slug: 'chuong_trinh_hoc',
    san_pham_ids: ['KH-01'],
    san_pham_snapshot: [{
      id: 'KH-01',
      ten: 'IELTS Thực Chiến 6.5+',
      gia: 7_500_000,
      giaHienThi: '7.500.000đ',
      uuDai: 'Giảm 10%',
      chiNhanh: 'Quận 1 TP.HCM',
      hotline: '18008866',
      moTa: 'Lộ trình 12 tuần',
      raw: {},
    }],
    ban_a: 'Caption A gốc 7.500.000đ',
    ban_b: 'Caption B gốc 7.500.000đ',
    phuong_an_chon: 'A',
    poster_key: 'truyen-thong/orig.png',
    poster_nguon: 'svg',
    poster_sha256: 'c'.repeat(64),
    kiem_soat: { A: { trangThai: 'hop-le', loi: [] }, B: { trangThai: 'hop-le', loi: [] }, soLoiDaChan: 0 },
    trang_thai: 'nhap',
    che_do: 'sandbox',
    process_instance_id: null,
    hop_den_seq: null,
    fb_post_id: null,
    fb_permalink: null,
    loi_dang: null,
    tao_boi: 'nv.marketing',
    tao_luc: '2026-12-17T00:00:00Z',
    dang_luc: null,
    cap_nhat_luc: '2026-12-17T00:00:00Z',
  }

  let uploadedKeys: string[] = []
  let chatCalls = 0

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) return [{ page_name: 'EduFlow Academy', quy_che_ma: 'quy-che-truyen-thong' }]
    if (path.startsWith('/data/quy_che')) return []
    if (path.startsWith('/data/bai_truyen_thong?id=eq.11111111-2222-3333-4444-555555555555')) {
      if (opts?.method === 'PATCH') {
        baiState = { ...baiState, ...(opts.body as Partial<typeof baiState>) }
        return [baiState]
      }
      return [baiState]
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => author,
    putFile: async (key: string) => { uploadedKeys.push(key) },
    chat: async () => {
      chatCalls += 1
      return {
        role: 'assistant',
        tool_calls: [{
          function: {
            name: 'soan_bai_truyen_thong',
            arguments: JSON.stringify({
              ban_a: 'Caption A mới 7.500.000đ, giảm 10%.',
              ban_b: 'Caption B mới 7.500.000đ, hotline 18008866.',
              mo_ta_anh: 'Fresh modern poster',
              tieu_de_ngan: 'IELTS Thực Chiến 6.5+',
            }),
          },
        }],
      }
    },
  })
  t.after(() => app.close())

  // 1) Poster-only regeneration without gopY preserves caption A/B and skips chat LLM
  const imgOnly = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/bai/11111111-2222-3333-4444-555555555555/sua-ai',
    headers: { authorization: 'Bearer tok-nv' },
    payload: { mucTieu: 'anh' },
  })
  assert.equal(imgOnly.statusCode, 200, imgOnly.body)
  assert.equal(chatCalls, 0)
  assert.equal(uploadedKeys.length, 1)
  const afterImg = JSON.parse(imgOnly.body) as { bai: typeof baiState }
  assert.equal(afterImg.bai.ban_a, 'Caption A gốc 7.500.000đ')
  assert.notEqual(afterImg.bai.poster_key, 'truyen-thong/orig.png')
  const updatedPosterKey = afterImg.bai.poster_key

  // 2) Caption-only regeneration without gopY preserves poster_key and updates A/B
  const capOnly = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/bai/11111111-2222-3333-4444-555555555555/sua-ai',
    headers: { authorization: 'Bearer tok-nv' },
    payload: { mucTieu: 'caption' },
  })
  assert.equal(capOnly.statusCode, 200, capOnly.body)
  assert.equal(chatCalls, 1)
  assert.equal(uploadedKeys.length, 1)
  const afterCap = JSON.parse(capOnly.body) as { bai: typeof baiState }
  assert.match(afterCap.bai.ban_a, /Caption A mới/)
  assert.equal(afterCap.bai.poster_key, updatedPosterKey)

  // 3) Published post refuses regeneration with 400
  baiState = { ...baiState, trang_thai: 'da-dang' }
  const blocked = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/bai/11111111-2222-3333-4444-555555555555/sua-ai',
    headers: { authorization: 'Bearer tok-nv' },
    payload: { mucTieu: 'anh' },
  })
  assert.equal(blocked.statusCode, 400)
})

test('PATCH /api/truyen-thong/bai/:id/bot and POST /api/truyen-thong/bai/:id/phan-hoi-thu-cong control per-post bot and human takeover', async (t) => {
  xoaCacheNhomTuVan()
  const staff: AuthUser = {
    id: 'u-staff',
    token: 'tok-staff',
    username: 'nv.marketing',
    name: 'Nhân viên Marketing',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien', 'tu-van-tuyen-sinh'],
    email: 'nv@example.com',
    firstName: 'An',
    lastName: 'Nguyễn',
    acr: null,
    authTime: null,
    sid: null,
  }

  let botActive = true
  const insertedTuongTac: Array<Record<string, unknown>> = []
  const insertedKhach: Array<Record<string, unknown>> = []

  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) {
      return [{ che_do: 'sandbox', page_id: '', page_name: 'EduFlow', bat_kenh_khach: true, nhom_tiep_khach: 'tu-van-tuyen-sinh' }]
    }
    if (path.startsWith('/data/bai_truyen_thong?id=eq.22222222-3333-4444-5555-666666666666')) {
      if (opts?.method === 'PATCH') {
        botActive = Boolean(opts.body?.bot_hoat_dong)
      }
      return [{
        id: '22222222-3333-4444-5555-666666666666',
        che_do: 'sandbox',
        trang_thai: 'da-dang',
        bot_hoat_dong: botActive,
        san_pham_snapshot: [{ id: 'KH-01', ten: 'IELTS 6.5+' }],
      }]
    }
    if (path === '/data/tuong_tac_fb' && opts?.method === 'POST') {
      insertedTuongTac.push(opts.body ?? {})
      return []
    }
    if (path.startsWith('/data/khach_tu_kenh') && opts?.method === 'POST') {
      insertedKhach.push(opts.body ?? {})
      return []
    }
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => staff,
  })
  t.after(() => app.close())

  // 1) Toggle per-post Bot OFF
  const toggleRes = await app.inject({
    method: 'PATCH',
    url: '/api/truyen-thong/bai/22222222-3333-4444-5555-666666666666/bot',
    headers: { authorization: 'Bearer tok-staff' },
    payload: { botHoatDong: false },
  })
  assert.equal(toggleRes.statusCode, 200, toggleRes.body)
  assert.equal(JSON.parse(toggleRes.body).bai.bot_hoat_dong, false)

  // 2) Send manual Messenger reply with Human Takeover auto-pause enabled
  const manualRes = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/bai/22222222-3333-4444-5555-666666666666/phan-hoi-thu-cong',
    headers: { authorization: 'Bearer tok-staff' },
    payload: {
      loai: 'messenger',
      senderId: 'psid_customer_1',
      senderName: 'Trần Minh',
      noiDung: 'Chào anh Minh, em là tư vấn viên trực tiếp hỗ trợ lịch học ạ!',
      tamDungBot: true,
    },
  })
  assert.equal(manualRes.statusCode, 200, manualRes.body)
  assert.equal(insertedTuongTac.length, 1)
  assert.equal(insertedTuongTac[0].chieu, 'ra')
  assert.equal(insertedTuongTac[0].loai, 'messenger')
  assert.equal(insertedKhach.length, 1)
  assert.equal(insertedKhach[0].sender_id, 'psid_customer_1')
  assert.equal(insertedKhach[0].bot_tam_dung, true)
})

test('media upload validates magic bytes, streams HTTP 206 Range and POST /bai/tu-video creates Video AI draft with Auto-Zoom cues', async (t) => {
  const staff: AuthUser = {
    id: 'u-media',
    token: 'tok-media',
    username: 'nv.marketing',
    name: 'Nhân viên Marketing',
    exp: Math.floor(Date.now() / 1000) + 3600,
    azp: 'placetflow-web',
    roles: ['nhan-vien'],
    email: 'nv@example.com',
    firstName: 'An',
    lastName: 'Nguyễn',
    acr: null,
    authTime: null,
    sid: null,
  }

  const store = new Map<string, { buf: Buffer; mime: string }>()
  const fakeGw = (async (_tok: string, path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (path.startsWith('/data/cau_hinh')) return []
    if (path.startsWith('/data/truyen_thong_cau_hinh')) return [{ che_do: 'sandbox', page_name: 'EduFlow Academy', quy_che_ma: 'quy-che-truyen-thong', tu_cam: [] }]
    if (path.startsWith('/data/truyen_thong_skill')) return []
    if (path.startsWith('/data/quy_che')) return []
    if (path === '/data/bai_truyen_thong' && opts?.method === 'POST') return [opts.body]
    return []
  }) as unknown as typeof import('../../infra/platform.ts').gw

  const app = await buildApp({
    logger: false,
    gw: fakeGw,
    bffToken: async () => 'svc',
    verifyUser: async () => staff,
    putFile: async (key: string, body: BodyInit, type: string) => {
      const bytes = body instanceof Uint8Array ? Buffer.from(body) : Buffer.from(String(body))
      store.set(key, { buf: bytes, mime: type })
    },
    getFile: async (key: string) => {
      const hit = store.get(key)
      if (!hit) return new Response('not found', { status: 404 })
      return new Response(new Uint8Array(hit.buf), { status: 200, headers: { 'content-type': hit.mime } })
    },
  })
  t.after(() => app.close())

  // 1) Reject spoofed bytes claiming image/png
  const badPng = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/media/upload',
    headers: { authorization: 'Bearer tok-media', 'content-type': 'image/png', 'x-file-name': 'fake.png' },
    payload: Buffer.from('not a real png file at all'),
  })
  assert.equal(badPng.statusCode, 400)

  // 2) Accept real MP4 header bytes
  const mp4Bytes = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x01])
  const upVid = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/media/upload',
    headers: { authorization: 'Bearer tok-media', 'content-type': 'video/mp4', 'x-file-name': 'gioi-thieu.mp4' },
    payload: mp4Bytes,
  })
  assert.equal(upVid.statusCode, 200, upVid.body)
  const { item } = JSON.parse(upVid.body) as { item: { key: string; loai: string; mime: string } }
  assert.equal(item.loai, 'video')
  assert.match(item.key, /^truyen-thong\/media\/.+\.mp4$/)

  // 3) Range stream returns 206 Partial Content
  const rangeRes = await app.inject({
    method: 'GET',
    url: `/api/truyen-thong/media?key=${encodeURIComponent(item.key)}`,
    headers: { authorization: 'Bearer tok-media', range: 'bytes=0-7' },
  })
  assert.equal(rangeRes.statusCode, 206)
  assert.equal(rangeRes.headers['content-range'], `bytes 0-7/${mp4Bytes.length}`)
  assert.equal(rangeRes.rawPayload.length, 8)

  // 4) POST /api/truyen-thong/bai/tu-video creates draft with video_meta and 3 fallback cues
  const vidPost = await app.inject({
    method: 'POST',
    url: '/api/truyen-thong/bai/tu-video',
    headers: { authorization: 'Bearer tok-media' },
    payload: { videoItem: item, brief: 'Clip giới thiệu khóa học mới', thoiLuongGiay: 15 },
  })
  assert.equal(vidPost.statusCode, 200, vidPost.body)
  const parsed = JSON.parse(vidPost.body) as { bai: { video_meta: { cues: unknown[]; batAutoZoom: boolean } } }
  assert.equal(parsed.bai.video_meta.batAutoZoom, true)
  assert.equal(parsed.bai.video_meta.cues.length, 3)
})
