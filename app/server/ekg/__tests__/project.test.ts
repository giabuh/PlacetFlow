// SPDX-License-Identifier: Apache-2.0
// Rows of the department silos, Keycloak and Flowable -> nodes, edges and grants: exact-key resolution merges records of one
// vendor, a shared contact is a signal and never a merge, history becomes requests and decisions, the projection is stable.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { project } from '../project.ts'
import { EVERYTHING } from '../../workspaces/shown.ts'
import { CASE, LABEL, OPEN_DEF, RULED_DEF, SECRET, shownOf } from '../../../test/support/read-rules.ts'
import type { FlowableHistoricInstance, GraphEdge, GraphNode, ProjectedGraph, QuyCheLienKetRow, SourcesData } from '../types.ts'

const MEANS = 'soTien=amount, loaiChi=category, mstNcc=vendor'
const vars = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))
const live = (id: string, extra: { vars: Record<string, unknown>; h: Partial<FlowableHistoricInstance> }): SourcesData['instances'][number] => ({ id, shown: EVERYTHING, processDefinitionKey: 'mua-sam', startTime: '2026-10-31T18:30:00Z', endTime: null, endActivityId: null,
  variables: vars({ soTien: 45000000, cb_don_vi: 'mkt', loaiChi: 'phan-mem', mstNcc: '9900100001', initiator: 'nv.mkt', title: 'Mua bản quyền',
    fieldMeanings: MEANS, ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi', documentTemplate: 'phieu-phe-duyet', ...extra.vars }), ...extra.h })

const rows = (over: Partial<SourcesData & { orgName: string }> = {}): SourcesData & { orgName: string } => ({
  orgName: 'CÔNG TY THỬ',
  units: [{ ma_dv: 'mkt', ten: 'Phòng Marketing', nhom_truong: 'tp-mkt' }, { ma_dv: 'kd', ten: 'Phòng Kinh doanh', nhom_truong: 'tp-kd' }],
  staff: [{ ma_cb: 'nv.mkt', ho_ten: 'Vũ Đức Long', don_vi: 'mkt', chuc_vu: 'Nhân viên' }, { ma_cb: 'NV-KD-03', ho_ten: 'Trần Thị Thu', don_vi: 'kd', chuc_vu: 'Nhân viên' }],
  budgets: [{ don_vi: 'mkt', nam: 2026, han_muc: 600000000, nguong_truong_phong: 50000000 }, { don_vi: 'cskh', nam: 2026, han_muc: 1, nguong_truong_phong: 1 }],
  history: [
    { ma: 'SC-0001', ngay: '2025-11-25', don_vi: 'mkt', nguoi_gui: 'nv.mkt', quy_trinh: 'mua-sam', loai_chi: 'phan-mem', nha_cung_cap: '9900100001', so_tien: 40000000, ket_qua: 'duyet', ly_do: '', nguoi_duyet: 'tp.mkt' },
    { ma: 'SC-0002', ngay: '2026-02-03', don_vi: 'mkt', nguoi_gui: 'nv.mkt', quy_trinh: 'mua-sam', loai_chi: 'phan-mem', nha_cung_cap: 'Phan mem Van Khe', so_tien: 9000000, ket_qua: 'tu-choi', ly_do: 'Thiếu báo giá', nguoi_duyet: 'tp.mkt' },
  ],
  registry: [
    { view: 'mh_ncc', khoa: 'ma_ncc', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name', sdt: 'Vendor.phone', stk: 'Vendor.bankAccount' }, nhan: 'Nhà cung cấp', phong_ban: 'Mua hàng', don_vi: 'mh', ca_nhan: false },
    { view: 'kt_doi_tuong', khoa: 'ma_dt', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name', stk: 'Vendor.bankAccount' }, nhan: 'Đối tượng thanh toán', phong_ban: 'Kế toán', don_vi: 'ktoan', ca_nhan: false },
    { view: 'ns_lien_he', khoa: 'ma_cb', thuc_the: 'Person', khai_niem: { ma_cb: 'Person.id', sdt: 'Person.phone', email: 'Person.email', stk: 'Person.bankAccount' }, nhan: 'Liên hệ cá nhân', phong_ban: 'Nhân sự', don_vi: 'ns', ca_nhan: true },
  ],
  records: {
    mh_ncc: [{ ma_ncc: 'NCC-01', mst: '9900100001', ten: 'Công ty Vân Khê (mẫu)', sdt: '+84 908 123 456', stk: '1903 5555 0001' }],
    kt_doi_tuong: [{ ma_dt: 'DT-001', ten: 'CTY PM VAN KHE', mst: '', stk: '190355550001' }],
    ns_lien_he: [{ ma_cb: 'NV-KD-03', sdt: '0908 123 456', email: 'thu@x.example', stk: '0711 0000 1003' }, { ma_cb: 'nv.mkt', sdt: '0912 000 101', email: '', stk: '' }],
  },
  sources: [],
  roles: [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'tp-mkt', ten: 'Trưởng phòng Marketing' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }],
  users: [{ username: 'nv.mkt', firstName: 'Long', lastName: 'Vũ Đức', email: 'long@x.example', roles: ['nhan-vien'] },
    { username: 'tp.mkt', firstName: 'Hà', lastName: 'Hoàng Thu', email: '', roles: ['nhan-vien', 'tp-mkt'] }],
  processes: [{ id: 'mua-sam:1:1', key: 'mua-sam', name: 'Đề nghị mua sắm', version: 1,
    objects: { fieldMeanings: MEANS, ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi', documentTemplate: 'phieu-phe-duyet' },
    steps: [{ id: 'tpReview', name: 'Trưởng phòng duyệt', groups: [], review: true }, { id: 'bgdReview', name: 'Ban Giám đốc duyệt', groups: ['ban-giam-doc'], review: true }],
    rules: ['mua-sam-cap-duyet'], lookups: ['can_bo'], reviewGroups: ['ban-giam-doc'] }],
  instances: [
    live('pi-1', { vars: {}, h: {} }),
    live('pi-2', { vars: { approvalTrail: JSON.stringify([{ step: 'Trưởng phòng duyệt', by: 'tp.mkt', at: '2026-10-20T02:00:00Z', decision: 'duyet', comment: '' }]) },
      h: { startTime: '2026-10-19T02:00:00Z', endTime: '2026-10-20T03:00:00Z', endActivityId: 'end-approved' } }),
  ],
  openTasks: [{ processInstanceId: 'pi-1', taskDefinitionKey: 'tpReview' }],
  documents: [{ id: 'd0000000-0000-0000-0000-000000000001', process_instance_id: 'pi-2', issued_at: '2026-10-20T03:00:00Z', template: 'phieu-phe-duyet' }],
  revoked: [],
  ...over,
})
const nodeOf = (g: ProjectedGraph, key: string): GraphNode => g.nodes.find((n) => n.key === key)!
const edgesOf = (g: ProjectedGraph, kind: string): GraphEdge[] => g.edges.filter((e) => e.kind === kind)

test('one vendor in two departments is one entity, by tax code and by bank account', () => {
  const g = project(rows())
  const v = nodeOf(g, 'Vendor:mst:9900100001')
  assert.deepEqual(v.props, { taxCodes: ['9900100001'], bankAccounts: ['190355550001'] })
  assert.equal(v.label, 'Công ty Vân Khê (mẫu)', 'named by the record that has the tax code')
  assert.deepEqual(edgesOf(g, 'sameAs').filter((e) => e.dst === v.key).map((e) => [e.src, e.props.via]),
    [['Record:kt_doi_tuong:DT-001', 'bankAccount'], ['Record:mh_ncc:NCC-01', 'taxCode']])
})

test('a vendor sharing a phone with an employee is a signal, never a merge', () => {
  const g = project(rows())
  assert.deepEqual(edgesOf(g, 'sharesContact').map((e) => [e.src, e.dst, e.props]),
    [['Vendor:mst:9900100001', 'Record:ns_lien_he:NV-KD-03', { via: 'phone', tail: '456' }]])
  assert.equal(edgesOf(g, 'sameAs').find((e) => e.src === 'Record:ns_lien_he:NV-KD-03')!.dst, 'Person:cb:NV-KD-03')
  assert.ok(!edgesOf(g, 'sameAs').some((e) => e.dst.startsWith('Vendor:') && e.src.startsWith('Record:ns_lien_he')))
  assert.equal(nodeOf(g, 'Record:ns_lien_he:NV-KD-03').scope, 'restricted', 'personal records are for the service only')
  assert.equal(nodeOf(g, 'Record:mh_ncc:NCC-01').scope, 'org')
})

test('people: staff and Keycloak accounts are one person by id = username; no email in props', () => {
  const g = project(rows())
  assert.deepEqual(nodeOf(g, 'Person:cb:nv.mkt').props, { id: 'nv.mkt', username: 'nv.mkt', unit: 'mkt', position: 'Nhân viên' })
  assert.equal(nodeOf(g, 'Person:kc:tp.mkt').label, 'Hoàng Thu Hà', 'an account without a staff row is still a person')
  assert.ok(g.edges.some((e) => e.src === 'Person:kc:tp.mkt' && e.dst === 'Role:tp-mkt' && e.kind === 'hasRole'))
  assert.ok(!JSON.stringify(g.nodes.filter((n) => n.kind === 'Person')).includes('@'))
})

test('budgets, their readers, and a budget for a unit HR does not have', () => {
  const g = project(rows())
  assert.equal(nodeOf(g, 'Budget:mkt:2026').scope, 'unit:mkt')
  assert.equal(nodeOf(g, 'Budget:mkt:2026').valid_from, '2026-01-01T00:00:00+07:00', 'a budget is dated from 1 January')
  assert.ok(nodeOf(g, 'Budget:cskh:2026'), 'the budget is kept')
  assert.ok(!g.edges.some((e) => e.src === 'Budget:cskh:2026'), 'its edge to a unit that does not exist is dropped')
  assert.deepEqual(g.grants.filter((x) => x.scope === 'unit:mkt').map((x) => x.role), ['ban-giam-doc', 'ke-toan', 'tai-chinh', 'tp-mkt'])
  assert.deepEqual(g.grants.filter((x) => x.scope === 'process:mua-sam').map((x) => x.role), ['ban-giam-doc'])
  assert.ok(!g.grants.some((x) => x.scope === 'restricted'))
})

test('the old ledger becomes requests and decisions, read like live ones', () => {
  const g = project(rows())
  const a = nodeOf(g, 'Request:import:SC-0001')
  assert.equal(a.scope, 'process:mua-sam')
  assert.equal(a.valid_from, '2025-11-25T00:00:00+07:00')
  assert.deepEqual(a.props, { amount: 40000000, unit: 'mkt', year: 2025, submitter: 'nv.mkt', process: 'mua-sam', category: 'phan-mem',
    vendor: 'Vendor:mst:9900100001', vendorName: null, submittedAt: '2025-11-25', status: 'approved', reviewed: true, sentBack: false, decidedAt: '2025-11-25', reasons: [], title: '' })
  const b = nodeOf(g, 'Request:import:SC-0002')
  assert.deepEqual([b.props.status, b.props.vendor, b.props.vendorName, b.props.reasons], ['rejected', null, 'Phan mem Van Khe', ['Thiếu báo giá']])
  assert.ok(g.edges.some((e) => e.src === 'Decision:import:SC-0002' && e.dst === 'Request:import:SC-0002' && e.kind === 'on'))
})

test('live requests: pending at a step, approved once its slip is issued, not once the slip is revoked', () => {
  const g = project(rows())
  const p1 = nodeOf(g, 'Request:pi:pi-1')
  assert.deepEqual([p1.props.status, p1.props.submittedAt, p1.props.decidedAt, p1.props.vendor], ['pending', '2026-11-01', null, 'Vendor:mst:9900100001'])
  assert.ok(g.edges.some((e) => e.src === 'Request:pi:pi-1' && e.dst === 'Step:mua-sam:tpReview' && e.kind === 'atStep'))
  assert.deepEqual([nodeOf(g, 'Request:pi:pi-2').props.status, nodeOf(g, 'Request:pi:pi-2').props.decidedAt], ['approved', '2026-10-20'])
  assert.ok(nodeOf(g, 'Decision:pi:pi-2:0'))
  assert.equal(nodeOf(project(rows({ revoked: ['d0000000-0000-0000-0000-000000000001'] })), 'Request:pi:pi-2').props.status, 'other')
  // Re-issued: the newer slip counts, in whatever order the ledger answers.
  const again = { id: 'd0000000-0000-0000-0000-000000000002', process_instance_id: 'pi-2', issued_at: '2026-10-25T03:00:00Z', template: 'phieu-phe-duyet' }
  const old = rows().documents[0]
  for (const documents of [[old, again], [again, old]]) {
    assert.equal(nodeOf(project(rows({ documents, revoked: [old.id] })), 'Request:pi:pi-2').props.status, 'approved')
  }
})

test('a request says whether a review step decided, next to the status its budget is counted by', () => {
  const source = rows()
  const of = (trail: string | undefined) => {
    const g = project({ ...source, instances: source.instances.map((h) => h.id !== 'pi-2' ? h : { ...h, variables: [...h.variables!.filter((v) => v.name !== 'approvalTrail'), ...(trail ? [{ name: 'approvalTrail', value: trail }] : [])] }) })
    const { status, reviewed } = nodeOf(g, 'Request:pi:pi-2').props
    return [status, reviewed]
  }
  assert.deepEqual(of('[{"step":"Duyệt","by":"tp.mkt","decision":"duyet"}]'), ['approved', true])
  assert.deepEqual(of('[{"step":"Duyệt","by":"tp.mkt","decision":"bo-sung"}]'), ['approved', false])
  assert.deepEqual(of(undefined), ['approved', false], 'finished with nobody asked: the money is spent all the same')
  assert.ok(!Object.hasOwn(nodeOf(project(source), 'Request:pi:pi-1').props, 'reviewed'), 'an open one has nothing to say')
})

test('a trail entry without a time does not fail the projection', () => {
  const trail = JSON.stringify([{ step: 'Trưởng phòng duyệt', by: 'tp.mkt', decision: 'duyet', comment: '' }])
  const g = project(rows({ documents: [], instances: [live('pi-3', { vars: { approvalTrail: trail }, h: { endTime: null, endActivityId: 'end-approved' } })] }))
  assert.equal(nodeOf(g, 'Decision:pi:pi-3:0').props.at, null)
  assert.equal(nodeOf(g, 'Request:pi:pi-3').props.decidedAt, null)
})

test('stable and closed: the same rows give the same payload, every edge joins two nodes', () => {
  const g = project(rows())
  assert.deepEqual(project(rows()), g)
  assert.deepEqual(g.nodes.map((n) => n.key), [...g.nodes.map((n) => n.key)].sort())
  const keys = new Set(g.nodes.map((n) => n.key))
  assert.ok(g.edges.every((e) => keys.has(e.src) && keys.has(e.dst)))
  assert.equal(new Set(g.edges.map((e) => `${e.src}\n${e.dst}\n${e.kind}`)).size, g.edges.length)
})

test('a vendor entity merged from a personal source is restricted', () => {
  const r = rows()
  r.registry.push({ view: 'ca_nhan_ncc', khoa: 'id', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode' }, nhan: 'Riêng', phong_ban: 'X', don_vi: 'ns', ca_nhan: true })
  r.records.ca_nhan_ncc = [{ id: 'P1', mst: '9900100001' }]
  assert.equal(nodeOf(project(r), 'Vendor:mst:9900100001').scope, 'restricted')
  assert.equal(nodeOf(project(rows()), 'Vendor:mst:9900100001').scope, 'org')
})

test('a personal record never names a vendor that other sources name', () => {
  const r = rows()
  r.registry.unshift({ view: 'ca_nhan_ncc', khoa: 'id', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' }, nhan: 'Riêng', phong_ban: 'X', don_vi: 'ns', ca_nhan: true })
  r.records.ca_nhan_ncc = [{ id: 'P1', mst: '9900100001', ten: 'Tên riêng tư' }]
  const v = nodeOf(project(r), 'Vendor:mst:9900100001')
  assert.equal(v.scope, 'restricted')
  assert.ok(v.label && v.label !== 'Tên riêng tư')
})

test('spec 2: an asset row is a record with its dates; confirmed links make it supplied by the vendor, or a named record the vendor', () => {
  const base = rows()
  const g = project(rows({
    registry: [...base.registry,
      { view: 'kho_tai_san', khoa: 'ma_ts', thuc_the: 'Asset', khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.vendorName', ngay_mua: 'Asset.purchasedAt', het_bao_hanh: 'Asset.expiresAt' },
        nhan: 'Tài sản', phong_ban: 'Kho vận', don_vi: 'kho', ca_nhan: false },
      { view: 'kt_ten', khoa: 'ma', thuc_the: 'Vendor', khai_niem: { ten: 'Vendor.name' }, nhan: 'Tên ghi tay', phong_ban: 'Kế toán', don_vi: 'ktoan', ca_nhan: false }],
    records: { ...base.records,
      kho_tai_san: [{ ma_ts: 'TS-003', ten: 'Bản quyền phần mềm thiết kế (12 tháng)', ncc_ghi_tay: 'Phan mem Van Khe', ngay_mua: '2025-11-25', het_bao_hanh: '2026-11-25' },
        { ma_ts: 'TS-009', ten: 'Ghế', ncc_ghi_tay: 'Không rõ', ngay_mua: '2026-01-01', het_bao_hanh: '2027-01-01' }],
      kt_ten: [{ ma: 'T-1', ten: 'Van Khe' }, { ma: 'T-2', ten: 'Đã giải thể' }] },
    links: [
      { view: 'kho_tai_san', record_id: 'TS-003', vendor_key: 'Vendor:mst:9900100001', trang_thai: 'dong-y', nguoi: 'tp.kho' },
      { view: 'kho_tai_san', record_id: 'TS-009', vendor_key: 'Vendor:mst:9900100001', trang_thai: 'tu-choi', nguoi: 'tp.kho' },
      { view: 'kho_tai_san', record_id: 'TS-404', vendor_key: 'Vendor:mst:9900100001', trang_thai: 'dong-y', nguoi: 'tp.kho' },
      { view: 'kt_ten', record_id: 'T-1', vendor_key: 'Vendor:mst:9900100001', trang_thai: 'dong-y', nguoi: 'ketoan' },
      { view: 'kt_ten', record_id: 'T-2', vendor_key: 'Vendor:mst:0000000000', trang_thai: 'dong-y', nguoi: 'ketoan' },
    ],
  }))
  assert.deepEqual(nodeOf(g, 'Record:kho_tai_san:TS-003').props,
    { view: 'kho_tai_san', id: 'TS-003', name: 'Bản quyền phần mềm thiết kế (12 tháng)', purchasedAt: '2025-11-25', expiresAt: '2026-11-25' })
  assert.equal(JSON.stringify(nodeOf(g, 'Record:kho_tai_san:TS-003')).includes('Phan mem Van Khe'), false, 'the typed name stays out: the edge is the link')
  assert.deepEqual(edgesOf(g, 'suppliedBy').map((e) => [e.src, e.dst, e.props.confirmedBy]), [['Record:kho_tai_san:TS-003', 'Vendor:mst:9900100001', 'tp.kho']])
  assert.deepEqual(edgesOf(g, 'sameAs').filter((e) => e.props.via === 'name').map((e) => [e.src, e.dst, e.props.confirmedBy]),
    [['Record:kt_ten:T-1', 'Vendor:mst:9900100001', 'ketoan']], 'a rejected link, a missing record and a vanished vendor write nothing')
})

const DMN = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.cap-duyet.dmn', import.meta.url), 'utf8')
const PIN_A = 'muaSam_capDuyet__0123456789abcdef0123456789abcdef'

test('regulations: latest version as Policy and Clause; only confirmed links to targets that exist now become enforcedBy', () => {
  const link = (ref: string, loai: 'luat' | 'buoc', dich: string, trang_thai = 'dong-y', quy_trinh = 'mua-sam'): QuyCheLienKetRow => ({ ma: 'qc', ref, loai, quy_trinh, dich, trang_thai })
  const g = project(rows({
    processes: [{ ...rows().processes[0], rules: [PIN_A] }, { ...rows().processes[0], key: 'b', rules: ['muaSam_capDuyet__ffffffffffffffffffffffffffffffff'] }],
    quyCheDmns: { 'mua-sam': [DMN] },
    quyChe: [{ ma: 'qc', ten: 'Quy chế chi tiêu', phien_ban: 2 }],
    quyCheDieu: [
      { ma: 'qc', phien_ban: 1, ref: 'Điều 1', thu_tu: 1, tieu_de: 'Cũ', bam: 'x' },
      { ma: 'qc', phien_ban: 2, ref: 'Điều 1', thu_tu: 1, tieu_de: 'Phạm vi', bam: 'y' },
      { ma: 'qc', phien_ban: 2, ref: 'Điều 4', thu_tu: 2, tieu_de: 'Thẩm quyền', bam: 'z' },
    ],
    quyCheLienKet: [
      link('Điều 4', 'luat', 'muaSam_capDuyet#r4'), link('Điều 4', 'luat', 'muaSam_capDuyet#r2'), link('Điều 4', 'buoc', 'tpReview'),
      link('Điều 1', 'buoc', 'bgdReview', 'de-xuat'), link('Điều 1', 'buoc', 'tpReview', 'tu-choi'),
      link('Điều 4', 'buoc', 'daBiXoa'), link('Điều 4', 'luat', 'khongCo#r1'), link('Điều 4', 'luat', 'muaSam_capDuyet#r99'), link('Điều 9', 'buoc', 'tpReview'),
      link('Điều 1', 'luat', 'muaSam_capDuyet#r4', 'dong-y', 'b'), // process b has no DMN read: it never points at mua-sam's Rule
    ],
  }))
  assert.equal(nodeOf(g, 'Policy:qc').props.version, 2)
  assert.equal(nodeOf(g, 'Policy:qc').scope, 'org')
  assert.deepEqual(g.nodes.filter((n) => n.kind === 'Clause').map((n) => [n.key, n.scope, n.label]),
    [['Clause:qc:Điều 1', 'org', 'Điều 1. Phạm vi'], ['Clause:qc:Điều 4', 'org', 'Điều 4. Thẩm quyền']])
  assert.deepEqual(edgesOf(g, 'hasClause').map((e) => [e.src, e.dst]), [['Policy:qc', 'Clause:qc:Điều 1'], ['Policy:qc', 'Clause:qc:Điều 4']])
  assert.deepEqual(edgesOf(g, 'enforcedBy').map((e) => [e.src, e.dst, e.props]),
    [['Clause:qc:Điều 4', `Rule:${PIN_A}`, { rows: ['r2', 'r4'] }], ['Clause:qc:Điều 4', 'Step:mua-sam:tpReview', {}]])
})

test('regulations: a row whose text changed is still projected; a vanished row is not', () => {
  const base = { processes: [{ ...rows().processes[0], rules: [PIN_A] }], quyChe: [{ ma: 'qc', ten: 'Q', phien_ban: 1 }],
    quyCheDieu: [{ ma: 'qc', phien_ban: 1, ref: 'Điều 4', thu_tu: 1, tieu_de: 'T', bam: 'z' }] }
  const l: QuyCheLienKetRow = { ma: 'qc', ref: 'Điều 4', loai: 'luat', quy_trinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trang_thai: 'dong-y', bam_dieu: 'old', bam_dich: 'old' }
  const edges = (xml: string): number => edgesOf(project(rows({ ...base, quyCheLienKet: [l], quyCheDmns: { 'mua-sam': [xml] } })), 'enforcedBy').length
  assert.equal(edges(DMN), 1, 'hashes differ (xem-lai) and the row is still enforcing')
  assert.equal(edges(DMN.replace('id="r4"', 'id="r44"')), 0)
})

// A case of the rules fixture, sent, approved once with a comment and sent back once, with a paper.
const ruled = async (definition: string, reads: string[] = []) => project(rows({ openTasks: [], documents: [{ id: 'd0000000-0000-0000-0000-000000000009', process_instance_id: CASE, issued_at: '2026-10-20T03:00:00Z', template: 'phieu-phe-duyet' }],
  instances: [{ ...live(CASE, { vars: { title: SECRET, approvalTrail: JSON.stringify([
    { step: 'Kiểm tra', by: 'tp.mkt', at: '2026-10-20T02:00:00Z', decision: 'bo-sung', comment: 'SECRET-comment' }, { step: 'Ký', by: 'tp.mkt', at: '2026-10-21T02:00:00Z', decision: 'duyet', comment: 'SECRET-note' }]) },
  h: { processDefinitionId: definition } }), shown: await shownOf({ reads }).atEveryStep(definition) }] }))
const FACTS = ['soTien', 'cb_don_vi', 'loaiChi', 'mstNcc']
const aboutCase = (g: ProjectedGraph) => ({ nodes: g.nodes.filter((x) => x.key.includes(CASE) || x.key.startsWith('Document:')), edges: g.edges.filter((e) => (e.src + e.dst).includes(CASE) || e.src.startsWith('Document:')) })

test('a case is in the graph as every step of its own version may read it: no hidden title, comment or decision', async () => {
  const g = await ruled(RULED_DEF, FACTS), request = nodeOf(g, 'Request:pi:' + CASE)
  assert.doesNotMatch(JSON.stringify(g), /SECRET/)
  assert.deepEqual([request.label, request.props.title, request.props.reasons], [LABEL, '', []])
  assert.deepEqual([request.scope, request.props.amount, request.props.hidden], ['process:mua-sam', 45000000, undefined])
  assert.deepEqual(aboutCase(g).nodes.map((x) => x.kind).sort(), ['Document', 'Request'])
  const open = nodeOf(await ruled(RULED_DEF, [...FACTS, 'title', 'approvalTrail']), 'Request:pi:' + CASE)
  assert.deepEqual([open.label, open.props.reasons], [SECRET, ['SECRET-comment']])
})

test('a case with a hidden amount, unit, category or vendor is for the budget sums only', async () => {
  for (const hidden of FACTS) {
    const g = await ruled(RULED_DEF, ['title', 'approvalTrail', ...FACTS.filter((f) => f !== hidden)]), request = nodeOf(g, 'Request:pi:' + CASE)
    assert.deepEqual(aboutCase(g).nodes.map((x) => [x.kind, x.scope]).sort(), [['Document', 'restricted'], ['Request', 'restricted']], hidden)
    assert.deepEqual([request.props.hidden, request.props.amount, request.props.unit, request.props.category, request.props.vendor, request.props.reasons], [true, 45000000, 'mkt', null, null, []])
    assert.deepEqual(aboutCase(g).edges.map((e) => e.kind).filter((k) => ['pays', 'inCategory', 'on', 'by'].includes(k)), [])
  }
})

test('a case of the version without rules is projected whole, and one whose version cannot be read shows nothing', async () => {
  const whole = await ruled(OPEN_DEF), lost = await ruled('don-mau:9:gone')
  assert.deepEqual(aboutCase(whole).nodes.map((x) => x.kind).sort(), ['Decision', 'Decision', 'Document', 'Request'])
  assert.equal(nodeOf(whole, 'Request:pi:' + CASE).label, SECRET)
  assert.doesNotMatch(JSON.stringify(lost), /SECRET/)
  assert.equal(nodeOf(lost, 'Request:pi:' + CASE).scope, 'restricted')
})
