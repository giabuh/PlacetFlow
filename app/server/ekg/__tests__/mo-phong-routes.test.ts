// SPDX-License-Identifier: Apache-2.0
// The policy simulation routes over a fake gateway: who may run it, the form with the changed amount, two runs per request
// through the deployed table, nothing written, the errors.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { clearDmnCache } from '../dmn-cache.ts'
import type { MoPhongFormResponse, MoPhongRunResponse, QuyCheDetailResponse } from '../types.ts'

const read = (p: string): string => readFileSync(new URL(`../../../processes/${p}`, import.meta.url), 'utf8')
const MUA = read('doanh-nghiep/mua-sam.bpmn20.xml')
const DMN = read('doanh-nghiep/mua-sam.cap-duyet.dmn')
const ADMIN = { username: 'qt', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'u' }
const STAFF = { username: 'nv', roles: ['nhan-vien'], token: 'u' }
// Version 2 of Điều 4 lowers the threshold from 50 to 30 triệu; Điều 9 links to nothing.
const DIEU = [
  { ma: 'qc', phien_ban: 1, ref: 'Điều 4', thu_tu: 1, tieu_de: 'Thẩm quyền', noi_dung: 'Trưởng phòng duyệt đến 50 triệu.', bam: 'a' },
  { ma: 'qc', phien_ban: 1, ref: 'Điều 9', thu_tu: 2, tieu_de: 'Lưu trữ', noi_dung: 'Lưu.', bam: 'c' },
  { ma: 'qc', phien_ban: 2, ref: 'Điều 4', thu_tu: 1, tieu_de: 'Thẩm quyền', noi_dung: 'Trưởng phòng duyệt đến 30 triệu.', bam: 'b' },
  { ma: 'qc', phien_ban: 2, ref: 'Điều 9', thu_tu: 2, tieu_de: 'Lưu trữ', noi_dung: 'Lưu.', bam: 'c' },
]
const LINK = { ma: 'qc', ref: 'Điều 4', loai: 'luat', quy_trinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trang_thai: 'dong-y', nguon: 'nguoi' }
const BUDGETS = [{ unit: 'mkt', label: 'Phòng Marketing', limit: 600e6, headThreshold: 50e6 }, { unit: 'kd', label: 'Phòng Kinh doanh', limit: 200e6, headThreshold: 20e6 }]
const REQUESTS = [
  { key: 'Request:import:1', label: 'Quảng cáo · 02/03/2026', unit: 'mkt', process: 'mua-sam', amount: 35e6, status: 'approved', submittedAt: '2026-03-02', decidedAt: '2026-03-02' },
  { key: 'Request:import:2', label: 'Sự kiện · 05/04/2026', unit: 'mkt', process: 'mua-sam', amount: 10e6, status: 'approved', submittedAt: '2026-04-05', decidedAt: '2026-04-05' },
  { key: 'Request:import:3', label: 'Thiết bị · 06/04/2026', unit: 'kd', process: 'mua-sam', amount: 25e6, status: 'rejected', submittedAt: '2026-04-06', decidedAt: '2026-04-06' },
]
// The table as Flowable runs it (hit policy FIRST), for the fake gateway.
const capDuyet = (v: { cb_found?: boolean; dm_found?: boolean; dm_con_lai: number; dm_nguong_truong_phong: number; soTien: number }): [string, string] => (!v.cb_found ? ['ban-giam-doc', 'Không xác định được đơn vị của người gửi'] : !v.dm_found ? ['ban-giam-doc', 'Đơn vị chưa có ngân sách năm nay']
  : v.dm_con_lai < v.soTien ? ['ban-giam-doc', 'Vượt phần ngân sách còn lại của đơn vị'] : v.dm_nguong_truong_phong < v.soTien ? ['ban-giam-doc', 'Vượt mức Trưởng phòng được duyệt'] : ['truong-phong', ''])

type HarnessDb = {
  requests?: typeof REQUESTS
  flowableDown?: boolean
  hold?: Promise<void>
  entered?: () => void
}

async function harness(t: TestContext, user = ADMIN, db: HarnessDb = {}) {
  clearDmnCache()
  const calls: { execute: Array<{ decisionKey: string; inputVariables: Record<string, unknown> }>; writes: string[] } = { execute: [], writes: [] }
  const gw = async (_tok: string, path: string, opts: GwOptions = {}): Promise<unknown> => {
    const url = new URL(`http://x${path}`)
    const eq = (k: string): string | null => url.searchParams.get(k)?.replace(/^eq\./, '') ?? null
    if (opts.method && opts.method !== 'GET' && path !== '/workflow-dmn/dmn-rule/execute' && path !== '/data/rpc/ekg_mo_phong') calls.writes.push(path)
    if (opts.raw) return path.includes('/process-definitions/') ? MUA : DMN
    if (path.startsWith('/data/cau_hinh?')) return []
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [{ id: 'mua-sam:1:1', key: 'mua-sam', name: 'Mua sắm' }] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { data: [{ deploymentId: 'd1', resourceName: 'cap.dmn' }] }
    if (url.pathname === '/data/quy_che') return [{ ma: 'qc', ten: 'Quy chế chi tiêu', phien_ban: 2, at: 'now' }]
    if (url.pathname === '/data/quy_che_dieu') return DIEU.filter((d) => d.phien_ban === Number(eq('phien_ban')))
    if (url.pathname === '/data/quy_che_lien_ket') return [LINK].filter((l) => !eq('ref') || l.ref === eq('ref'))
    if (path === '/data/rpc/ekg_mo_phong') {
      assert.deepEqual(opts.body, { p: { year: 2026 } })
      return { requests: db.requests ?? REQUESTS, budgets: BUDGETS }
    }
    if (path === '/workflow-dmn/dmn-rule/execute') {
      if (db.flowableDown) throw Object.assign(new Error('Flowable 503'), { status: 503 })
      // As Flowable: a list of typed variables, never an object.
      assert.ok(Array.isArray((opts.body as { inputVariables: Array<{ name: string; type: string; value: number | boolean }> }).inputVariables) && (opts.body as { inputVariables: Array<{ name: string; type: string; value: number | boolean }> }).inputVariables.every((v) => v.name && ['boolean', 'long', 'double'].includes(v.type)))
      const vars = Object.fromEntries((opts.body as { inputVariables: Array<{ name: string; type: string; value: number | boolean }> }).inputVariables.map((v) => [v.name, v.value]))
      calls.execute.push({ decisionKey: (opts.body as { decisionKey: string }).decisionKey, inputVariables: vars })
      if (db.hold) { db.entered!(); await db.hold }
      const [level, reason] = capDuyet(vars as { cb_found?: boolean; dm_found?: boolean; dm_con_lai: number; dm_nguong_truong_phong: number; soTien: number })
      return { resultVariables: [[{ name: 'capDuyet', value: level }, { name: 'lyDoChuyenCap', value: reason }]] }
    }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async () => user, today: () => '2026-11-09' } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST', url: string, payload?: object) => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
  return { call, calls }
}
const ref4 = encodeURIComponent('Điều 4')
const run = (call: Awaited<ReturnType<typeof harness>>['call'], body: object) => call('POST', '/api/quy-che/qc/mo-phong', body)

test('the detail marks the clause linked to a threshold row as one to simulate', async (t) => {
  const { call } = await harness(t)
  const res = await call('GET', '/api/quy-che/qc')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json<QuyCheDetailResponse>().dieu.map((d) => [d.ref, d.moPhong]), [['Điều 4', true], ['Điều 9', false]])
  assert.deepEqual((await call('GET', '/api/quy-che/qc?phienBan=1')).json<QuyCheDetailResponse>().dieu.map((d) => d.moPhong), [false, false], 'an old version is not simulated')
})

test('the form: the year, the units with their values, the changed amount suggested for the unit that had it', async (t) => {
  const { call } = await harness(t)
  const res = await call('GET', `/api/quy-che/qc/mo-phong?ref=${ref4}`)
  assert.equal(res.statusCode, 200, res.body)
  const f = res.json<MoPhongFormResponse>()
  assert.deepEqual([f.ref, f.nam, f.levers, f.goiY], ['Điều 4', 2026, ['nguong'], { cu: 50e6, moi: 30e6, tuPhienBan: 1 }])
  assert.deepEqual(f.donVi.map((d) => [d.donVi, d.ten, d.nguong, d.goiY]), [['mkt', 'Phòng Marketing', 50e6, { nguong: 30e6 }], ['kd', 'Phòng Kinh doanh', 20e6, {}]])
})

test('a run: each request twice through the deployed table, the moves summed, nothing written', async (t) => {
  const { call, calls } = await harness(t)
  const res = await run(call, { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: 30e6 }] })
  assert.equal(res.statusCode, 200, res.body)
  const s = res.json<MoPhongRunResponse>()
  assert.deepEqual([s.nam, s.soDeNghi, s.doiCap, s.len, s.ve, s.tien], [2026, 3, 1, 1, 0, 35e6])
  assert.deepEqual(s.danhSach.map((x) => [x.key, x.tu, x.den, x.lyDo, x.donVi]),
    [['Request:import:1', 'truong-phong', 'ban-giam-doc', 'Vượt mức Trưởng phòng được duyệt', 'Phòng Marketing']])
  assert.equal(calls.execute.length, 6, 'two runs per request')
  assert.ok(calls.execute.every((b) => b.decisionKey === 'muaSam_capDuyet'))
  assert.deepEqual(calls.execute.filter((b) => b.inputVariables.soTien === 35e6).map((b) => b.inputVariables.dm_nguong_truong_phong).sort(), [30e6, 50e6])
  assert.deepEqual(calls.writes, [], 'nothing written')
})

test('who and what: staff refused, an unlinked clause or a bad body refused, a Flowable failure is a 502 with no partial answer, too many is 422', async (t) => {
  const staff = await harness(t, STAFF)
  assert.equal((await run(staff.call, { ref: 'Điều 4', thayDoi: [] })).statusCode, 403)
  const { call } = await harness(t)
  assert.equal((await call('GET', `/api/quy-che/qc/mo-phong?ref=${encodeURIComponent('Điều 9')}`)).statusCode, 400)
  assert.equal((await call('GET', '/api/quy-che/qc/mo-phong')).statusCode, 400)
  for (const body of [{ ref: 'Điều 4' }, { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: -1 }] }, { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: 1.5 }] },
    { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', hanMuc: '5' }] }, { ref: 'Điều 4', thayDoi: [{ donVi: 'khong-co', nguong: 1 }] },
    { ref: 'Điều 4', thayDoi: Array.from({ length: 51 }, () => ({ donVi: 'mkt' })) }, { ref: 'Điều 9', thayDoi: [] }]) {
    assert.equal((await run(call, body)).statusCode, 400, JSON.stringify(body))
  }
  const down = await harness(t, ADMIN, { flowableDown: true })
  const res = await run(down.call, { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: 30e6 }] })
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().doiCap, undefined)
  assert.equal((await run(down.call, { ref: 'Điều 4', thayDoi: [] })).statusCode, 502, 'a failed run does not lock the next one out')
  const many = await harness(t, ADMIN, { requests: Array.from({ length: 2001 }, (_, i) => ({ ...REQUESTS[1], key: `R${i}` })) })
  assert.equal((await run(many.call, { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: 30e6 }] })).statusCode, 422)
})

test('a second run of the same person while one runs is refused', async (t) => {
  let release!: () => void
  let entered!: () => void
  const inside = new Promise<void>((r) => { entered = r })
  const hold = new Promise<void>((r) => { release = r })
  const { call } = await harness(t, ADMIN, { hold, entered })
  const body = { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: 30e6 }] }
  const first = run(call, body)
  await inside // the first run is in the table calls
  assert.equal((await run(call, body)).statusCode, 429)
  release()
  assert.equal((await first).statusCode, 200)
  assert.equal((await run(call, body)).statusCode, 200, 'free again once it is done')
})
