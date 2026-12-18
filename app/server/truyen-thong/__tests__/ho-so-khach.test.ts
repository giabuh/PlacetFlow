// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { damBaoTroLy, dienMauChung, TRO_LY } from '../ho-so-khach.ts'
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
  let deployedBpmn: string | null = null
  let deployedDmn: string | null = null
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
      return deployedBpmn ? { data: [{ id: 'tiep-nhan-khach:1:def-ok', key: 'tiep-nhan-khach', deploymentId: 'dep-1' }] } : { data: [] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?key=')) return { total: 0 }
    if (path === '/workflow-dmn/dmn-repository/deployments' && opts?.method === 'POST') {
      const form = opts.form as FormData
      const file = form.get('file') as Blob
      deployedDmn = await file.text()
      return { id: 'dmn-dep-1' }
    }
    if (path.startsWith('/workflow/repository/deployments?deploymentName=tiep-nhan-khach%40') && opts?.method === 'POST') {
      const form = opts.form as FormData
      const file = form.get('file') as Blob
      deployedBpmn = await file.text()
      return { id: 'dep-1' }
    }
    if (path === '/workflow/repository/process-definitions/tiep-nhan-khach%3A1%3Adef-ok/resourcedata') {
      return deployedBpmn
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
  assert.ok(deployedBpmn && deployedBpmn.includes('candidateGroups="le-tan"'))
  assert.ok(deployedDmn && deployedDmn.includes('"le-tan"'))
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
