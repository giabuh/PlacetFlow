// SPDX-License-Identifier: Apache-2.0
// What a sync reads: the department views, accounts without service accounts and built-in roles, every deployed process with
// its steps, rules and sources, and the requests of expense processes only. A source it cannot read fails the whole read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readSources, processOf } from '../sources.js'

const XML = (stem) => readFileSync(new URL(`../../../processes/${stem}.bpmn20.xml`, import.meta.url), 'utf8')
const DEFS = [{ id: 'duyet-to-trinh:3:9', key: 'duyet-to-trinh', name: 'Duyệt tờ trình', version: 3 },
  { id: 'xac-nhan-sinh-vien:2:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', version: 2 },
  { id: 'xac-nhan-lien-thong:1:5', key: 'xac-nhan-lien-thong', name: 'Xác nhận liên thông dữ liệu', version: 1 }]

function fakes(over = {}) {
  const calls = []
  const warnings = []
  const gw = async (_token, path, opts = {}) => {
    calls.push({ path, body: opts.body })
    if (opts.raw) return XML(path.includes('duyet-to-trinh') ? 'duyet-to-trinh' : 'xac-nhan-sinh-vien')
    if (path === '/data/ns_don_vi?select=ma_dv,ten,nhom_truong') return [{ ma_dv: 'hcth', ten: 'Phòng Hành chính', nhom_truong: 'tp-hcth' }]
    if (path === '/data/ns_can_bo?select=ma_cb,ho_ten,don_vi,chuc_vu') return [{ ma_cb: 'NV1', ho_ten: 'Đỗ Minh Hải', don_vi: 'hcth', chuc_vu: 'Chuyên viên' }]
    if (path === '/data/tc_dinh_muc?select=don_vi,nam,han_muc,nguong_truong_phong') return [{ don_vi: 'hcth', nam: 2026, han_muc: 50000000, nguong_truong_phong: 20000000 }]
    if (path === '/data/tc_so_chi_cu?select=*&order=ma') return []
    if (path === '/data/ekg_nguon?select=*&trang_thai=eq.hoat-dong&order=view') return [{ view: 'mh_ncc', khoa: 'mst', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode' }, nhan: 'Nhà cung cấp', phong_ban: 'Mua hàng', don_vi: 'mh', ca_nhan: false }]
    if (path === '/data/ekg_lien_ket?select=view,record_id,vendor_key,trang_thai,nguoi&order=view,record_id,vendor_key') return [{ view: 'mh_ncc', record_id: 'NCC-9', vendor_key: 'Vendor:mst:1', trang_thai: 'dong-y', nguoi: 'tp.kho' }]
    if (path === '/data/mh_ncc?select=*') return [{ mst: '9900100001', ten: 'Vân Khê' }]
    if (path === '/data/nguon_du_lieu?select=view,nhan,phong_ban') return [{ view: 'can_bo', nhan: 'Cán bộ', phong_ban: 'Phòng Tổ chức' }]
    if (path === '/data/vai_tro?select=ma,ten') return [{ ma: 'tp-hcth', ten: 'Trưởng phòng Hành chính' }]
    if (path === '/workflow/repository/process-definitions?latest=true&size=1000') return { total: 3, data: DEFS }
    if (path === '/workflow/query/historic-process-instances') return over.hist ?? { total: 1, data: [{ id: 'p1', processDefinitionKey: 'duyet-to-trinh', startTime: '2026-10-01T02:00:00Z', variables: [] }] }
    if (path === '/workflow/query/tasks') return { total: 1, data: [{ id: 't1', name: 'Trưởng phòng duyệt', processInstanceId: 'p1', taskDefinitionKey: 'tpReview' }] }
    if (path === '/data/documents?select=id,process_instance_id,issued_at,template&process_key=in.(duyet-to-trinh)') return [{ id: 'd1', process_instance_id: 'p0', issued_at: '2026-09-01T00:00:00Z', template: 'phieu-phe-duyet' }]
    if (path === '/data/document_events?select=document_id&kind=eq.thu-hoi') return [{ document_id: 'd1' }]
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async (path) => {
    calls.push({ path })
    if (path === '/roles' && over.idpDown) return { status: 503, body: 'down' }
    if (path === '/users?first=0&max=1000&briefRepresentation=true') return { status: 200, body: [{ username: 'nv1', firstName: 'Hải', lastName: 'Đỗ', email: 'hai@x.vn' }, { username: 'service-account-dxos-bff' }] }
    if (path === '/roles') return { status: 200, body: [{ name: 'tp-hcth' }, { name: 'default-roles-dxos' }, { name: 'offline_access' }, { name: 'uma_authorization' }, { name: 'ban-giam-doc' }] }
    if (path === '/roles/tp-hcth/users?first=0&max=1000') return { status: 200, body: [{ username: 'nv1' }] }
    if (path === '/roles/ban-giam-doc/users?first=0&max=1000') return { status: 200, body: [] }
    throw new Error(`Unexpected identity request: ${path}`)
  }
  return { gw, idp, calls, warnings, log: { warn: (_o, message) => warnings.push(message) } }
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
  const rows = await readSources({ gw: f.gw, svc: 'service', idp: f.idp, log: f.log })
  assert.deepEqual(rows.roles, [{ ma: 'ban-giam-doc', ten: 'ban-giam-doc' }, { ma: 'tp-hcth', ten: 'Trưởng phòng Hành chính' }])
  assert.deepEqual(rows.users, [{ username: 'nv1', firstName: 'Hải', lastName: 'Đỗ', email: 'hai@x.vn', roles: ['tp-hcth'] }])
  assert.deepEqual(rows.records, { mh_ncc: [{ mst: '9900100001', ten: 'Vân Khê' }] })
  assert.deepEqual(rows.processes.map((p) => p.key), ['duyet-to-trinh', 'xac-nhan-sinh-vien'])
  assert.deepEqual(rows.links, [{ view: 'mh_ncc', record_id: 'NCC-9', vendor_key: 'Vendor:mst:1', trang_thai: 'dong-y', nguoi: 'tp.kho' }])
  assert.equal(f.calls.some((c) => c.path.includes('xac-nhan-lien-thong')), false, 'a system process is never read into the graph')
  assert.deepEqual(f.calls.filter((c) => c.path === '/workflow/query/historic-process-instances').map((c) => c.body),
    [{ processDefinitionKey: 'duyet-to-trinh', includeProcessVariables: true, size: 1000, sort: 'startTime', order: 'desc' }])
  assert.deepEqual(rows.instances.map((h) => h.id), ['p1'])
  assert.deepEqual(rows.openTasks, [{ processInstanceId: 'p1', taskDefinitionKey: 'tpReview' }])
  assert.deepEqual([rows.documents.map((d) => d.id), rows.revoked], [['d1'], ['d1']])
  assert.deepEqual([rows.units.length, rows.staff.length, rows.budgets.length, rows.history.length, rows.registry.length, rows.sources.length], [1, 1, 1, 0, 1, 1])
  assert.deepEqual(f.warnings, [])
})

test('a source that cannot be read fails the read; more than one page is warned', async () => {
  const down = fakes({ idpDown: true })
  await assert.rejects(readSources({ gw: down.gw, svc: 'service', idp: down.idp, log: down.log }), /Keycloak GET \/roles -> 503/)
  const full = fakes({ hist: { total: 1500, data: [] } })
  await readSources({ gw: full.gw, svc: 'service', idp: full.idp, log: full.log })
  assert.equal(full.warnings.length, 1)
  assert.match(full.warnings[0], /more than one page/)
})
