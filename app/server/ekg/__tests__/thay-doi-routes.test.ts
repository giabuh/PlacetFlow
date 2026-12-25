// SPDX-License-Identifier: Apache-2.0
// Spec 6 (C3): the four thay-doi routes against a fake gateway and the real canvas pure modules.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { clearDmnCache } from '../dmn-cache.ts'
import { packageToGraph } from '../../canvas/codec.ts'
import type { CanvasGraph, CanvasSources } from '../../canvas/types.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { ThayDoiDuongDiResponse, UsuallySlow, ThayDoiImpactResponse, ThayDoiListResponse } from '../types.ts'

const read = (f: string): string => readFileSync(new URL(`../../../processes/doanh-nghiep/${f}`, import.meta.url), 'utf8')
const BPMN = read('mua-sam.bpmn20.xml')
const CAP = read('mua-sam.cap-duyet.dmn')
const DK = read('mua-sam.dieu-kien.dmn')
const edit = (src: string, from: string, to: string): string => { assert.ok(src.includes(from), `missing: ${from}`); return src.replace(from, to) }
const PIN1 = 'muaSam_capDuyet__' + 'a'.repeat(32)
const PIN2 = 'muaSam_capDuyet__' + 'b'.repeat(32)
const pin = (xml: string, k: string): string => xml.split('muaSam_capDuyet</flowable:string>').join(`${k}</flowable:string>`)
const V1 = pin(BPMN, PIN1)
const BPMN2 = pin(edit(BPMN, 'name="Ban Giám đốc duyệt"', 'name="Ban Giám đốc xét duyệt"'), PIN2)
const CAP2 = edit(CAP, '<rule id="r4"><inputEntry id="r4i1"><text>-</text></inputEntry><inputEntry id="r4i2"><text>== true</text>', '<rule id="r4"><inputEntry id="r4i1"><text>-</text></inputEntry><inputEntry id="r4i2"><text>== false</text>')
const NO_UNIT = V1.replace(/<dataObject id="ledgerUnit"[\s\S]*?<\/dataObject>/, '')
const OTHER = edit(BPMN, '<flowable:value>ban-giam-doc,qt-tai-chinh</flowable:value>', '<flowable:value>tp-kd</flowable:value>')

const ADMIN = { username: 'qt', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'u' }
const DIRECTOR = { username: 'gd', roles: ['ban-giam-doc'], token: 'u' }
const TEAM = { username: 'qt2', roles: ['quan-tri-quy-trinh'], token: 'u' }
const STAFF = { username: 'nv', roles: ['nhan-vien'], token: 'u' }
const VARS = (unit: string, extra: Array<{ name: string; value: unknown }> = []) => [{ name: 'ledgerAmount', value: 'soTien' }, { name: 'ledgerUnit', value: 'cb_don_vi' }, { name: 'soTien', value: 1000 }, { name: 'cb_don_vi', value: unit }, ...extra]
const def = (key: string, version: number, name = key) => ({ id: `${key}:${version}:${version * 10}`, key, version, name })
const pad = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i))

type HarnessOver = {
  versions?: Record<string, number[]>
  bpmn?: Record<string, string>
  dmn?: Record<string, string>
  hist?: Array<Record<string, unknown>>
  histTotal?: number
  tasks?: Array<Record<string, unknown>>
  tasksTotal?: number
  acts?: Array<Record<string, unknown>>
  links?: Array<Record<string, unknown>>
  down?: string | null
  clauseRows?: Array<Record<string, unknown>>
}

async function harness(t: TestContext, user = ADMIN, over: HarnessOver = {}) {
  const s: {
    versions: Record<string, number[]>
    bpmn: Record<string, string>
    dmn: Record<string, string>
    hist: Array<Record<string, unknown>>
    histTotal?: number
    tasks: Array<Record<string, unknown>>
    tasksTotal?: number
    acts: Array<Record<string, unknown>>
    links: Array<Record<string, unknown>>
    down: string | null
    calls: string[]
    clauseRows: Array<Record<string, unknown>>
  } = {
    // [key, version] -> { bpmn, cap, dk } ; latest = the highest version
    versions: { 'mua-sam': [1, 2], khac: [1] },
    bpmn: { 'mua-sam:1': V1, 'mua-sam:2': BPMN2, 'khac:1': OTHER },
    dmn: { [PIN1]: CAP, [PIN2]: CAP2, muaSam_capDuyet: CAP, muaSam_dieuKien: DK },
    hist: [], tasks: [], acts: [], links: [], down: null, calls: [],
    clauseRows: [{ ma: 'qc', ref: 'Điều 4', tieu_de: 'Thẩm quyền', bam: 'D4' }],
    ...over,
  }
  const gw = async (_tok: string, path: string, opts: GwOptions = {}): Promise<unknown> => {
    s.calls.push(path)
    const url = new URL(`http://x${path}`)
    const q = (k: string): string | null => url.searchParams.get(k)
    if (s.down && path.includes(s.down)) throw Object.assign(new Error('boom'), { status: 502, detail: 'GET boom' })
    if (opts.raw && path.includes('/resourcedata') && path.includes('/process-definitions/')) {
      const [k, v] = decodeURIComponent(path.split('/process-definitions/')[1].split('/')[0]).split(':')
      return s.bpmn[`${k}:${v}`]
    }
    if (opts.raw) return s.dmn[decodeURIComponent(path.split('/deployments/')[1].split('/')[0])]
    if (url.pathname === '/workflow-dmn/dmn-repository/decisions') return { data: s.dmn[q('key')!] ? [{ deploymentId: q('key'), resourceName: 'd.dmn' }] : [] }
    if (url.pathname === '/workflow/repository/process-definitions') {
      const latest = q('latest') === 'true'
      if (latest) return { data: Object.entries(s.versions).map(([k, vs]) => def(k, Math.max(...vs), k)) }
      const vs = (s.versions[q('key')!] ?? []).filter((v) => !q('version') || v === +q('version')!)
      return { data: vs.sort((a, b) => b - a).map((v) => def(q('key')!, v, q('key')!)) }
    }
    if (url.pathname === '/workflow/runtime/process-instances') return { total: s.hist.length }
    if (path === '/workflow/query/historic-process-instances') return { data: s.hist, total: s.histTotal ?? s.hist.length }
    if (path === '/workflow/query/tasks') return { data: s.tasks, total: s.tasksTotal ?? s.tasks.length }
    if (url.pathname === '/workflow/history/historic-activity-instances') {
      const start = +q('start')!
      return { data: s.acts.slice(start, start + 1000) }
    }
    if (url.pathname === '/data/vai_tro') return [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }, { ma: 'truong-phong', ten: 'Trưởng phòng' }]
    if (url.pathname === '/data/ns_don_vi') return [{ ma_dv: 'hcth', ten: 'Phòng HCTH' }, { ma_dv: 'qtvt', ten: 'Phòng QTVT' }]
    if (url.pathname === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (url.pathname === '/data/quy_che') return [{ ma: 'qc', ten: 'Quy chế chi', phien_ban: 3 }]
    // PostgREST reads an eq. value literally, quotes included: a quoted key matches nothing.
    const eq = (k: string): string | null => { const v = url.searchParams.get(k); return v === null ? null : v.replace(/^eq\./, '') }
    if (url.pathname === '/data/quy_che_dieu') return s.clauseRows.filter((r) => eq('ma') === null || r.ma === eq('ma'))
    if (url.pathname === '/data/quy_che_lien_ket') return s.links.filter((l) => (eq('quy_trinh') === null || l.quy_trinh === eq('quy_trinh')) && (eq('trang_thai') === null || l.trang_thai === eq('trang_thai')))
    if (url.pathname === '/data/cau_hinh') return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} }, verifyUser: async () => user } as unknown as AppDeps)
  t.after(() => app.close())
  clearDmnCache()
  const call = (method: 'GET' | 'POST', url: string, payload?: object) => app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
  return { s, call }
}

const draftGraph = (mutate: (g: CanvasGraph) => CanvasGraph = (g) => g): CanvasGraph => {
  const pkg = { bpmn: BPMN, dmns: [{ name: 'a.dmn', xml: CAP }, { name: 'b.dmn', xml: DK }] }
  const g = packageToGraph(pkg, { sources: SOURCES as unknown as CanvasSources, templates: availableTemplates() }).graph
  return mutate(structuredClone(g))
}

test('roles: staff 403 on every route; a director on the draft route gets the admin-only message', async (t) => {
  const staff = await harness(t, STAFF)
  const msg = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'
  for (const [m, u, b] of [['GET', '/api/thay-doi'], ['GET', '/api/thay-doi/mua-sam'], ['POST', '/api/thay-doi/mua-sam/nhap', {}], ['GET', '/api/thay-doi/mua-sam/duong-di']] as Array<['GET' | 'POST', string, object?]>) {
    const r = await staff.call(m, u, b)
    assert.equal(r.statusCode, 403, u); assert.equal(r.json().message, msg)
  }
  const dir = await harness(t, DIRECTOR)
  const r = await dir.call('POST', '/api/thay-doi/mua-sam/nhap', { graph: draftGraph(), baseVersion: 1 })
  assert.equal(r.statusCode, 403); assert.equal(r.json().message, 'Chỉ quản trị quy trình được dùng chức năng này')
})

test('list: the viewer sees only the processes they may use, with old versions and the running count', async (t) => {
  const h = await harness(t, ADMIN, { hist: [{ id: 'p1' }, { id: 'p2' }] })
  const r = (await h.call('GET', '/api/thay-doi')).json<ThayDoiListResponse>()
  assert.deepEqual(r.processes.map((p) => p.key), ['mua-sam', 'khac'])
  const mua = r.processes.find((p) => p.key === 'mua-sam')!
  assert.deepEqual([mua.phienBan, mua.phienBanCu, mua.dangChay], [2, [1], 2])
  const team = await harness(t, TEAM)
  assert.deepEqual((await team.call('GET', '/api/thay-doi')).json<ThayDoiListResponse>().processes.map((p) => p.key), [])
  const dir = await harness(t, DIRECTOR)
  assert.equal((await dir.call('GET', '/api/thay-doi')).json<ThayDoiListResponse>().processes.length, 2)
})

test('an admin of another team gets 403; unknown key 404; unknown version 404', async (t) => {
  const team = await harness(t, TEAM)
  const r = await team.call('GET', '/api/thay-doi/mua-sam')
  assert.equal(r.statusCode, 403); assert.equal(r.json().message, 'Quy trình này do nhóm khác quản lý')
  assert.equal((await team.call('GET', '/api/thay-doi/mua-sam/duong-di')).statusCode, 403)
  const h = await harness(t)
  const nf = await h.call('GET', '/api/thay-doi/khong-co')
  assert.equal(nf.statusCode, 404); assert.equal(nf.json().message, 'Không tìm thấy quy trình này')
  assert.equal((await h.call('GET', '/api/thay-doi/start-process')).statusCode, 404)
  const v = await h.call('GET', '/api/thay-doi/mua-sam?tu=1&den=9')
  assert.equal(v.statusCode, 404); assert.equal(v.json().message, 'Không tìm thấy phiên bản này')
  assert.equal((await h.call('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=9')).json().message, 'Không tìm thấy phiên bản này')
})

test('bad query: tu / den / phienBan not integers, tu >= den; one version and no tu', async (t) => {
  const h = await harness(t)
  for (const q of ['tu=x', 'tu=0&den=2', 'tu=2&den=2', 'tu=2&den=1', 'den=1000000', 'tu=1.5']) {
    const r = await h.call('GET', `/api/thay-doi/mua-sam?${q}`)
    assert.equal(r.statusCode, 400, q); assert.equal(r.json().message, 'Thiếu hoặc sai thông tin')
  }
  assert.equal((await h.call('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=abc')).statusCode, 400)
  const one = await harness(t, ADMIN, { versions: { 'mua-sam': [1] } })
  const r = await one.call('GET', '/api/thay-doi/mua-sam')
  assert.equal(r.statusCode, 400); assert.equal(r.json().message, 'Chỉ có một phiên bản, chưa có gì để so')
})

test('compare 1 -> 2: step and row changes, relabelled groups and next steps, open work, units, clause effects', async (t) => {
  const hist = [
    { id: 'i1', processDefinitionId: 'mua-sam:1:10', startTime: '2026-01-05T00:00:00Z', variables: VARS('hcth') },
    { id: 'i2', processDefinitionId: 'mua-sam:1:10', startTime: '2026-01-06T00:00:00Z', variables: VARS('hcth') },
    { id: 'i3', processDefinitionId: 'mua-sam:2:20', startTime: '2026-02-06T00:00:00Z', variables: VARS('zzz') },
  ]
  const tasks = [{ processInstanceId: 'i1', taskDefinitionKey: 'bgdReview' }, { processInstanceId: 'i2', taskDefinitionKey: 'tpReview' }, { processInstanceId: 'i3', taskDefinitionKey: 'bgdReview' }]
  const first = await harness(t, ADMIN, { hist, tasks })
  const a = (await first.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.equal(a.key, 'mua-sam')
  assert.deepEqual(a.truoc, { loai: 'phien-ban', phienBan: 1 }); assert.deepEqual(a.sau, { loai: 'phien-ban', phienBan: 2 })
  const bgd = a.buoc.find((b) => b.id === 'bgdReview')!
  assert.deepEqual([bgd.trangThai, bgd.doi, bgd.ten, bgd.dangCho], ['doi', ['ten'], 'Ban Giám đốc xét duyệt', 2])
  assert.deepEqual(bgd.truoc!.nhom, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }])
  assert.deepEqual(bgd.sau!.tiepTheo.map((x) => x.id).slice(0, 2), ['bgdReview', 'ket-thuc'])
  assert.deepEqual(bgd.sau!.tiepTheo.find((x) => x.id === 'ket-thuc'), { id: 'ket-thuc', ten: 'Kết thúc' })
  assert.equal(bgd.sau!.tiepTheo.find((x) => x.id === 'bgdReview')!.ten, 'Ban Giám đốc xét duyệt')
  const tp = a.buoc.find((b) => b.id === 'tpReview')!
  assert.deepEqual(tp.truoc!.nhom, [{ ma: '${cb_nhom_truong_don_vi}', ten: 'Theo dữ liệu: cb_nhom_truong_don_vi' }])
  const sup = a.buoc.find((b) => b.id === 'supplement')!
  assert.deepEqual(sup.sau!.nhom, [{ ma: '${initiator}', ten: 'Người gửi' }])
  assert.equal(a.luat.length, 1); assert.equal(a.luat[0].dong[0].trangThai, 'doi')
  assert.equal(a.thayDoiKhac, false)
  assert.deepEqual(a.dangChay, { tong: 3, theoPhienBan: [{ phienBan: 2, so: 1 }, { phienBan: 1, so: 2 }], taiBuocDoi: 2 })
  assert.deepEqual(a.donVi, [{ ma: 'hcth', ten: 'Phòng HCTH', so: 2, taiBuocDoi: 1 }, { ma: 'zzz', ten: 'zzz', so: 1, taiBuocDoi: 1 }])
  assert.equal(a.limited, false)
  assert.deepEqual(a.quyChe, { lienKet: [], chuaCoDieu: [] })
})

test('the change is told in sentences, and neither they nor the tables carry a code', async (t) => {
  const [from, to] = ['Vượt mức Trưởng phòng được duyệt', 'Lớn hơn mức Trưởng phòng được duyệt']
  const h = await harness(t, ADMIN, { dmn: { [PIN1]: CAP, [PIN2]: edit(CAP, from, to), muaSam_dieuKien: DK } })
  const a = (await h.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.ok(a.cau?.some((c) => c.before?.includes(from) && c.after?.includes(to)), JSON.stringify(a.cau))
  assert.match(a.luat[0].dong[0].sau!.text, /^Nếu /)
  assert.equal(a.buoc.find((b) => b.id === 'tpReview')!.truoc!.nhom[0].ten, 'Trưởng đơn vị của người gửi')
  assert.doesNotMatch(JSON.stringify([a.cau, a.luat[0].dong]), /nguong_truong_phong|soTien|cb_/)
})

test('a version the canvas cannot read gives no sentences, and the tables stay', async (t) => {
  const a = (await (await harness(t)).call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.equal(a.cau, null)
  assert.ok(a.luat.length)
})

test('clause effects come from the confirmed links of the process, with the latest clause text', async (t) => {
  const rows = (await (async () => {
    const { shapeOf } = await import('../thay-doi.ts')
    return shapeOf({ key: 'mua-sam', name: 'x', bpmn: BPMN, dmns: [{ xml: CAP }, { xml: DK }] }).candidates
  })())
  const r4 = rows.find((c) => c.dich === 'muaSam_capDuyet#r4')!
  const link = { ma: 'qc', ref: 'Điều 4', loai: 'luat', quy_trinh: 'mua-sam', dich: r4.dich, bam_dieu: 'D4', bam_dich: r4.bam, trang_thai: 'dong-y' }
  const h = await harness(t, ADMIN, { links: [link] })
  const a = (await h.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.equal(a.quyChe.lienKet.length, 1)
  const l = a.quyChe.lienKet[0]
  assert.deepEqual([l.ma, l.ten, l.ref, l.tieuDe, l.truoc, l.sau], ['qc', 'Quy chế chi', 'Điều 4', 'Thẩm quyền', 'ok', 'xem-lai'])
  assert.ok(h.s.calls.some((c) => c.startsWith('/data/quy_che_dieu?') && c.includes('phien_ban=eq.3')))
})

test('limited: more than 1000 open instances or open tasks (exactly 1000 is not)', async (t) => {
  const many = pad(1000, (i) => ({ id: `i${i}`, processDefinitionId: 'mua-sam:1:10', variables: [] }))
  const h = await harness(t, ADMIN, { hist: many, histTotal: 1001 })
  const a = (await h.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.equal(a.limited, true); assert.equal(a.dangChay.tong, 1000)
  const full = pad(1000, () => ({ processInstanceId: 'x', taskDefinitionKey: 'tpReview' }))
  const t2 = await harness(t, ADMIN, { tasks: full, tasksTotal: 1001 })
  assert.equal((await t2.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>().limited, true)
  const t3 = await harness(t, ADMIN, { tasks: full, tasksTotal: 1000 })
  assert.equal((await t3.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>().limited, false)
})

test('units are null for a process that carries no charged unit', async (t) => {
  const h = await harness(t, ADMIN, { bpmn: { 'mua-sam:1': NO_UNIT, 'mua-sam:2': pin(NO_UNIT, PIN2), 'khac:1': OTHER }, hist: [{ id: 'i1', processDefinitionId: 'mua-sam:2:20', variables: VARS('hcth') }] })
  const a = (await h.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.equal(a.donVi, null)
  assert.equal(a.dangChay.tong, 1)
})

test('gateway failure is the 502 message; other 4xx pass through', async (t) => {
  const h = await harness(t, ADMIN, { down: '/workflow/query/tasks' })
  const r = await h.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')
  assert.equal(r.statusCode, 502); assert.equal(r.json().message, 'Chưa đọc được dữ liệu thay đổi, hãy thử lại sau')
  const d = await harness(t, ADMIN, { down: '/workflow/history/' })
  assert.equal((await d.call('GET', '/api/thay-doi/mua-sam/duong-di')).statusCode, 502)
})

test('draft: one row of the cấp duyệt table changed on the real mua-sam graph', async (t) => {
  const g = draftGraph()
  const table = g.tables.find((x) => x.key === 'muaSam_capDuyet')
  assert.ok(table, 'table muaSam_capDuyet in the graph')
  const row = table.rows.find((x) => x.id === 'r4')
  assert.ok(row)
  const idx = row.cells.findIndex((c) => c === '== true')
  assert.ok(idx >= 0)
  row.cells[idx] = '== false'
  const h = await harness(t)
  const r = await h.call('POST', '/api/thay-doi/mua-sam/nhap', { graph: g, baseVersion: 1 })
  assert.equal(r.statusCode, 200, r.body)
  const a = r.json<ThayDoiImpactResponse>()
  // The draft is compared with the LATEST version (2): its r4 edit equals what v2 already has, and bgdReview is named back.
  assert.deepEqual(a.truoc, { loai: 'phien-ban', phienBan: 2 })
  assert.deepEqual(a.sau, { loai: 'nhap', baseVersion: 1, cu: true })
  assert.deepEqual(a.luat, [])
  assert.deepEqual(a.buoc.filter((b) => b.trangThai !== 'giu').map((b) => [b.id, b.doi, b.truoc!.ten, b.sau!.ten]), [['bgdReview', ['ten'], 'Ban Giám đốc xét duyệt', 'Ban Giám đốc duyệt']])
  const same = await h.call('POST', '/api/thay-doi/mua-sam/nhap', { graph: g, baseVersion: 2 })
  assert.equal((same.json<ThayDoiImpactResponse>().sau as { cu: boolean }).cu, false)
})

test('draft refusals: baseVersion, shape, key mismatch, incomplete, other team, unknown key', async (t) => {
  const h = await harness(t)
  const post = (body: object, key = 'mua-sam') => h.call('POST', `/api/thay-doi/${key}/nhap`, body)
  for (const bv of [undefined, 0, 1.5, '1', null]) {
    const r = await post({ graph: draftGraph(), baseVersion: bv })
    assert.equal(r.statusCode, 400); assert.equal(r.json().message, 'Thiếu hoặc sai thông tin')
  }
  const bad = await post({ graph: { nope: true }, baseVersion: 1 })
  assert.equal(bad.statusCode, 400); assert.equal(bad.json().message, 'Bản nháp không đọc được')
  const mismatch = await post({ graph: draftGraph((g) => { g.process.key = 'khac-ten'; return g }), baseVersion: 1 })
  assert.equal(mismatch.statusCode, 400); assert.equal(mismatch.json().message, 'Thiếu hoặc sai thông tin')
  const incomplete = await post({ graph: draftGraph((g) => { g.edges.push({ ...g.edges[0], id: 'dup-edge' }); return g }), baseVersion: 1 })
  assert.equal(incomplete.statusCode, 400); assert.equal(incomplete.json().message, 'Bản nháp chưa hoàn chỉnh, hãy mở bản nháp để sửa các điểm được báo')
  assert.equal((await post({ graph: draftGraph(), baseVersion: 1 }, 'khong-co')).statusCode, 404)
  assert.equal((await post({ graph: draftGraph(), baseVersion: 9 })).json().message, 'Không tìm thấy phiên bản này')
  const team = await harness(t, TEAM)
  const r = await team.call('POST', '/api/thay-doi/mua-sam/nhap', { graph: draftGraph(), baseVersion: 1 })
  assert.equal(r.statusCode, 403); assert.equal(r.json().message, 'Quy trình này do nhóm khác quản lý')
})

test('meaningOf refusing a package leaves thayDoiKhac null; a change only in meaning is flagged', async (t) => {
  const odd = edit(BPMN2, '<userTask', '<userTask xmlns:zz="urn:zz" zz:odd="1"')
  const h = await harness(t, ADMIN, { bpmn: { 'mua-sam:1': V1, 'mua-sam:2': odd, 'khac:1': OTHER } })
  const a = (await h.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.equal(a.thayDoiKhac, null)
  const cond = edit(V1, "${decision == 'duyet'}", "${decision == 'duyet2'}")
  const k = await harness(t, ADMIN, { bpmn: { 'mua-sam:1': V1, 'mua-sam:2': cond, 'khac:1': OTHER } })
  const b = (await k.call('GET', '/api/thay-doi/mua-sam?tu=1&den=2')).json<ThayDoiImpactResponse>()
  assert.equal(b.thayDoiKhac, true)
})

test('duong-di: pages of 1000, limited after 10 full pages, designed vs taken', async (t) => {
  const act = (pid: string, id: string, type: string, s: number) => ({ processInstanceId: pid, activityId: id, activityType: type, startTime: `2026-01-0${s}T00:00:00Z`, endTime: `2026-01-0${s}T02:00:00Z` })
  const acts = [act('a', 'tpReview', 'userTask', 1), act('a', 'bgdReview', 'userTask', 2), act('a', 'end', 'endEvent', 3), act('b', 'tpReview', 'userTask', 1)]
  const h = await harness(t, ADMIN, { acts })
  const r = (await h.call('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=1')).json<ThayDoiDuongDiResponse>()
  assert.deepEqual([r.key, r.name, r.phienBan, r.soHoSo, r.soXong, r.limited], ['mua-sam', 'mua-sam', 1, 2, 1, false])
  assert.ok(r.canh.some((c) => c.tu === 'tpReview' && c.den === 'bgdReview' && c.so === 1 && c.thietKe === true))
  assert.equal(r.thoiGian.find((x) => x.buoc === 'tpReview')!.gioTrungBinh, 2)
  assert.ok(h.s.calls.some((c) => c.includes('processDefinitionId=mua-sam%3A1%3A10') && c.includes('sort=activityInstanceId&order=asc&start=0&size=1000')))
  h.s.hist = [{ id: 'b', endTime: '2026-01-02T00:00:00Z', deleteReason: 'loi' }] as typeof h.s.hist
  assert.equal((await h.call('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=1')).json<ThayDoiDuongDiResponse>().soHoSo, 1, 'a case undone because sending failed was never sent')
  const latest = (await h.call('GET', '/api/thay-doi/mua-sam/duong-di')).json<ThayDoiDuongDiResponse>()
  assert.equal(latest.phienBan, 2)
  const big = pad(10_000, (i) => act(`p${i}`, 'tpReview', 'userTask', 1))
  const lim = await harness(t, ADMIN, { acts: big })
  const l = (await lim.call('GET', '/api/thay-doi/mua-sam/duong-di')).json<ThayDoiDuongDiResponse>()
  assert.equal(l.limited, true)
  assert.equal(lim.s.calls.filter((c) => c.includes('historic-activity-instances')).length, 10)
  const exact = await harness(t, ADMIN, { acts: big.slice(0, 2000) })
  const e = (await exact.call('GET', '/api/thay-doi/mua-sam/duong-di')).json<ThayDoiDuongDiResponse>()
  assert.equal(e.limited, false); assert.equal(e.soHoSo, 2000)
})

test('thuong-cham: the slowest step of each process, as its own page says it, and only for who may open that page', async (t) => {
  const act = (pid: string, id: string, minutes: number) => ({ processInstanceId: pid, activityId: id, activityType: 'userTask', startTime: '2026-01-01T00:00:00Z', endTime: new Date(Date.parse('2026-01-01T00:00:00Z') + minutes * 6e4).toISOString() })
  const acts = [act('a', 'tpReview', 2), act('b', 'tpReview', 4), act('a', 'bgdReview', 1)]
  const h = await harness(t, DIRECTOR, { acts })
  const rows = (await h.call('GET', '/api/progress/thuong-cham')).json<UsuallySlow[]>()
  assert.deepEqual(rows.map((r) => [r.key, r.step, r.hours, r.done]), [['mua-sam', 'tpReview', 0.05, 2], ['khac', 'tpReview', 0.05, 2]])
  const page = (await h.call('GET', '/api/thay-doi/mua-sam/duong-di')).json<ThayDoiDuongDiResponse>()
  assert.equal(page.thoiGian.find((x) => x.buoc === 'tpReview')!.gioTrungBinh, rows[0]!.hours, 'three minutes are not nothing')
  const team = await harness(t, { ...TEAM, roles: [...TEAM.roles, 'tp-kd'] }, { acts })
  assert.deepEqual((await team.call('GET', '/api/progress/thuong-cham')).json<UsuallySlow[]>().map((r) => r.key), ['khac'], 'the process they manage')
  assert.equal((await (await harness(t, STAFF, { acts })).call('GET', '/api/progress/thuong-cham')).statusCode, 403)
  assert.deepEqual((await (await harness(t, DIRECTOR)).call('GET', '/api/progress/thuong-cham')).json(), [], 'nothing finished, nothing said')
})

test('draft: a user with both roles still cannot post for another team; a plain admin of the process can', async (t) => {
  const both = await harness(t, { username: 'x', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'u' })
  const r = await both.call('POST', '/api/thay-doi/khac/nhap', { graph: draftGraph((g) => { g.process.key = 'khac'; return g }), baseVersion: 1 })
  assert.equal(r.statusCode, 403); assert.equal(r.json().message, 'Quy trình này do nhóm khác quản lý')
  const plain = await harness(t, { username: 'p', roles: ['quan-tri-quy-trinh', 'tp-kd'], token: 'u' })
  assert.equal((await plain.call('GET', '/api/thay-doi/khac?tu=1&den=1')).statusCode, 400)
  const ok = await plain.call('GET', '/api/thay-doi/khac/duong-di')
  assert.equal(ok.statusCode, 200)
  assert.equal(plain.s.calls.some((c) => c.includes('/workflow-dmn/')), false)
  const posted = await plain.call('POST', '/api/thay-doi/khac/nhap', { graph: draftGraph((g) => { g.process.key = 'khac'; return g }), baseVersion: 1 })
  assert.equal(posted.statusCode, 200, posted.body)
  assert.equal(posted.json<ThayDoiImpactResponse>().key, 'khac')
})

test('draft over a seeded link: the clause of the changed row comes back (eq. filters carry no quotes)', async (t) => {
  const { shapeOf } = await import('../thay-doi.ts')
  const r4 = shapeOf({ key: 'mua-sam', name: 'x', bpmn: BPMN, dmns: [{ xml: CAP }, { xml: DK }] }).candidates.find((c) => c.dich === 'muaSam_capDuyet#r4')!
  const link = { ma: 'qc', ref: 'Điều 4', loai: 'luat', quy_trinh: 'mua-sam', dich: r4.dich, bam_dieu: 'D4', bam_dich: r4.bam, trang_thai: 'dong-y' }
  const h = await harness(t, ADMIN, { links: [link], versions: { 'mua-sam': [1], khac: [1] }, bpmn: { 'mua-sam:1': V1, 'khac:1': OTHER }, dmn: { [PIN1]: CAP, muaSam_capDuyet: CAP, muaSam_dieuKien: DK } })
  const g = draftGraph()
  const row = g.tables.find((x) => x.key === 'muaSam_capDuyet')!.rows.find((x) => x.id === 'r4')!
  row.cells = row.cells.map((c) => (c === '== true' ? '== false' : c))
  const r = await h.call('POST', '/api/thay-doi/mua-sam/nhap', { graph: g, baseVersion: 1 })
  assert.equal(r.statusCode, 200, r.body)
  const l = r.json<ThayDoiImpactResponse>().quyChe.lienKet
  assert.deepEqual(l.map((x) => [x.ref, x.ten, x.truoc, x.sau]), [['Điều 4', 'Quy chế chi', 'ok', 'xem-lai']])
  assert.ok(h.s.calls.some((c) => c.includes('quy_trinh=eq.mua-sam&') || c.endsWith('quy_trinh=eq.mua-sam')))
  assert.ok(h.s.calls.every((c) => !c.includes('eq.%22')))
})

test('duong-di: a row repeated across a page edge counts once', async (t) => {
  const act = (id: string, pid: string, s: number) => ({ id, processInstanceId: pid, activityId: 'tpReview', activityType: 'userTask', startTime: `2026-01-0${s}T00:00:00Z`, endTime: `2026-01-0${s}T02:00:00Z` })
  // Page 1 ends with a7 and page 2 starts with a7 again: the tie at the edge was served twice.
  const acts = [...pad(999, (i) => act(`x${i}`, `p${i}`, 1)), act('a7', 'dup', 1), act('a7', 'dup', 1), act('a8', 'q', 2)]
  const h = await harness(t, ADMIN, { acts })
  const r = (await h.call('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=1')).json<ThayDoiDuongDiResponse>()
  assert.equal(r.soHoSo, 1001)
  assert.equal(r.thoiGian.find((x) => x.buoc === 'tpReview')!.so, 1001)
})
