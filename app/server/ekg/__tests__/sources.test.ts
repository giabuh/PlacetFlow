// SPDX-License-Identifier: Apache-2.0
// What a sync reads: the department views, accounts without service accounts and built-in roles, every deployed process with
// its steps, rules and sources, and the requests of expense processes only. A source it cannot read fails the whole read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readSources, processOf } from '../sources.ts'
import { clearDmnCache } from '../dmn-cache.ts'
import { noRules } from '../../../test/support/shown.ts'
import { CASE, LABEL, RULED_DEF, shownOf } from '../../../test/support/read-rules.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { GwFn, IdpFn, QuyCheLienKetRow } from '../types.ts'

const XML = (stem: string): string => readFileSync(new URL(`../../../processes/${stem}.bpmn20.xml`, import.meta.url), 'utf8')
const DEFS = [{ id: 'duyet-to-trinh:3:9', key: 'duyet-to-trinh', name: 'Duyệt tờ trình', version: 3 },
  { id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', version: 2 },
  { id: 'xac-nhan-lien-thong:1:5', key: 'xac-nhan-lien-thong', name: 'Xác nhận liên thông dữ liệu', version: 1 }]

type FakesOver = {
  decisions?: string[]
  rawDown?: boolean
  badXml?: boolean
  viewDown?: boolean
  quyCheDown?: boolean
  qcLinks?: QuyCheLienKetRow[]
  defs?: (size: number) => { total: number; data: typeof DEFS }
  accounts?: number
  hist?: (b: { start: number; size: number }) => unknown
  tasks?: (b: { start: number; size: number }) => unknown
  idpDown?: boolean
}

function fakes(over: FakesOver = {}) {
  const calls: Array<{ path: string; body?: unknown }> = []
  const warnings: Array<string | undefined> = []
  const gw: GwFn = async (_token, path, opts: GwOptions = {}) => {
    calls.push({ path, body: opts.body })
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) {
      const key = decodeURIComponent(path.match(/key=([^&]+)/)![1])
      return { data: over.decisions?.includes(key) ? [{ deploymentId: `dep-${key}`, resourceName: `${key}.dmn` }] : [] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/')) return `<dmn for="${decodeURIComponent(path.split('/')[4])}"/>`
    if (opts.raw && over.rawDown && path.includes('duyet-to-trinh')) throw Object.assign(new Error('Flowable 503'), { status: 503 })
    if (opts.raw && over.badXml && path.includes('xac-nhan-sinh-vien')) return '<definitions'
    if (opts.raw) return XML(path.includes('duyet-to-trinh') ? 'duyet-to-trinh' : 'xac-nhan-sinh-vien')
    if (path === '/data/ns_don_vi?select=ma_dv,ten,nhom_truong') return [{ ma_dv: 'hcth', ten: 'Phòng Hành chính', nhom_truong: 'tp-hcth' }]
    if (path === '/data/ns_can_bo?select=ma_cb,ho_ten,don_vi,chuc_vu') return [{ ma_cb: 'NV1', ho_ten: 'Đỗ Minh Hải', don_vi: 'hcth', chuc_vu: 'Chuyên viên' }]
    if (path === '/data/tc_dinh_muc?select=don_vi,nam,han_muc,nguong_truong_phong') return [{ don_vi: 'hcth', nam: 2026, han_muc: 50000000, nguong_truong_phong: 20000000 }]
    if (path === '/data/tc_so_chi_cu?select=*&order=ma') return []
    if (path === '/data/ekg_nguon?select=*&trang_thai=eq.hoat-dong&order=view') return [{ view: 'mh_ncc', khoa: 'mst', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode' }, nhan: 'Nhà cung cấp', phong_ban: 'Mua hàng', don_vi: 'mh', ca_nhan: false }]
    if (path === '/data/ekg_lien_ket?select=view,record_id,vendor_key,trang_thai,nguoi&order=view,record_id,vendor_key') return [{ view: 'mh_ncc', record_id: 'NCC-9', vendor_key: 'Vendor:mst:1', trang_thai: 'dong-y', nguoi: 'tp.kho' }]
    if (path === '/data/mh_ncc?select=*') { if (over.viewDown) throw Object.assign(new Error('PostgREST 404'), { detail: 'relation does not exist' }); return [{ mst: '9900100001', ten: 'Vân Khê' }] }
    if (path === '/data/nguon_du_lieu?select=view,nhan,phong_ban') return [{ view: 'can_bo', nhan: 'Cán bộ', phong_ban: 'Phòng Tổ chức' }]
    if (path === '/data/quy_che?select=ma,ten,phien_ban&order=ma') { if (over.quyCheDown) throw new Error('PostgREST 503'); return [{ ma: 'qc', ten: 'Quy chế', phien_ban: 1 }] }
    if (path === '/data/quy_che_dieu?select=ma,phien_ban,ref,thu_tu,tieu_de&order=ma,phien_ban,thu_tu') return [{ ma: 'qc', phien_ban: 1, ref: 'Điều 1', thu_tu: 1, tieu_de: 'Phạm vi' }]
    if (path === '/data/quy_che_lien_ket?select=ma,ref,loai,quy_trinh,dich,trang_thai&order=ma,ref,loai,quy_trinh,dich') return over.qcLinks ?? []
    if (path === '/data/vai_tro?select=ma,ten') return [{ ma: 'tp-hcth', ten: 'Trưởng phòng Hành chính' }]
    if (path.startsWith('/workflow/repository/process-definitions?latest=true&size=')) return over.defs?.(Number(new URLSearchParams(path.split('?')[1]).get('size'))) ?? { total: 3, data: DEFS }
    if (path === '/workflow/query/historic-process-instances') return over.hist ? over.hist(opts.body as { start: number; size: number }) : { total: 1, data: [{ id: 'p1', processDefinitionKey: 'duyet-to-trinh', startTime: '2026-10-01T02:00:00Z', variables: [] }] }
    if (path === '/workflow/query/tasks') return over.tasks ? over.tasks(opts.body as { start: number; size: number }) : { total: 1, data: [{ id: 't1', name: 'Trưởng phòng duyệt', processInstanceId: 'p1', taskDefinitionKey: 'tpReview' }] }
    if (path === '/data/documents?select=id,process_instance_id,issued_at,template&process_key=in.(duyet-to-trinh)') return [{ id: 'd1', process_instance_id: 'p0', issued_at: '2026-09-01T00:00:00Z', template: 'phieu-phe-duyet' }]
    if (path === '/data/document_events?select=document_id&kind=eq.thu-hoi') return [{ document_id: 'd1' }]
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp: IdpFn = async (path) => {
    calls.push({ path })
    if (path === '/roles' && over.idpDown) return { status: 503, body: 'down' }
    if (path === '/users?first=0&max=1000&briefRepresentation=true') return { status: 200, body: [{ username: 'nv1', firstName: 'Hải', lastName: 'Đỗ', email: 'hai@x.vn' }, { username: 'service-account-placetflow-bff' }, ...Array.from({ length: over.accounts ?? 0 }, (_, i) => ({ username: 'u' + i }))] }
    if (path === '/roles') return { status: 200, body: [{ name: 'tp-hcth' }, { name: 'default-roles-placetflow' }, { name: 'offline_access' }, { name: 'uma_authorization' }, { name: 'ban-giam-doc' }] }
    if (path === '/roles/tp-hcth/users?first=0&max=1000') return { status: 200, body: [{ username: 'nv1' }] }
    if (path === '/roles/ban-giam-doc/users?first=0&max=1000') return { status: 200, body: [] }
    throw new Error(`Unexpected identity request: ${path}`)
  }
  return { gw, idp, calls, warnings, log: { warn: (_o: unknown, message?: string) => warnings.push(message) } }
}

test('a process: its steps with literal groups, the rules it runs, the sources it reads, its fixed review groups', () => {
  const p = processOf(DEFS[0], XML('duyet-to-trinh'))
  assert.deepEqual([p.id, p.key, p.name, p.version], ['duyet-to-trinh:3:9', 'duyet-to-trinh', 'Duyệt tờ trình', 3])
  assert.deepEqual(p.steps.map((s) => [s.id, s.groups, s.review]), [['tpReview', [], true], ['bgdReview', ['ban-giam-doc'], true], ['supplement', [], false]])
  assert.deepEqual(p.rules, ['duyetToTrinh_dieuKien', 'duyetToTrinh_capDuyet'])
  assert.deepEqual(p.lookups, ['can_bo', 'dinh_muc_con_lai'])
  assert.deepEqual(p.reviewGroups, ['ban-giam-doc'])
  assert.equal(p.objects.ledgerAmount, 'soTien')
})

test('the rows: department views, accounts without service accounts and built-in roles, requests of expense processes only', async () => {
  const f = fakes()
  const rows = await readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log, shown: noRules })
  assert.deepEqual(rows.roles, [{ ma: 'ban-giam-doc', ten: 'ban-giam-doc' }, { ma: 'tp-hcth', ten: 'Trưởng phòng Hành chính' }])
  assert.deepEqual(rows.users, [{ username: 'nv1', firstName: 'Hải', lastName: 'Đỗ', email: 'hai@x.vn', roles: ['tp-hcth'] }])
  assert.deepEqual(rows.records, { mh_ncc: [{ mst: '9900100001', ten: 'Vân Khê' }] })
  assert.deepEqual(rows.processes.map((p) => p.key), ['duyet-to-trinh', 'xac-nhan-sinh-vien'])
  assert.deepEqual(rows.links, [{ view: 'mh_ncc', record_id: 'NCC-9', vendor_key: 'Vendor:mst:1', trang_thai: 'dong-y', nguoi: 'tp.kho' }])
  assert.equal(f.calls.some((c) => c.path.includes('xac-nhan-lien-thong')), false, 'a system process is never read into the graph')
  assert.deepEqual(f.calls.filter((c) => c.path === '/workflow/query/historic-process-instances').map((c) => c.body),
    [{ processDefinitionKey: 'duyet-to-trinh', includeProcessVariables: true, start: 0, size: 1000, sort: 'startTime', order: 'desc' }])
  assert.deepEqual(rows.instances.map((h) => h.id), ['p1'])
  assert.deepEqual(rows.openTasks, [{ processInstanceId: 'p1', taskDefinitionKey: 'tpReview' }])
  assert.deepEqual([rows.documents.map((d) => d.id), rows.revoked], [['d1'], ['d1']])
  assert.deepEqual([rows.units.length, rows.staff.length, rows.budgets.length, rows.history.length, rows.registry.length, rows.sources.length], [1, 1, 1, 0, 1, 1])
  assert.deepEqual(f.warnings, [])
})

test('a source that cannot be read fails the read; more than one page is warned', async () => {
  const down = fakes({ idpDown: true })
  await assert.rejects(readSources({ gw: down.gw, svc: 'service', idp: down.idp, log: down.log, shown: noRules }), /Keycloak GET \/roles -> 503/)
  const full = fakes({ accounts: 998 })
  await readSources({ gw: full.gw, svc: 'service', idp: full.idp, log: full.log, shown: noRules })
  assert.equal(full.warnings.length, 1)
  assert.match(full.warnings[0]!, /more than one page/)
})

test('every process is in the graph, also beyond the first read', async () => {
  const late = { ...DEFS[1], id: 'viec-cuoi:1:1', key: 'viec-cuoi' }
  const f = fakes({ defs: (size) => ({ total: 1001, data: size > 1000 ? [...DEFS, late] : DEFS }) })
  const { processes } = await readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log, shown: noRules })
  assert.ok(processes.some((p) => p.key === 'viec-cuoi'))
  assert.deepEqual(f.warnings, [])
})

test('the regulations are read, and a failed read fails the whole read', async () => {
  const f = fakes()
  const rows = await readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log, shown: noRules })
  assert.deepEqual([rows.quyChe!.length, rows.quyCheDieu!.length, rows.quyCheLienKet], [1, 1, []])
  const down = fakes({ quyCheDown: true })
  await assert.rejects(readSources({ gw: down.gw, svc: 'service', idp: down.idp, log: down.log, shown: noRules }), /PostgREST 503/)
})

test('a registered view that cannot be read fails the read with an error naming it', async () => {
  const f = fakes({ viewDown: true })
  await assert.rejects(readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log, shown: noRules }), /Không đọc được nguồn "mh_ncc": relation does not exist/)
})

test('a process definition that cannot be fetched fails the read; one that cannot be parsed is left out, the others kept', async () => {
  const down = fakes({ rawDown: true })
  await assert.rejects(readSources({ gw: down.gw, svc: 'service', idp: down.idp, log: down.log, shown: noRules }), /Flowable 503/)
  const bad = fakes({ badXml: true })
  const rows = await readSources({ gw: bad.gw, svc: 'service', idp: bad.idp, log: bad.log, shown: noRules })
  assert.deepEqual(rows.processes.map((p) => p.key), ['duyet-to-trinh'])
  assert.equal(bad.warnings.length, 1)
})

// As the engine does: rows that share a sort value come in another order on every read, so two pages can hold one row twice and another never.
const unsteady = (ids: () => string[]) => {
  let reads = 0
  return (b: { start: number; size: number }) => { const all = ids(); return { total: all.length, ids: (reads++ % 2 ? all.toReversed() : all).slice(b.start, b.start + b.size) } }
}
const asCase = (id: string) => ({ id, processDefinitionKey: 'duyet-to-trinh', startTime: '2026-10-01T02:00:00Z', variables: [] })
const upTo = (n: number) => Array.from({ length: n }, (_, i) => 'p' + i)

test('every request and open task of an expense process is read, also when the engine orders equal rows anew each time', async () => {
  const cases = unsteady(() => upTo(1500)), open = unsteady(() => upTo(1200))
  const f = fakes({
    hist: (b) => { const { total, ids } = cases(b); return { total, data: ids.map(asCase) } },
    tasks: (b) => { const { total, ids } = open(b); return { total, data: ids.map((id) => ({ id: `t-${id}`, processInstanceId: id, taskDefinitionKey: 'tpReview' })) } },
  })
  const out = await readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log, shown: noRules })
  assert.deepEqual([out.instances.length, new Set(out.instances.map((h) => h.id)).size], [1500, 1500])
  assert.deepEqual([out.openTasks.length, new Set(out.openTasks.map((o) => o.processInstanceId)).size], [1200, 1200])
  assert.deepEqual(f.warnings, [])
})

test('a request that starts while the requests are read is there too, and none twice', async () => {
  let now = 1000
  const cases = unsteady(() => upTo(++now))
  const f = fakes({ hist: (b) => { const { total, ids } = cases(b); return { total, data: ids.map(asCase) } } })
  const out = await readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log, shown: noRules })
  assert.deepEqual([out.instances.length, new Set(out.instances.map((h) => h.id)).size], [1002, 1002])
})

const qcLink = (o?: Partial<QuyCheLienKetRow>): QuyCheLienKetRow => ({ ma: 'qc', ref: 'Điều 1', loai: 'luat', quy_trinh: 'duyet-to-trinh', dich: 'duyetToTrinh_capDuyet#r1', trang_thai: 'dong-y', ...o })
test('a confirmed luat link makes the sync read that process\'s decision tables; a missing decision is left out', async () => {
  clearDmnCache()
  const f = fakes({ qcLinks: [qcLink()], decisions: ['duyetToTrinh_capDuyet'] })
  const rows = await readSources({ gw: f.gw, svc: 't', idp: f.idp, log: f.log, shown: noRules })
  const asked = f.calls.filter((c) => c.path.startsWith('/workflow-dmn/dmn-repository/decisions?')).map((c) => decodeURIComponent(c.path.match(/key=([^&]+)/)![1])).sort()
  assert.deepEqual(asked, ['duyetToTrinh_capDuyet', 'duyetToTrinh_dieuKien'])
  assert.deepEqual(rows.quyCheDmns, { 'duyet-to-trinh': ['<dmn for="dep-duyetToTrinh_capDuyet"/>'] })
  clearDmnCache()
})

test('a buoc-only or de-xuat link reads no decision table', async () => {
  clearDmnCache()
  const f = fakes({ qcLinks: [qcLink({ loai: 'buoc', dich: 'tpReview' }), qcLink({ trang_thai: 'de-xuat' })], decisions: ['duyetToTrinh_capDuyet'] })
  const rows = await readSources({ gw: f.gw, svc: 't', idp: f.idp, log: f.log, shown: noRules })
  assert.equal(f.calls.some((c) => c.path.startsWith('/workflow-dmn/')), false)
  assert.deepEqual(rows.quyCheDmns, {})
  clearDmnCache()
})

test('each request comes with what its own version lets every step read; one undone because sending it failed is left out', async () => {
  const at = '2026-10-01T02:00:00Z', key = 'duyet-to-trinh'
  const f = fakes({ hist: () => ({ total: 2, data: [{ id: CASE, processDefinitionKey: key, processDefinitionId: RULED_DEF, startTime: at, variables: [] },
    { id: 'undone', processDefinitionKey: key, processDefinitionId: RULED_DEF, startTime: at, endTime: at, deleteReason: 'loi', variables: [] }] }) })
  const rows = await readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log, shown: shownOf() })
  assert.deepEqual(rows.instances.map((h) => [h.id, h.shown.title('Riêng', h.id)]), [[CASE, LABEL]])
})
