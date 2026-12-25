// SPDX-License-Identifier: Apache-2.0
// The mock (web/dev/fixtures.ts) must answer in the shapes the real BFF does: the screens are built against it alone.
// The real side is server/index.ts through fastify inject, over a fake gateway seeded like Flowable and PostgREST with
// the bundled BPMNs. Shapes compare by key set and kind (null, array, object, string, number, boolean, undefined);
// array items merge, so every item variant the mock gives must be one the BFF can give.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { buildApp, type AppDeps } from '../../../server/index.ts'
import type { AuthUser, GwOptions } from '../../../server/infra/platform.ts'
import type { ChatFn } from '../../../server/ai/types.ts'
import type { FormProperty } from '../../../server/workflow/types.ts'
import type { OverviewDays } from '../../../server/insights/types.ts'
import type { ProcessSpec } from '../../../server/builder/types.ts'
import type { ApiError } from '../../src/core/api-error.ts'
import { HttpError } from '../../../server/errors.ts'
import { parseXml, byTag, NS } from '../../../server/workflow/bpmn.ts'
import { flowGraph, planSteps, graphJson, requesterGraph } from '../../../server/workflow/progress.ts'
import { stepIn } from '../../../server/requests/holders.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import { templateSummary } from '../../../server/ekg/narrate.ts'
import { createHoiDap } from '../../../server/ekg/hoi-dap.ts'
import * as F from '../fixtures.ts'
import * as B from '../builder-fixtures.ts'
import { normalizeSpec } from '../../../server/builder/spec-normalize.ts'
import { validateSpec } from '../../../server/builder/spec.ts'
import { checkUploadedSpec } from '../../../server/builder/routes.ts'

const KEYS = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const XML: Record<string, string> = Object.fromEntries(KEYS.map((k) => [k, readFileSync(new URL(`../../../processes/${k}.bpmn20.xml`, import.meta.url), 'utf8')]))
// A process with no department and no document template, like the mock's de-nghi-khac (only listed when asked for).
const drop = (xml: string, id: string): string => xml.replace(new RegExp(`<dataObject id="${id}"[\\s\\S]*?</dataObject>`), '')
// Its review step is that of Phòng Hành chính - Tổng hợp, whose fixed group is tp-hcth, like the mock's hcthReview.
XML['de-nghi-khac'] = drop(drop(XML['xac-nhan-sinh-vien'], 'documentTemplate'), 'phongBan')
  .replace('<process id="xac-nhan-sinh-vien"', '<process id="de-nghi-khac"').replace('candidateStarterGroups="sinh-vien"', 'candidateStarterGroups="sinh-vien,giang-vien,nhan-vien"')
  .replaceAll('ctsvReview', 'hcthReview').replace('name="Phòng CTSV duyệt" flowable:candidateGroups="ctsv"', 'name="Phòng Hành chính - Tổng hợp duyệt" flowable:candidateGroups="tp-hcth"')
const NAMES: Record<string, string> = { 'de-nghi-khac': 'Đề nghị khác gửi Phòng Hành chính - Tổng hợp', 'xac-nhan-sinh-vien': 'Giấy xác nhận sinh viên', 'duyet-de-cuong': 'Duyệt đề cương học phần', 'duyet-to-trinh': 'Duyệt tờ trình' }
const DAY = 864e5
const ago = (d: number): string => new Date(Date.now() - d * DAY).toISOString()
const keyFrom = (path: string): string => [...KEYS, 'de-nghi-khac'].find((k) => path.includes(`${k}%3A`) || path.includes(`${k}:`))!
const element = (key: string, id: string): Element => byTag(parseXml(XML[key]), NS.bpmn, '*').find((e) => e.getAttribute('id') === id)!

// Flowable's form-data of a BPMN element (RestFormProperty); value is the variable as text, else null.
function flowableForm(key: string, id: string, vars: Record<string, unknown> = {}) {
  return byTag(element(key, id), NS.flowable, 'formProperty').map((p) => {
    const at = (name: string) => p.getAttribute(name)
    return { id: at('id')!, name: at('name')!, type: at('type') || 'string', value: vars[at('id')!] == null ? null : String(vars[at('id')!]),
      readable: at('readable') !== 'false', writable: at('writable') !== 'false', required: at('required') === 'true', datePattern: at('datePattern') || null,
      enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id')!, name: v.getAttribute('name')! })) }
  })
}

// What the BFF reads: one student's requests in every state, review tasks of three processes, a document, a budget.
const trail = (step: string, d: number, decision: string, comment = '') => ({ step, by: 'canbo.ctsv', byName: 'Trần Thị Bình', group: 'ctsv', at: ago(d), decision, comment })
const H = (id: string, key: string, startD: number, end: [number, string] | null = null) => ({ id, processDefinitionId: `${key}:1:1`, processDefinitionKey: key, processDefinitionName: NAMES[key],
  startTime: ago(startD), endTime: end ? ago(end[0]) : null, endActivityId: end ? end[1] : null })
const XN = 'xac-nhan-sinh-vien'
const base = { initiator: 'sv1', docType: 'vay-von', title: 'Vay vốn', note: 'Ghi chú', aiVerdict: 'hop-le', aiReview: 'Đủ điều kiện' }
const changes = [{ id: 'note', name: 'Ghi chú cho phòng CTSV', before: '', after: 'Em ở phường 7' }]
const LOOKED = { sv_found: true, sv_student_id: 'sv1', sv_full_name: 'Nguyễn Văn An', sv_class_name: 'K22', sv_faculty: 'CNTT', sv_status: 'dang-hoc', sv_disciplined: false,
  hm_found: true, hm_student_id: 'sv1', hm_so_giay_vay_von: 1, hm_so_giay_nvqs: 0, ruleOk: false, ruleReasons: 'Đã dùng hết 1 giấy vay vốn trong học kỳ' }
const DOC = '00000000-0000-4000-8000-000000000000'
// A tờ trình back from a supplement round: changes are stored raw, as entered.
const TT_CHANGES = [{ id: 'hangMuc', name: 'Hạng mục', before: 'dich-vu', after: 'thiet-bi' }, { id: 'soTien', name: 'Số tiền (đồng)', before: '9000000', after: '12500000' }]
type FakeInstance = { hist: ReturnType<typeof H>; vars: Record<string, unknown> }
const INSTANCES: Record<string, FakeInstance> = {
  p1: { hist: H('p1', XN, 3), vars: { ...base, ...LOOKED, comment: 'Bảng điểm', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 2, 'bo-sung', 'Bảng điểm')]),
    revisionHistory: JSON.stringify([{ at: ago(1), actor: 'sv1', question: 'Bảng điểm', comment: 'Bảng điểm', changes }]), supplementChanges: JSON.stringify(changes) } },
  p2: { hist: H('p2', XN, 2), vars: { ...base, sv_full_name: LOOKED.sv_full_name, comment: 'Phường', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 1, 'bo-sung', 'Phường')]) } },
  p3: { hist: H('p3', XN, 0.1), vars: { initiator: 'sv1', docType: 'vay-von', title: 'Mới gửi' } },
  p8: { hist: H('p8', XN, 20, [19, 'end-rejected']), vars: { initiator: 'sv8', docType: 'nvqs', title: 'Hoãn', decision: 'bo-sung', aiVerdict: 'can-luu-y', aiReview: 'Lưu ý', note: 'Gửi người khác' } },
  p4: { hist: H('p4', XN, 10, [8, 'end-approved']), vars: { ...base, documentId: DOC, approvers: ',canbo.ctsv,', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 8.1, 'duyet')]) } },
  p5: { hist: H('p5', XN, 12, [11, 'end-rejected']), vars: { ...base, approvers: ',canbo.ctsv,', approvalTrail: JSON.stringify([trail('Phòng CTSV duyệt', 11.1, 'tu-choi', 'Đã đủ')]) } },
  p6: { hist: H('p6', 'duyet-to-trinh', 1), vars: { cb_nhom_truong_don_vi: 'tp-hcth', initiator: 'nv1', title: 'Máy chiếu', hangMuc: 'thiet-bi', soTien: 12500000, ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi', cb_don_vi: 'hcth', aiVerdict: 'can-luu-y', aiReview: 'Lưu ý',
    supplementChanges: JSON.stringify(TT_CHANGES), revisionHistory: JSON.stringify([{ at: ago(0.5), actor: 'nv1', question: 'Hạng mục', comment: 'Hạng mục', changes: TT_CHANGES }]),
    approvers: ',canbo,', lyDoChuyenCap: 'Vượt ngưỡng', cb_found: true, cb_ma_cb: 'nv1', dm_found: true, dm_han_muc: 50000000, ruleOk: true, ruleReasons: '' } },
  // A đề nghị khác at Phòng Hành chính - Tổng hợp: no screening rule ran, so the review has rule null.
  p9: { hist: H('p9', 'de-nghi-khac', 0.4), vars: { initiator: 'nv2', title: 'Mượn hội trường', note: '', aiVerdict: 'hop-le', aiReview: 'Không có điểm bất thường' } },
  // Approved once, and back because its paper could not be issued.
  p7: { hist: H('p7', 'duyet-de-cuong', 40), vars: { issueError: 'Thiếu mẫu giấy', approvalTrail: JSON.stringify([{ ...trail('Phòng Đào tạo duyệt', 1, 'duyet'), by: 'qt.daotao' }]), initiator: 'gv1', title: 'Đề cương', maHocPhan: 'INT3306', soTinChi: 3, cb_found: true, hp_found: false, ruleOk: false, ruleReasons: 'Không có học phần' } },
}
const task = (id: string, pid: string, tdk: string, name: string, assignee: string | null, groups: string[]) => ({ id, name, taskDefinitionKey: tdk, processInstanceId: pid, processDefinitionId: INSTANCES[pid].hist.processDefinitionId,
  createTime: ago(pid === 'p1' ? 4 : 0.5), assignee, groups })
const TASKS = [task('t1', 'p1', 'ctsvReview', 'Phòng CTSV duyệt', null, ['ctsv']), task('t2', 'p2', 'supplement', 'Bổ sung thông tin', 'sv1', []),
  task('t6', 'p6', 'tpReview', 'Trưởng phòng duyệt', null, ['tp-hcth']), task('t7', 'p7', 'pdtReview', 'Phòng Đào tạo duyệt', null, ['phong-dao-tao']),
  task('t8', 'p9', 'hcthReview', 'Phòng Hành chính - Tổng hợp duyệt', null, ['tp-hcth'])]
const vars = (o: Record<string, unknown>) => Object.entries(o).map(([name, value]) => ({ name, value }))
// api.document_list rows (app/sql/003_ledger.sql).
const DOCS = [
  { id: DOC, holder_id: 'sv1', full_name: 'Nguyễn Văn An', doc_type: 'vay-von', process_key: XN, template: 'giay-xac-nhan', issued_at: ago(8), expires_at: ago(-20), status: 'hop-le', student_changed: false, issuer_group: 'ctsv',
    revoked_at: null, revoke_reason: null, revoked_by: null, replaces: null, replaced_by: null, reissue_note: null },
  { id: '00000000-0000-4000-8000-000000000001', holder_id: 'sv2', full_name: 'Phạm Thu Hà', doc_type: 'xe-buyt', process_key: XN, template: 'giay-xac-nhan', issued_at: ago(3), expires_at: ago(-20), status: 'da-thu-hoi', student_changed: true, issuer_group: 'ctsv',
    revoked_at: ago(2), revoke_reason: 'Cấp nhầm: x', revoked_by: 'cb.binh', replaces: null, replaced_by: null, reissue_note: null },
]
// api.requests rows (app/sql/001_app.sql).
const REQUESTS = ['p1', 'p2', 'p3', 'p4', 'p5'].map((pid, i) => ({ id: i + 1, owner: 'sv1', process_instance_id: pid, process_key: XN, title: 'Vay vốn', created_at: ago(i + 1) }))

// What the graph functions of spec 9 give (app/sql/011_ekg_hoi_dap.sql), small; the fake model plans three steps, then cites every fact.
const HD_REQ = { key: 'Request:pi:hd-001', label: 'In ấn tài liệu sự kiện', score: 0, props: { amount: 21000000, unit: 'hcth', category: 'in-an', vendor: 'Vendor:mst:0109876543', vendorName: 'Công ty In Mẫu',
  status: 'approved', submittedAt: '2026-10-12', decidedAt: '2026-10-14', title: 'In ấn tài liệu sự kiện', reasons: [], process: 'duyet-to-trinh', year: 2026 } }
// What the four SQL reads of app/sql/017_ekg_ban_sao.sql answer, written by hand from their jsonb_build_object keys (spec C1), not from
// the mock: the test fails when the mock and the SQL drift apart.
const BS_NODES = [
  { key: 'Organization:placetflow', kind: 'Organization', label: 'CÔNG TY CỔ PHẦN PLACETFLOW', an: 0 },
  { key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing', an: 3 },
  { key: 'Process:mua-sam', kind: 'Process', label: 'Mua sắm', an: 0 },
]
const BS_FULL: Record<string, { key: string; kind: string; label: string; props: Record<string, unknown>; source: { kind: string; ref: string | null }; tu: string; links: { canh: string; huong: string; key: string; kind: string; label: string }[]; total: number }> = {
  'Unit:mkt': { key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing', props: { code: 'mkt' }, source: { kind: 'view', ref: 'ns_don_vi' }, tu: '2026-01-01T00:00:00+00:00',
    links: [{ canh: 'subOrganizationOf', huong: 'ra', key: 'Organization:placetflow', kind: 'Organization', label: 'CÔNG TY CỔ PHẦN PLACETFLOW' }], total: 1 },
  'Organization:placetflow': { key: 'Organization:placetflow', kind: 'Organization', label: 'CÔNG TY CỔ PHẦN PLACETFLOW', props: {}, source: { kind: 'derived', ref: null }, tu: '2026-01-01T00:00:00+00:00',
    links: [{ canh: 'subOrganizationOf', huong: 'vao', key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing' }], total: 1 },
}
function banSaoRpc(fn: string, p: { key?: string; phan?: string }) {
  if (fn === 'khung') return { nodes: BS_NODES, edges: [{ src: 'Unit:mkt', dst: 'Organization:placetflow', kind: 'subOrganizationOf' }], limited: false }
  if (fn === 'tim') return [{ key: 'Unit:mkt', kind: 'Unit', label: 'Phòng Marketing' }]
  if (fn === 'nut') return BS_FULL[p.key!] ?? null
  if (p.phan === 'nut') return { rows: BS_NODES.map(({ an, ...n }) => ({ id: 1, ...n, props: BS_FULL[n.key]?.props ?? {}, source: { kind: 'derived', ref: null }, tu: '2026-01-01T00:00:00+00:00' })), sau: null }
  return { rows: [{ id: 1, src: 'Unit:mkt', dst: 'Organization:placetflow', kind: 'subOrganizationOf', props: {}, tu: '2026-01-01T00:00:00+00:00' }], sau: null }
}
const HOI_DAP_RPC: Record<string, unknown> = {
  ekg_hoi_danh_muc: { units: [{ code: 'hcth', name: 'Phòng Hành chính' }], processes: [{ key: 'duyet-to-trinh', name: 'Duyệt tờ trình' }], categories: [{ code: 'in-an', name: 'In ấn' }],
    vendors: [{ key: 'Vendor:mst:0109876543', name: 'Công ty In Mẫu' }], years: [2026], expense: true },
  ekg_hoi_ho_so: { total: 1, rows: [HD_REQ] },
  ekg_hoi_tong_hop: { count: 1, amount: 21000000, groups: [{ group: 'Vendor:mst:0109876543', label: 'Công ty In Mẫu', count: 1, amount: 21000000 }] },
  ekg_hoi_ngan_sach: [{ key: 'Budget:hcth:2026', label: 'Ngân sách Phòng Hành chính 2026', unit: 'hcth', year: 2026, limit: 50000000, headThreshold: 10000000, approved: 21000000, pending: 0 }],
  ekg_hoi_nut: { key: 'Request:pi:hd-001', kind: 'Request', label: 'In ấn tài liệu sự kiện', props: HD_REQ.props, links: [
    { edge: 'pays', dir: 'out', key: 'Vendor:mst:0109876543', kind: 'Vendor', label: 'Công ty In Mẫu' }, { edge: 'chargedTo', dir: 'out', key: 'Budget:hcth:2026', kind: 'Budget', label: 'Ngân sách Phòng Hành chính 2026' }] },
  ekg_hoi_tuong_tu: [{ key: 'Request:pi:hd-001', label: 'In ấn tài liệu sự kiện', props: HD_REQ.props, similarity: 0.87 }],
}
const hoiDapChat: ChatFn = async (messages, tools) => {
  const name = tools![0].function.name
  const args = name === 'lap_ke_hoach' ? { buoc: [{ cong_cu: 'tim_ho_so', tu_khoa: 'in ấn' }, { cong_cu: 'tong_hop', nhom_theo: 'nha_cung_cap' }, { cong_cu: 'ngan_sach' }] }
    : { cau_tra_loi: 'Có đề nghị in ấn đã duyệt.', trich_dan: (JSON.parse(messages[1].content).facts as { id: string }[]).map((f) => f.id), du_du_lieu: true }
  return { tool_calls: [{ function: { name, arguments: JSON.stringify(args) } }] }
}

// starters: a definition's identity links are the starter groups its BPMN declares (as Flowable gives them), not 'sinh-vien'.
const starterLinks = (key: string) => byTag(parseXml(XML[key]), NS.bpmn, 'process')[0].getAttributeNS(NS.flowable, 'candidateStarterGroups')!
  .split(',').map((group) => ({ type: 'candidate', group: group.trim(), user: null }))
// Spec 3: sealed decisions as PostgREST gives them (api.hop_den) and api.ekg_tai_ngay answers, in the SQL's shape.
const QUY_CHE = [{ ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu', phienBan: 2, ref: 'Điều 4', tieuDe: 'Thẩm quyền', noiDung: 'Trên 20 triệu cần trưởng phòng duyệt.', bam: 'a1b2c3d4',
  mucTieu: [{ loai: 'buoc', dich: 'tpReview', nhan: 'Trưởng phòng duyệt', buocNay: true, tinhTrang: 'ok' }] }]
const SEAL_BODY = { v: 1, quyChe: QUY_CHE, request: { pid: 'p1', key: 'Request:pi:p1', title: 'In ấn', amount: 21000000, unit: 'hcth', category: 'van-phong-pham' }, decider: { username: 'tp.hcth', name: 'Phạm Trưởng Phòng' }, step: 'Trưởng phòng duyệt',
  graph: { version: 7, syncedAt: ago(5), syncError: false },
  impact: { level: 'trung-binh', budget: { limit: 50000000, approved: 18500000, pending: 9000000, amount: 21000000, remaining: 1500000, runOut: null, yearEnd: '2026-12-31' },
    factors: [{ code: 'budget.usage', dimension: 'budget', level: 'trung-binh', text: 'Nếu duyệt, đã dùng 99%', facts: {} }],
    goiY: { muc: 'luu-y', ketLuan: 'Xem lại ngân sách', chips: [{ ma: 'budget.usage', muc: 'luu-y', nhan: 'Ngân sách 99% sau khoản này' }] } } }
const SEALS = [
  { seq: 128, at: ago(5), process_instance_id: 'p1', quy_trinh: 'duyet-to-trinh', quyet_dinh: 'duyet', nguoi: 'tp.hcth', noi_dung: { ...SEAL_BODY, hienThi: 'da-hien', yKien: 'Đồng ý', ngoaiLe: 'Cần gấp', quyTac: { dat: false, lyDo: ['Thiếu báo giá'] } } },
  { seq: 121, at: ago(30), process_instance_id: 'p2', quy_trinh: 'duyet-to-trinh', quyet_dinh: 'bo-sung', nguoi: 'tp.hcth', noi_dung: { ...SEAL_BODY, quyChe: null, quyCheLoi: true, impact: null, graph: null, loi: 'Không đọc được số liệu tác động lúc quyết định' } },
]
function hopDenRows(path: string, q: URLSearchParams) {
  const pid = /process_instance_id=eq\.([^&]+)/.exec(path)?.[1]
  const seq = /[?&]seq=eq\.(\d+)/.exec(path)?.[1]
  const rows = SEALS.filter((r) => (!pid || r.process_instance_id === pid) && (!seq || r.seq === Number(seq)))
  if (path.includes('select=*')) return rows
  if (path.includes('muc:noi_dung->impact->goiY->>muc')) return rows.map((r) => ({ quyet_dinh: r.quyet_dinh, muc: r.noi_dung.impact?.goiY?.muc ?? null }))
  if (path.includes('select=nguoi,')) return rows.map((r) => ({ nguoi: r.nguoi, name: r.noi_dung.decider.name }))
  if (path.includes('title:')) {
    const list = rows.map(({ noi_dung: n, ...r }) => ({ ...r, title: n.request.title, level: n.impact?.level ?? null, amount: n.request.amount, why: n.impact?.goiY?.chips?.[0]?.nhan ?? null, hienThi: (n as { hienThi?: string }).hienThi ?? null, name: n.decider.name }))
    Object.assign(list[0]!, { level: 'cao', why: 'Ngân sách 88% sau khoản này' })
    // The first page is full (31 rows read: a next cursor); a page after a cursor is the short last one.
    return path.includes('seq=lt.') ? list : Array.from({ length: 31 }, (_, k) => ({ ...list[k % list.length], seq: 200 - k }))
  }
  if (path.includes('step:')) return rows.map((r) => ({ at: r.at, quy_trinh: r.quy_trinh, quyet_dinh: r.quyet_dinh, step: r.noi_dung.step }))
  return rows.map(({ seq: sq, at, quyet_dinh }) => ({ seq: sq, at, quyet_dinh }))
}
const taiNgay = (ngay: string) => ({ ngay, nam: Number(ngay.slice(0, 4)),
  don_vi: [{ unit: 'hcth', label: 'Phòng Hành chính - Tổng hợp', head: 'tp.hcth', head_label: 'Trưởng phòng Hành chính', han_muc: 50000000, da_duyet: 11000000, dang_cho: 4000000, so_de_nghi: 3, tu_ngay: '2026-01-01' },
    { unit: 'qtvt', label: 'Phòng Quản trị - Vật tư', head: null, head_label: null, han_muc: null, da_duyet: null, dang_cho: null, so_de_nghi: null, tu_ngay: '2026-09-05' }],
  thay_doi: [
    { kind: 'Budget', key: 'Budget:hcth:2026', label: 'Ngân sách 2026', at: ago(40), truoc: { limit: 50000000, headThreshold: 5000000 }, sau: { limit: 60000000, headThreshold: 5000000 } },
    { kind: 'Unit', key: 'Unit:kho', label: 'Phòng Kế hoạch - Tài chính', at: ago(30), truoc: { label: 'Phòng Kế hoạch - Tài chính', head: 'a' }, sau: { label: 'Phòng Kế hoạch - Tài chính', head: 'b' } },
    { kind: 'Process', key: 'Process:duyet-to-trinh', label: 'Duyệt tờ trình', at: ago(20), truoc: { label: 'Duyệt tờ trình', version: 3 }, sau: { label: 'Duyệt tờ trình', version: 4 } }] })
type FakeUser = { username: string; name: string; roles: string[] }
type RealOptions = { empty?: boolean; other?: boolean; flagNote?: boolean; starters?: boolean; ledgerRow?: unknown; healthUnread?: boolean; dmnRows?: unknown[]; baiHoc?: { rows: unknown[]; states: unknown[]; dmn: string; meanings?: boolean } | null }
async function real(user: FakeUser, { empty = false, other = false, flagNote = false, starters = false, ledgerRow = null, healthUnread = false, dmnRows = [], baiHoc = null }: RealOptions = {}) {
  const instances: Record<string, FakeInstance> = empty ? {} : INSTANCES
  const tasks = empty ? [] : TASKS
  const gw = async (_token: string, path: string, opts: GwOptions = {}): Promise<unknown> => {
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    let m: RegExpMatchArray | null
    if (baiHoc && path.startsWith('/workflow-dmn/dmn-repository/deployments/d1/resourcedata/')) return baiHoc.dmn
    // Spec 5: with the meanings, the tờ trình has a category and an amount field a lesson rule may test.
    if (opts.raw) return baiHoc?.meanings && keyFrom(path) === 'duyet-to-trinh' ? XML['duyet-to-trinh'].replace(/(<process [^>]*>)/, '$1<dataObject id="fieldMeanings"><extensionElements><flowable:value>hangMuc=category, soTien=amount</flowable:value></extensionElements></dataObject>') : XML[keyFrom(path)]
    if (starters && path.includes('/identitylinks') && path.includes('process-definitions')) return starterLinks(keyFrom(path))
    if (path.includes('/identitylinks')) return [{ type: 'candidate', group: path.includes('process-definitions') ? 'sinh-vien' : tasks.find((t) => path.includes(`/${t.id}/`))?.groups[0], user: null }, ...(path.includes('/t6/') ? [{ type: 'candidate', group: null, user: 'nv1' }] : [])]
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return KEYS.includes(q.get('key')!) ? { total: 1, data: [{ id: `${q.get('key')}:1:1`, key: q.get('key'), name: NAMES[q.get('key')!], version: 1 }] } : { total: 0, data: [] }
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 3, data: (other ? [...KEYS, 'de-nghi-khac'] : KEYS).map((key) => ({ id: `${key}:1:1`, key, name: NAMES[key], version: 1, deploymentId: `dep-${key}` })) }
    if (path.startsWith('/workflow/repository/process-definitions/')) { const key = keyFrom(path); return { id: `${key}:1:1`, key, name: NAMES[key] } }
    if (path.startsWith('/workflow/repository/deployments/')) return { id: 'dep', deploymentTime: ago(2) }
    if (path.startsWith('/workflow/runtime/process-instances?processDefinitionKey=')) return { total: 4, data: [] }
    if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return { formProperties: flowableForm(keyFrom(path), 'start') }
    if (path.startsWith('/workflow/form/form-data?taskId')) { const t = tasks.find((x) => x.id === q.get('taskId'))!; return { formProperties: flowableForm(keyFrom(t.processDefinitionId), t.taskDefinitionKey, instances[t.processInstanceId].vars) } }
    if ((m = path.match(/^\/workflow\/runtime\/tasks\/([^/?]+)$/))) { const { groups, ...t } = tasks.find((x) => x.id === m![1])!; return t }
    if ((m = path.match(/^\/workflow\/runtime\/process-instances\/([^/?]+)\/variables$/))) return vars(instances[m[1]].vars)
    if ((m = path.match(/^\/workflow\/runtime\/process-instances\/([^/?]+)$/))) return instances[m[1]].hist
    // As platform.ts gw: Flowable's 404 for an unknown instance; its variable query is then just empty.
    if ((m = path.match(/^\/workflow\/history\/historic-process-instances\/([^/?]+)$/))) {
      if (!instances[m[1]]) throw new HttpError(404, 'Nền tảng từ chối yêu cầu')
      return instances[m[1]].hist
    }
    if (path.startsWith('/workflow/history/historic-variable-instances?')) return { data: vars(instances[q.get('processInstanceId')!]?.vars ?? {}).map((variable) => ({ variable })) }
    if (path.startsWith('/workflow/runtime/tasks?')) { const t = tasks.find((x) => x.processInstanceId === q.get('processInstanceId')); return { total: t ? 1 : 0, data: t ? [t] : [] } }
    if (path === '/workflow/query/tasks') {
      const b = opts.body as { assignee?: string; candidateUser?: string; candidateGroupIn?: string[]; processDefinitionKey?: string }
      const rows = tasks.filter((t) => (b.assignee ? t.assignee === b.assignee : b.candidateUser ? false : !b.candidateGroupIn || t.groups.some((g) => b.candidateGroupIn!.includes(g)))
        && (!b.processDefinitionKey || keyFrom(t.processDefinitionId) === b.processDefinitionKey))
        .map(({ groups, ...t }) => ({ ...t, variables: vars(instances[t.processInstanceId].vars) }))
      return { total: rows.length, data: rows }
    }
    if (path === '/workflow/query/historic-process-instances') {
      const b = opts.body as { processDefinitionKey?: string; variables?: { name: string; operation: string; value: string }[]; finished?: boolean }
      let rows = Object.values(instances).map((i) => ({ ...i.hist, variables: vars(i.vars) }))
      if (b.processDefinitionKey) rows = rows.filter((r) => r.processDefinitionKey === b.processDefinitionKey)
      for (const v of b.variables ?? []) {
        rows = rows.filter((r) => { const x = r.variables.find((y) => y.name === v.name)?.value; return v.operation === 'equals' ? x === v.value : String(x ?? '').includes(v.value.replaceAll('%', '')) })
      }
      if (b.finished === false) rows = rows.filter((r) => !r.endTime)
      return { total: rows.length, data: rows }
    }
    if (path === '/workflow/query/historic-task-instances') return { total: 0, data: [] }
    if (path.startsWith('/data/requests?')) return empty ? [] : REQUESTS
    if (path === '/data/requests' && opts.method === 'POST') return [{ id: 9, owner: user.username, ...opts.body as Record<string, unknown>, created_at: ago(0) }]
    if (path === '/workflow/runtime/process-instances' && opts.method === 'POST') return { id: 'pnew', processDefinitionKey: keyFrom((opts.body as { processDefinitionId: string }).processDefinitionId) }
    if ((m = path.match(/^\/data\/(students|han_muc_giay|can_bo|hoc_phan)\?/))) return m[1] === 'hoc_phan' ? [] : [{ student_id: 'sv1', ma_cb: 'gv1', status: 'dang-hoc', so_giay_vay_von: 0 }]
    if (path === '/data/rpc/verify_document') return ledgerRow
    if (path.startsWith('/workflow/management/deadletter-jobs?')) {
      if (healthUnread) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      return { total: 0, data: [] }
    }
    if (baiHoc && path === '/data/rpc/ekg_bai_hoc_nguon') return baiHoc.rows
    if (baiHoc && path.startsWith('/data/bai_hoc?')) return baiHoc.states
    if (baiHoc && path === '/data/rpc/bai_hoc_luu') { const p = (opts.body as { p: Record<string, unknown> }).p; return { quy_trinh: p.quy_trinh, khoa: p.khoa, an: p.an ?? false, luat: p.luat ?? null, phien_ban: p.phien_ban ?? null, nguoi: p.nguoi, at: ago(0) } }
    if (baiHoc && path.startsWith('/workflow-dmn/dmn-repository/decisions?key=')) return { data: [{ deploymentId: 'd1', resourceName: 'x.dmn' }] }
    if (path === '/workflow-dmn/dmn-rule/execute') return { resultVariables: dmnRows }
    if (path === '/workflow-dmn/dmn-repository/deployments') return { id: 'dmn-1' }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/')) return null
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 0, data: [] }
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) return { id: 'dep-new' }
    if (path.startsWith('/workflow/history/historic-process-instances?')) {
      const rows = Object.values(instances).map((i) => i.hist).filter((h) => h.processDefinitionKey === q.get('processDefinitionKey'))
      return { total: rows.length, data: rows }
    }
    // The tờ trình was handed to a stand-in.
    if (path.startsWith('/data/giao_tam?')) return empty ? [] : [{ task_id: 't6', nguoi_nhan: 'nv1', at: ago(0.1) }].filter((x) => path.includes(x.task_id))
    if (path.startsWith('/data/chat_outbox?select=viec')) return empty || !path.includes('tp.hcth') ? [] : [{ viec: ['t6'], nguoi_nhac: 'Ban Giám đốc', created_at: ago(1) }]
    if (path.startsWith('/data/vai_tro?')) return F.roles()
    if (path === '/data/cau_hinh?on_conflict=id') return [opts.body]
    if (path.startsWith('/data/cau_hinh?')) return []
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/plugin?')) return B.pluginManifests.map((manifest) => ({ id: manifest.id, version: manifest.version, enabled: true, manifest }))
    if (path.startsWith('/data/document_events?')) return empty ? [] : [{ document_id: DOC, kind: 'cap', at: ago(8) }, ...(path.includes('document_id=in.') ? [{ document_id: DOCS[1]!.id, kind: 'thu-hoi', reason: 'Cấp nhầm: x', at: ago(2) }] : [])]
    if (path.startsWith('/data/ns_can_bo?select=ma_cb,ho_ten&ma_cb=in.')) return empty ? [] : [{ ma_cb: 'cb.binh', ho_ten: 'Trần Thị Bình' }, { ma_cb: 'nv1', ho_ten: 'Đỗ Minh Hải' }].filter((p) => decodeURIComponent(path).includes(`"${p.ma_cb}"`))
    if (path.startsWith('/data/document_list?')) return empty ? [] : DOCS
    if (path.startsWith('/data/documents?')) return empty ? [] : DOCS.map(({ status, ...d }) => ({ ...d, process_instance_id: 'p4' }))
    if (path === '/data/dinh_muc_con_lai') return empty ? [] : [{ don_vi: 'hcth', nam: 2026, han_muc: 50000000, da_duyet: 18500000, con_lai: 31500000 }]
    if (path === '/data/rpc/dinh_muc_nguon') return { phieu: [{ issued_at: ago(3), so_tien: 15000000 }], so_chi_cu: [{ ma: 'SC-001', ngay: ago(9), loai_chi: 'Mua sắm', so_tien: 3500000 }], phieu_so: 1, so_chi_cu_so: 1, total: 18500000 }
    if (path.startsWith('/data/hop_den?')) return hopDenRows(path, q)
    if (path === '/data/rpc/kiem_hop_den') return { seq: (opts.body as { p: { seq: number } }).p.seq, at: ago(5), bam_khop: true, so_khop: true, chuoi_khop: true, dau_so: { seq: (opts.body as { p: { seq: number } }).p.seq, hash: '3f9a1c2e5b7d9f00aabbccddeeff0011' } }
    if (path === '/data/rpc/ekg_tai_ngay') return taiNgay((opts.body as { p: { ngay: string } }).p.ngay)
    if (path === '/data/rpc/ekg_state') return { version: 1, syncedAt: ago(0.003), error: null, errorAt: null }
    if (path === '/data/rpc/ekg_slice') return F.impactSlice('task-tp1')
    if (path.startsWith('/data/rpc/ekg_ban_sao_')) return banSaoRpc(path.slice('/data/rpc/ekg_ban_sao_'.length), (opts.body as { p: { key?: string; phan?: string } }).p)
    // Only who keeps the budgets, or heads the unit, may read one.
    if (path === '/data/rpc/ekg_hoi_ngan_sach' && user.roles.some((r) => ['ctsv', 'sinh-vien'].includes(r))) return []
    if (path.startsWith('/data/rpc/ekg_hoi_')) return HOI_DAP_RPC[path.slice('/data/rpc/'.length)]
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  // screening.ts docTypeNames calls platform.gw itself: route its fetch to the same fake.
  const fetch = globalThis.fetch
  ;(globalThis as { fetch: unknown }).fetch = async (url: string | URL | Request, init: RequestInit = {}) => new Response(JSON.stringify(await gw('service', String(url).replace(/^https?:\/\/[^/]+/, ''), { method: init.method }), { status: 200 } as unknown as (string | number)[]))
  // The AI is stubbed as in server/__tests__/workflow.test.ts.
  const hoiDap = createHoiDap({ gw, chat: hoiDapChat, embedder: { enabled: true, model: 'm', embed: async (t) => t.map(() => [0.1]) }, now: () => new Date('2026-11-06T03:00:00Z'), duongTat: false })
  const app = await buildApp({ logger: false, gw, hoiDap, narrateImpact: async (i: { level: string }) => ({ text: `Mức ${i.level}`, by: 'template' }), bffToken: async () => 'service', verifyUser: async () => ({ token: 'user', ...user } as AuthUser),
    reviewContent: async () => (flagNote ? { flag: true, reason: 'Gửi người khác' } : { flag: false, reason: '' }), suggestClarification: async () => ({ comment: 'Em bổ sung mục đích cụ thể.' }),
    draftForm: async (_name: string, props: FormProperty[]) => Object.fromEntries(props.filter((p) => ['docType', 'title'].includes(p.id)).map((p) => [p.id, p.enumValues![0]?.id ?? 'Vay vốn'])),
    chat: async (_m: unknown, tools?: { function: { description?: string } }[]) => ({ tool_calls: [{ function: { name: 'propose_process', arguments: B.suggestArgs(tools![0].function.description!) as unknown as string } }] }) } as unknown as AppDeps)
  return {
    get: async (url: string, payload?: Record<string, unknown>) => {
      const res = await app.inject({ method: payload ? 'POST' : 'GET', url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
      assert.equal(res.statusCode, 200, `${url}: ${res.body}`)
      return res.json()
    },
    call: async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: Record<string, unknown>, expected = 200) => {
      const res = await app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
      assert.equal(res.statusCode, expected, `${method} ${url}: ${res.body}`)
      return res.json()
    },
    inject: (url: string, payload?: Record<string, unknown>) => app.inject({ method: payload ? 'POST' : 'GET', url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) }),
    close: async () => { globalThis.fetch = fetch; await app.close() },
  }
}
const USER: Record<string, FakeUser> = {
  sv: { username: 'sv1', name: 'Nguyễn Văn An', roles: ['sinh-vien'] }, ctsv: { username: 'canbo.ctsv', name: 'Trần Thị Bình', roles: ['ctsv'] },
  lead: { username: 'bgd.hieutruong', name: 'Nguyễn Hiệu Trưởng', roles: ['ban-giam-doc'] }, admin: { username: 'qt.quytrinh', name: 'Lê Minh Châu', roles: ['ctsv', 'quan-tri-quy-trinh'] },
  tp: { username: 'tp.hcth', name: 'Phạm Trưởng Phòng', roles: ['nhan-vien', 'tp-hcth'] }, qtdt: { username: 'qt.daotao', name: 'Quản trị Đào tạo', roles: ['quan-tri-quy-trinh', 'phong-dao-tao'] },
  ht: { username: 'qt.hethong', name: 'Vũ Quản Trị', roles: ['quan-tri-he-thong'] },
}
type UrlSpec = string | [string, Record<string, unknown>]
// urls: '/api/…' for a GET, or [url, body] for a POST.
async function realAll(who: string, urls: UrlSpec[], options?: RealOptions) {
  const app = await real(USER[who], options)
  try { return await Promise.all(urls.map((u) => (Array.isArray(u) ? app.get(...u) : app.get(u)))) } finally { await app.close() }
}

type Shape = { kinds: Set<string>; items?: Shape | null; keys?: Record<string, Shape>; seen?: number; count?: Record<string, number> }
const kind = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
function shape(v: unknown): Shape {
  if (Array.isArray(v)) return { kinds: new Set(['array']), items: v.length ? v.map(shape).reduce(merge) : null }
  if (kind(v) === 'object') return { kinds: new Set(['object']), keys: Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, shape(x)])), seen: 1, count: Object.fromEntries(Object.keys(v as Record<string, unknown>).map((k) => [k, 1])) }
  return { kinds: new Set([kind(v)]) }
}
function merge(a: Shape, b: Shape): Shape
function merge(a: Shape | null, b: Shape | null): Shape | null
function merge(a: Shape | null | undefined, b: Shape | null | undefined): Shape | null | undefined
function merge(a: Shape | null | undefined, b: Shape | null | undefined): Shape | null | undefined {
  if (!a || !b) return a ?? b
  const out: Shape = { kinds: new Set([...a.kinds, ...b.kinds]) }
  if ('items' in a || 'items' in b) out.items = merge(a.items ?? null, b.items ?? null)
  if (a.keys || b.keys) {
    out.keys = { ...a.keys }
    for (const [k, x] of Object.entries(b.keys ?? {})) out.keys[k] = merge(out.keys[k], x)!
    out.seen = (a.seen ?? 0) + (b.seen ?? 0)
    out.count = { ...a.count }
    for (const [k, n] of Object.entries(b.count ?? {})) out.count[k] = (out.count[k] ?? 0) + n
  }
  return out
}
// Each difference with its path: a kind the BFF never gives, a key on one side only, a key the BFF always sends but the mock sometimes drops.
function diff(r: Shape | null | undefined, m: Shape | null | undefined, path = '$', out: string[] = []): string[] {
  if (!r || !m) return out
  if ([...m.kinds].some((k) => !r.kinds.has(k))) out.push(`${path}: mock ${[...m.kinds]} / real ${[...r.kinds]}`)
  if (r.keys && m.keys) {
    for (const k of Object.keys(r.keys)) if (!(k in m.keys)) out.push(`${path}.${k}: missing in the mock`)
    for (const k of Object.keys(m.keys)) if (!(k in r.keys)) out.push(`${path}.${k}: only in the mock`)
    for (const k of Object.keys(m.keys)) {
      if (!(k in r.keys)) continue
      if (r.count![k] === r.seen && m.count![k] < m.seen!) out.push(`${path}.${k}: sometimes absent in the mock`)
      diff(r.keys[k], m.keys[k], `${path}.${k}`, out)
    }
  }
  if (r.items === null && m.items) out.push(`${path}[]: no real item to compare with`)
  else if (r.items && m.items) diff(r.items, m.items, `${path}[]`, out)
  return out
}
const sameShape = (reals: unknown[], mocks: unknown[]): void => assert.deepEqual(diff(reals.map(shape).reduce(merge), mocks.map(shape).reduce(merge)), [])

test('mock verification answers have the BFF shape', async () => {
  const H = '3f9a1c2e' + '0'.repeat(24)
  const id = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
  const ask = async (ledgerRow: Record<string, unknown>, query = '') => {
    const app = await real(USER.sv, { ledgerRow })
    try {
      const res = await app.inject(`/public/verify/${id}${query}`)
      assert.equal(res.statusCode, 200, res.body)
      return res.json()
    } finally { await app.close() }
  }
  const paper = { status: 'hop-le', doc_type: 'vay-von', process_key: 'xac-nhan-sinh-vien', template: 'giay-xac-nhan', issued_at: ago(10), expires_at: ago(-20), name_short: 'Nguyễn V. A.',
    student_tail: '0001', pdf_sha256: 'a'.repeat(64), dau_so: { seq: 128, hash: H }, moc_khop: true, nho_khop: true, revoked_at: null }
  const found = await ask(paper, `?moc=128.${H}&nho=128.${H}`)
  assert.equal(found.moc_khop, true)
  sameShape([found], [F.verify('hop-le', { moc: true, nho: true })])
  sameShape([await ask({ status: 'khong-ton-tai', dau_so: { seq: 128, hash: H } })], [F.verify('khong-ton-tai')])
  sameShape([await ask({ status: 'khong-xac-minh', khong_khop: ['moc', 'nho'], process_key: 'leak' }, `?moc=128.${H}&nho=128.${H}`)], [F.verify('khong-xac-minh', { khongKhop: ['moc', 'nho'] })])
})

for (const [view, who, mockUsers] of [['requester', 'sv', ['sv']], ['reviewer', 'ctsv', ['ctsv', 'tp']], ['leader', 'lead', ['lead']], ['admin', 'admin', ['admin', 'qtdt']]] as [string, string, string[]][]) {
  test(`the ${view} overview of the mock has the BFF's shape, with and without history`, async () => {
    // tp also reviews de-nghi-khac through its fixed group, a process with nothing started yet (avgHours, aiWarnRate null).
    const reals = [...await realAll(who, ['/api/overview?days=7', '/api/overview?days=30']),
      ...(view === 'reviewer' ? await realAll('tp', ['/api/overview?days=30'], { other: true }) : [])]
    assert.ok(reals.every((r) => r.view === view))
    const mocks = mockUsers.flatMap((u) => ([7, 30, 90] as OverviewDays[]).map((days) => F.overview(u, days)))
    assert.ok(mocks.every((m) => m.view === view), `mock view of ${mockUsers}`)
    sameShape(reals, mocks)
    sameShape(await realAll(who, ['/api/overview?days=30'], { empty: true }), mockUsers.map((u) => F.overview(u, 30, true)))
  })
}

test('the mock lineage has the route\'s shape and labels: a requester finished, a reviewer waiting, a leader process.approved, quota.used and issued', async () => {
  const XNK = 'xac-nhan-sinh-vien'
  const cases = [['sv', 'finished', ''], ['ctsv', 'waiting', ''], ['lead', 'process.approved', `&quyTrinh=${XNK}`], ['lead', 'quota.used', '&donVi=hcth'], ['lead', 'issued', ''], ['lead', 'running', ''], ['lead', 'stale', '']]
  const reals: unknown[] = [], mocks: unknown[] = []
  for (const [who, so, extra] of cases) {
    const [real] = await realAll(who, [`/api/overview/nguon-goc?days=30&so=${so}${extra}`])
    const mock = F.lineage(who, 30, so, { quyTrinh: extra.includes('quyTrinh') ? XNK : undefined, donVi: extra.includes('donVi') ? 'hcth' : undefined })!
    assert.ok(real.items.length > 0, `${so}: the real side has items to compare`)
    reals.push(real)
    mocks.push(mock)
    assert.deepEqual(mock.items.map((i) => i.at), mock.items.map((i) => i.at).sort().reverse(), `${so}: newest first`)
    assert.ok(mock.items.every((i) => !['vanBan', 'phieu'].includes(i.kind) || i.id === null), `${so}: no document id`)
    if (so === 'quota.used') assert.equal(mock.label, real.label)
    if (so === 'process.approved') assert.equal(mock.label.replace(/^.* · /, ''), real.label.replace(/^.* · /, ''))
  }
  sameShape(reals, mocks)
})

test('the leader quotas name each unit as the registry labels it, on both sides', async () => {
  const [real] = await realAll('lead', ['/api/overview?days=30'])
  const mock = F.overview('lead', 30)
  assert.deepEqual(real.quotas.map((q: { unit: string }) => q.unit), ['Phòng Hành chính - Tổng hợp'])
  assert.equal(mock.quotas!.find((q) => q.used === 18500000)?.unit, real.quotas[0].unit)
  assert.deepEqual(mock.quotas!.map((q) => q.unit), ['Phòng Hành chính - Tổng hợp', 'Phòng Quản trị - Vật tư', 'Khoa Công nghệ thông tin'])
})

test('the requester progress rows include one where an automated step runs, with current, at and of null', async () => {
  const [realRows] = (await realAll('sv', ['/api/overview?days=30'])).map((o) => o.progress)
  const nulls = <T extends { current: unknown; at: unknown; of: unknown }>(rows: T[]): T | undefined => rows.find((p) => p.current === null)
  const mockRow = nulls(F.overview('sv', 30).progress!)!
  assert.deepEqual(Object.keys(mockRow), Object.keys(nulls(realRows)!))
  assert.deepEqual([mockRow.current, mockRow.at, mockRow.of], [null, null, null])
})

test('mock timelines have the BFF shape at a review, at the supplement step, while automated, and ended', async () => {
  const reals = await realAll('sv', ['p1', 'p2', 'p3', 'p4', 'p5'].map((p) => `/api/requests/${p}/timeline`))
  const mocks = F.requests().map((r) => F.timeline(r.process_instance_id)!)
  sameShape(reals, mocks)
  assert.ok(mocks.some((t) => t.progress === null && !t.done), 'an open request with no current step')
  assert.ok(mocks.some((t) => t.steps.some((s) => s.state === 'maybe')), 'a request with an optional step')
  const allowed = new Set(F.startable('sv').map((p) => p.key))
  assert.ok(F.requests().every((r) => allowed.has(r.process_key)), 'every student mock request belongs to a process the student may start')
})

test('the mock refuses an unknown or foreign timeline with the BFF\'s status words', async () => {
  for (const [who, pid, status, message] of [['sv', 'khong-co', 404, F.NO_REQUEST], ['ctsv', 'p1', 403, F.NOT_OWNER]] as [string, string, number, string][]) {
    const app = await real(USER[who])
    try {
      const res = await app.inject(`/api/requests/${pid}/timeline`)
      assert.equal(res.statusCode, status, res.body)
      assert.equal(res.json().message, message)
    } finally { await app.close() }
  }
  assert.equal(F.timeline('khong-co'), null)
})

test('mock task details have the BFF shape: reviews with linked data and a rule, the supplement step with neither', async () => {
  const reviews = [...await realAll('ctsv', ['/api/tasks/t1']), ...await realAll('tp', ['/api/tasks/t6', '/api/tasks/t8']), ...await realAll('qtdt', ['/api/tasks/t7'])]
  const mockReviews = ['ctsv', 'tp', 'qtdt', 'lead'].flatMap((u) => F.tasks(u)).map((t) => F.taskDetail(t.id)!)
  sameShape(reviews, mockReviews)
  // After a supplement round (p1 holds the earlier question in comment) both start the decision empty and keep the
  // question in lastComment; the supplement step keeps the requester's earlier answers.
  // Details read as people read them on both sides: an option's label, never its id; numbers as vi-VN text.
  const start: Record<string, FormProperty[]> = Object.fromEntries(F.processes.map((p) => [(p as { process?: string; name: string }).process ?? p.name, p.fields]))
  for (const d of [...reviews, ...mockReviews]) {
    for (const x of d.details) {
      const f = start[d.process].find((p) => p.id === x.id)!
      assert.equal(typeof x.value, 'string', `${d.id}.${x.id}`)
      if (f.type === 'enum') assert.ok(f.enumValues!.some((e) => e.name === x.value), `${d.id}.${x.id} = ${x.value}`)
      if (f.type === 'long') assert.match(x.value, /^\d{1,3}(\.\d{3})*$/, `${d.id}.${x.id}`)
    }
  }
  // Linked data shows the registered labels of codes (api.nguon_du_lieu gia_tri), on both sides.
  const status = (d: { linked: { fields: { label?: string; value: unknown }[] }[] }) => d.linked.flatMap((l) => l.fields).find((f) => f.label === 'Tình trạng học tập')?.value
  assert.equal(status(reviews[0]), 'Đang học')
  assert.ok(mockReviews.some((d) => status(d) === 'Đang học') && !mockReviews.some((d) => status(d) === 'dang-hoc'))
  // Supplement changes read like the details on both sides: labels and vi-VN numbers, never the stored codes.
  for (const d of [...reviews, ...mockReviews]) {
    for (const c of [...d.changes, ...d.revisions.flatMap((r: { changes: { id: string; before?: string | null; after?: string | null }[] }) => r.changes)]) {
      const f = start[d.process].find((p) => p.id === c.id)
      for (const x of [c.before, c.after].filter(Boolean)) {
        if (f?.type === 'enum') assert.ok(f.enumValues!.some((e) => e.name === x), `${d.id}.${c.id} = ${x}`)
        if (f?.type === 'long') assert.match(x, /^\d{1,3}(\.\d{3})+$/, `${d.id}.${c.id}`)
      }
    }
  }
  const tt = (list: { changes: { id: string }[] }[]) => list.find((d) => d.changes.some((c) => c.id === 'soTien'))
  assert.ok(tt(reviews) && tt(mockReviews), 'a tờ trình with number and option changes on both sides')
  const writable = (d: { form: { writable: boolean; value: unknown }[] }) => d.form.filter((p) => p.writable).map((p) => p.value)
  for (const d of [...reviews, ...mockReviews]) assert.ok(writable(d).every((x) => x === ''), `${d.id} decision prefilled`)
  assert.equal(reviews[0].lastComment, 'Bảng điểm')
  assert.ok(mockReviews.some((d) => d.lastComment), 'a mock review with an earlier question')
  const [supplement] = await realAll('sv', ['/api/tasks/t2'])
  const mockSupplement = F.taskDetail('task-supp')!
  sameShape([supplement], [mockSupplement])
  assert.deepEqual([mockSupplement.linked, mockSupplement.rule], [[], null])
  for (const d of [supplement, mockSupplement]) assert.ok(d.form.some((p: { id: string; value: unknown }) => p.id === 'title' && p.value), `${d.id} keeps the earlier answers`)
})

test('the mock inbox has the BFF shape', async () => {
  const reals = [...await realAll('ctsv', ['/api/tasks']), ...await realAll('sv', ['/api/tasks']), ...await realAll('tp', ['/api/tasks'])] as Record<string, unknown>[][]
  // None of these cases weighs enough to be explained; the words of a high level are held in ekg/__tests__/service.test.ts.
  reals.push([{ ...reals[2]![0], impactWhy: 'Ngân sách 109% sau khoản này' }])
  sameShape(reals, ['ctsv', 'sv', 'tp', 'qtdt', 'lead'].map((u) => F.tasks(u)))
})

test('the mock catalog, forms and step names are those of the bundled BPMNs', async () => {
  const [catalog] = await realAll('sv', ['/api/processes'], { other: true })
  assert.deepEqual(catalog.map((p: { key: string; department: string; document: unknown }) => [p.key, p.department, p.document]).at(-1), ['de-nghi-khac', '', null])
  sameShape([catalog], [F.processes])
  for (const key of KEYS) {
    const p = F.processes.find((x) => x.key === key)!
    assert.deepEqual(p.fields, flowableForm(key, 'start'), `${key} start form`)
    const doc = parseXml(XML[key])
    assert.deepEqual(p.steps.map(({ id, name, state, review }) => ({ id, name, state, review })), planSteps(flowGraph(doc)).map(({ id, name, state, issue }) => ({ id, name, state, review: issue ? undefined : stepIn(doc, id).review })), `${key} steps`)
    assert.equal(p.name, NAMES[key])
  }
  for (const t of ['sv', 'ctsv', 'tp', 'qtdt', 'lead'].flatMap((u) => F.tasks(u))) {
    const detail = F.taskDetail(t.id)!
    const strip = (form: ({ value?: unknown } & Record<string, unknown>)[]) => form.map(({ value, ...p }) => p)
    assert.deepEqual(strip(detail.form), strip(flowableForm(t.processKey, t.taskDefinitionKey)), `${t.id} form`)
    assert.equal(t.name, element(t.processKey, t.taskDefinitionKey).getAttribute('name'), `${t.id} name`)
    assert.ok(detail.form.every((p) => typeof p.value === 'string'), `${t.id} form values are text`)
  }
})

test('mock requests and documents have the BFF shape (the api.requests and api.document_list rows plus what the routes add)', async () => {
  sameShape(await realAll('sv', ['/api/requests']), [F.requests()])
  sameShape([...await realAll('ctsv', ['/api/documents']), ...await realAll('sv', ['/api/documents'])],
    ['canbo.ctsv', '2280600001'].map((u) => F.documents(u).map((d) => ({ ...d, can_revoke: false, can_reissue: false }))))
})

test('mock documents/quyen has the BFF shape', async () => {
  sameShape(await realAll('ctsv', ['/api/documents/quyen']), [{ capPhat: true }])
})

test('the mock catalog lists, per account, the processes the BFF lets that account start', async () => {
  for (const who of Object.keys(USER)) {
    const [catalog] = await realAll(who, ['/api/processes'], { other: true, starters: true })
    assert.deepEqual(F.startable(who).map((p) => p.key), catalog.map((p: { key: string }) => p.key), who)
  }
  assert.deepEqual(F.startable('sv').map((p) => p.key), ['xac-nhan-sinh-vien', 'de-nghi-khac'])
  assert.deepEqual(F.startable('ctsv'), [])
})

test('mock insight processes have the BFF shape and list the processes the BFF lists', async () => {
  const [processesReal] = await realAll('ctsv', ['/api/insights/processes'])
  sameShape([processesReal], [F.insightProcesses('ctsv')])
  for (const who of ['sv', 'ctsv', 'admin', 'qtdt', 'lead', 'tp']) {
    const [list] = await realAll(who, ['/api/insights/processes'], { other: true })
    assert.deepEqual(F.insightProcesses(who).map((p) => p.key), list.map((p: { key: string }) => p.key), who)
  }
})

test('the mock assistant answers in the BFF shapes: preflight (complete, incomplete, a process that screens files), draft, clarification', async () => {
  const XNID = 'xac-nhan-sinh-vien:1:1'
  const full = { docType: 'vay-von', title: 'Vay vốn', note: 'Không' }
  const deCuong = { maHocPhan: 'INT3306', namHoc: '2026-2027', soTinChi: 3, title: 'Đề cương', attachment: 'f/x.pdf' }
  const [complete, missing, fileAi, missingDc, draft] = await realAll('sv', [['/api/agent/preflight', { processId: XNID, values: full }],
    ['/api/agent/preflight', { processId: XNID, values: { title: 'x' } }], ['/api/agent/preflight', { processId: 'duyet-de-cuong:1:1', values: deCuong }],
    ['/api/agent/preflight', { processId: 'duyet-de-cuong:1:1', values: { title: 'x' } }], ['/api/agent/draft', { processId: XNID, text: 'vay vốn' }]])
  const id = (key: string): string => F.processes.find((p) => p.key === key)!.id
  const [flagged] = await realAll('sv', [['/api/agent/preflight', { processId: XNID, values: full }]], { flagNote: true })
  sameShape([complete, flagged], [F.preflight(id(XN), full), F.preflight(id(XN), { ...full, note: 'gửi công ty' })])
  sameShape([missing, missingDc], [F.preflight(id(XN), { title: 'x' }), F.preflight(id('duyet-de-cuong'), { title: 'x' })])
  sameShape([fileAi], [F.preflight(id('duyet-de-cuong'), deCuong)])
  assert.equal('ai' in fileAi, true)
  sameShape([draft], [F.draft(id(XN))])
  // The draft holds only what the assistant filled: start-form fields other than the attachment, typed as the form says.
  for (const key of KEYS) {
    const fields = F.processes.find((p) => p.key === key)!.fields
    for (const [k, v] of Object.entries(F.draft(id(key)))) {
      const f = fields.find((x) => x.id === k)
      assert.ok(f && k !== 'attachment', `${key}.${k}`)
      assert.equal(typeof v, f.type === 'long' ? 'number' : 'string', `${key}.${k}`)
      if (f.type === 'enum') assert.ok(f.enumValues!.some((e) => e.id === v), `${key}.${k}`)
    }
  }
  const [clarification] = await realAll('ctsv', [['/api/tasks/t1/clarification', {}]])
  assert.deepEqual(Object.keys(clarification), ['comment'])
})

test('the mock answers sending a request and batch approval in the BFF shapes', async () => {
  const [created] = await realAll('sv', [['/api/requests', { processId: 'xac-nhan-sinh-vien:1:1', values: { docType: 'vay-von', title: 'Vay vốn' } }]])
  sameShape([created], [F.created(F.processes[0].id, { docType: 'vay-von', title: 'Vay vốn' })])
})

test('the mock batch approval and clarification answers have the BFF shapes, with an item skipped on both sides', async () => {
  // t1 was screened hop-le (its rules failed, hence the word on why), t6 can-luu-y: the BFF approves one and skips the other.
  const reviewer = { username: 'canbo.ctsv', name: 'Trần Thị Bình', roles: ['ctsv', 'tp-hcth'] }
  const app = await real(reviewer)
  let realBatch: { done: unknown[]; skipped: { message: string }[] }, realClarification: unknown, refusal: { statusCode: number; json: () => { message: string } }
  try {
    realBatch = await app.get('/api/tasks/batch', { ids: ['t1', 't6'], values: { decision: 'duyet', exceptionNote: 'Có quyết định riêng' } })
    realClarification = await app.get('/api/tasks/t1/clarification', {})
  } finally { await app.close() }
  assert.deepEqual([realBatch.done.length, realBatch.skipped.length], [1, 1])
  const open = F.tasks('ctsv')
  const mockBatch = F.batch(open, open.slice(2, 5).map((t) => t.id))
  assert.ok(mockBatch.done.length && mockBatch.skipped.length, JSON.stringify(mockBatch))
  sameShape([realBatch], [mockBatch])
  assert.deepEqual(new Set(mockBatch.skipped.map((s) => s.message)), new Set(realBatch.skipped.map((s) => s.message)))
  sameShape([realClarification], [F.clarification('task-1')])
  // The requester's supplement step has no clarification, in both.
  const student = await real(USER.sv)
  try {
    refusal = await student.inject('/api/tasks/t2/clarification', {})
  } finally { await student.close() }
  assert.equal(refusal.statusCode, 403)
  assert.throws(() => F.clarification('task-supp'), { message: refusal.json().message })
})

test('the mock overview figures agree with the mock inbox: running covers the open reviews, warnings their screening', () => {
  const ACCOUNTS = ['ctsv', 'admin', 'qtdt', 'lead', 'tp']
  const open = new Map(ACCOUNTS.flatMap((u) => F.tasks(u)).map((t) => [t.id, t]))
  const reviews = (key: string) => [...open.values()].filter((t) => t.processKey === key && t.taskDefinitionKey !== 'supplement')
  for (const who of ACCOUNTS) {
    for (const row of F.overview(who, 30).table!) {
      assert.ok(row.running >= reviews(row.key).length, `${who} ${row.key}: running ${row.running} < ${reviews(row.key).length} open reviews`)
    }
  }
  // de-nghi-khac has ended nothing: its requests in the period are the open ones, so its warning rate is theirs.
  const hc = reviews('de-nghi-khac')
  const warned = hc.filter((t) => ['can-luu-y', 'khong-du-dieu-kien'].includes(t.aiVerdict!)).length
  assert.equal(F.overview('tp', 30).table!.find((r) => r.key === 'de-nghi-khac')!.aiWarnRate, Math.round((100 * warned) / hc.length))
})

test('the mock config has the BFF shape, read and after saving', async () => {
  const app = await real(USER.lead)
  try {
    sameShape([await app.call('GET', '/api/config')], [F.config(), F.config(true)])
    sameShape([await app.call('PUT', '/api/admin/config', { orgName: 'Công ty', terms: { hoSo: 'phiếu' }, printNationalHeader: false })], [F.config()])
    await app.call('PUT', '/api/admin/config', { orgName: 'a"b', terms: {}, printNationalHeader: true }, 400)
  } finally { await app.close() }
})

test('the mock refuses the settings as the BFF does', async () => {
  const app = await real(USER.admin)
  try { await app.call('PUT', '/api/admin/config', { orgName: null, terms: {}, printNationalHeader: true }, 403) } finally { await app.close() }
  assert.equal(F.canConfigure('admin'), false)
  assert.equal(F.canConfigure('lead'), true)
  const system = await real(USER.ht)
  try { await system.call('PUT', '/api/admin/config', { orgName: 'Công ty', terms: {}, printNationalHeader: true }) } finally { await system.close() }
  assert.equal(F.canConfigure('ht'), true)
})

// The builder routes. A process whose BPMN embeds its spec opens in the form; the embedded text is written here, so this
// holds whether or not the bundled files embed one.
const escXml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const embed = (xml: string, spec: unknown): string => (xml.includes('https://placetflow.local/spec') ? xml
  : xml.replace(/<process\b[^>]*>/, (open) => `${open}<extensionElements><placetflow:spec xmlns:placetflow="https://placetflow.local/spec">${escXml(JSON.stringify(spec))}</placetflow:spec></extensionElements>`))
const BUILDER = '/api/admin/builder'

test('the mock catalog and administration rows have the BFF shape', async () => {
  const [catalog, rows] = await realAll('admin', [`${BUILDER}/catalog`, '/api/admin/processes'])
  sameShape([catalog], [B.catalog()])
  // A row with a waiting review, one with none, and one whose health could not be read: the mock lists all three.
  const [none] = await realAll('admin', ['/api/admin/processes'], { empty: true })
  const [unread] = await realAll('admin', ['/api/admin/processes'], { healthUnread: true })
  assert.equal(unread[0].health, null)
  // With its tables read the row says the way a case goes; without them it does not.
  const tables = { rows: [], states: [], dmn: readFileSync(new URL('../../../processes/xac-nhan-sinh-vien.dieu-kien.dmn', import.meta.url), 'utf8') }
  const [drawn] = await realAll('admin', ['/api/admin/processes'], { baiHoc: tables })
  // One deployed before a paper had to wait for an approval.
  const key = 'xac-nhan-sinh-vien', kept = XML[key]
  XML[key] = kept.replace('</process>', '<serviceTask id="ghi" flowable:type="external-worker" flowable:topic="ghi-du-lieu"/><sequenceFlow id="lac" sourceRef="start" targetRef="ghi"/></process>')
  const [refused] = await realAll('admin', ['/api/admin/processes'], { baiHoc: tables }).finally(() => { XML[key] = kept })
  assert.ok(refused.some((r: { refusals?: string[]; fixIn?: string }) => r.refusals?.length && r.fixIn === 'file'))
  sameShape([rows, none, unread, drawn, refused], [B.adminRows('admin')])
})


test('the bundled rows hold their spec on both sides', async () => {
  for (const who of ['admin', 'qtdt']) {
    const [rows] = await realAll(who, ['/api/admin/processes'])
    for (const r of rows) assert.equal(B.adminRows(who).find((m) => m.key === r.key)?.hasSpec, r.hasSpec, `${who} ${r.key}`)
    assert.ok(rows.every((r: { hasSpec: boolean }) => r.hasSpec), who)
  }
})

test('the mock upload loses its spec with the reason the BFF gives', () => {
  const key = 'xac-nhan-sinh-vien'
  const spec = JSON.parse(readFileSync(new URL(`../../../processes/specs/${key}.json`, import.meta.url), 'utf8')) as ProcessSpec
  const { specStripped } = checkUploadedSpec([{ name: `${key}.bpmn20.xml`, xml: embed(XML[key].replace('<process ', '<!-- sửa tay --><process '), spec) }], SOURCES)
  assert.equal(specStripped, B.STRIPPED)
})

test('the mock specs are what normalizeSpec gives back, so the mock opens them as the BFF would', () => {
  for (const key of ['de-nghi-mua-sam', 'de-nghi-chi-phi', 'xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']) {
    assert.deepEqual(normalizeSpec(B.specAnswer(key)!.spec), B.specAnswer(key)!.spec)
    assert.deepEqual(validateSpec(B.specAnswer(key)!.spec, { sources: SOURCES }), [])
  }
})

test('the mock suggestion has the BFF shape in all three parts', async () => {
  const real1 = await realAll('admin', [[`${BUILDER}/suggest`, { description: 'Mô tả đủ dài của một quy trình, trên 20 triệu thì lưu ý', part: 1 }]])
  const real2 = await realAll('admin', [[`${BUILDER}/suggest`, { description: 'Mô tả đủ dài của một quy trình, trên 20 triệu thì lưu ý', part: 2, partial: real1[0].spec }]])
  const real3 = await realAll('admin', [[`${BUILDER}/suggest`, { description: 'Mô tả đủ dài của một quy trình, trên 20 triệu thì lưu ý', part: 3, partial: real2[0].spec }]])
  for (const [answer, part] of [[real1[0], 1], [real2[0], 2], [real3[0], 3]] as [{ status: string }, number][]) {
    assert.equal(answer.status, 'ok')
    sameShape([answer], [B.suggestAnswer(part)])
  }
})

test('the mock upload preview answers in the shapes the BFF does', async () => {
  const pkg = (key: string, edit: (x: string) => string = (x) => x) => readdirSync(new URL('../../../processes/', import.meta.url)).filter((n) => n.startsWith(`${key}.`))
    .map((name) => ({ name, content: edit(readFileSync(new URL(`../../../processes/${name}`, import.meta.url), 'utf8')) }))
  const app = await real(USER.admin)
  // duyet-to-trinh is the one bundled package with a budget ledger; its group is Ban Giám đốc.
  const board = await real({ ...USER.admin, roles: ['quan-tri-quy-trinh', 'ban-giam-doc'] })
  try {
    const ask = async (files: { name: string; content: string }[], a = app) => (await a.inject('/api/admin/processes/preview', { files })).json()
    // A deployed key and a new one, with and without a ledger, so every shape is seen both ways.
    const goods = [await ask(pkg('xac-nhan-sinh-vien')), await ask(pkg('xac-nhan-sinh-vien', (x) => x.replace('id="xac-nhan-sinh-vien"', 'id="xac-nhan-moi"'))), await ask(pkg('duyet-to-trinh'), board)]
    const invalid = await ask(pkg('xac-nhan-sinh-vien', (x) => x.replace('</process>', '<scriptTask id="s1"/></process>')))
    for (const g of goods) assert.equal(g.ok, true, JSON.stringify(g).slice(0, 300))
    assert.equal(invalid.ok, false)
    sameShape(goods, [F.uploadPreview(), { ...F.uploadPreview(), replaces: { version: 1, running: 0 } }])
    sameShape([invalid], [F.uploadPreviewInvalid()])
  } finally { await app.close(); await board.close() }
})

// The tracking mock's graphs are literal data; they must stay what the server sends the requester.
for (const key of ['xac-nhan-sinh-vien', 'duyet-to-trinh']) {
  test(`mock tracking graph of ${key} equals the server's requester graph`, () => {
    const real = requesterGraph(graphJson(flowGraph(parseXml(XML[key]))))
    const mock = F.TRACK_GRAPHS[key]
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id)
    const edgeKey = (e: { from: string; to: string; label?: string }) => `${e.from}>${e.to}>${e.label ?? ''}`
    assert.equal(mock.start, real.start)
    assert.deepEqual([...mock.nodes].sort(byId), [...real.nodes].sort(byId))
    assert.deepEqual(mock.edges.map(edgeKey), real.edges.map(edgeKey)) // in order: the layout follows edge order
  })
}

test('mock /api/apps has the BFF shape and lists the apps of apps.json', async () => {
  const [realApps] = await realAll('sv', ['/api/apps'])
  sameShape([realApps], [F.apps('sv'), F.apps('ctsv')])
  assert.deepEqual(F.apps('sv').apps.map((a) => a.id), ['chat', 'mcp', 'tai-khoan'])
  assert.deepEqual(F.apps('ctsv').apps.map((a) => a.id), ['chat', 'mcp', 'tai-khoan'])
})

test('mock progress has the BFF shape, filters as the route does and refuses unwatched processes', async () => {
  const boards = ['xac-nhan-sinh-vien', 'duyet-to-trinh', 'de-nghi-khac'].map((k) => F.operationsBoard(k)), ask = (q = '') => F.progress(boards, new URLSearchParams(q))
  sameShape([...await realAll('ctsv', ['/api/progress']), ...await realAll('lead', ['/api/progress'])], [ask()])
  const all = ask()
  assert.equal(all.rows.length, all.counts.open)
  assert.equal(ask('loc=qua-han').total, all.counts.overdue)
  assert.ok(ask('loc=nguoi-gui').rows.every((r) => r.waitsFor === 'sender'))
  assert.ok(ask('quyTrinh=duyet-to-trinh&buoc=tpReview').rows.every((r) => r.step === ask('quyTrinh=duyet-to-trinh&buoc=tpReview').step))
  assert.throws(() => ask('quyTrinh=duyet-de-cuong'), { message: F.NOT_WATCHING })
})

test('mock operations list and board have the BFF shape and refuse unwatched processes', async () => {
  const [listReal, boardReal] = await realAll('ctsv', ['/api/operations', '/api/operations/xac-nhan-sinh-vien'])
  sameShape([listReal], [F.operations('ctsv'), F.operations('lead')])
  sameShape([boardReal, ...await realAll('lead', ['/api/operations/duyet-to-trinh'])], ['xac-nhan-sinh-vien', 'duyet-to-trinh', 'duyet-de-cuong'].map((k) => F.operationsBoard(k)))
  assert.deepEqual(F.operations('sv'), [])
  assert.ok(F.operations('lead').length >= 2)
  assert.equal(F.operations('ctsv').length, 1)
  const xn = F.operationsBoard('xac-nhan-sinh-vien')
  const rev = xn.columns.find((c) => c.kind === 'review')!
  assert.equal(rev.cases.length, 3)
  assert.ok(rev.cases.some((c) => c.overdue && c.hours === 80))
  assert.equal(xn.columns.find((c) => c.kind === 'supplement')!.cases.length, 1)
  assert.equal(xn.columns.find((c) => c.id === 'auto')!.cases.length, 1)
  assert.equal(F.operationsBoard('duyet-de-cuong').open, 0)
  const app = await real(USER.ctsv)
  try {
    const res = await app.inject('/api/operations/duyet-to-trinh')
    assert.equal(res.statusCode, 403)
    assert.equal(res.json().message, F.NOT_WATCHING)
  } finally { await app.close() }
})

test('mock impact answers have the BFF shape; a process without amount and unit has none', async () => {
  // t6 and the mock's task-tp1 are the same tờ trình (12.500.000 đ at Phòng Hành chính - Tổng hợp) over the same graph slice.
  const [impact] = await realAll('tp', ['/api/tasks/t6/impact'])
  sameShape([impact], [F.impact('task-tp1')])
  assert.equal(impact.level, F.impact('task-tp1').level)
  assert.throws(() => F.impact('task-1'), { status: 404 })
  for (const id of ['task-tp2', 'task-bgd1']) assert.equal(F.impact(id).summary.text, templateSummary(F.impact(id)), id)
  const inbox = F.tasks('tp')
  for (const t of inbox) assert.equal(t.impactLevel, ['task-tp1', 'task-tp2', 'task-tp3'].includes(t.id) ? F.impact(t.id).level : null, t.id)
})

test('mock Hỏi đáp answers have the BFF shape: permission, question with its three kinds of citation, node card, similar requests', async () => {
  const [quyen] = await realAll('tp', ['/api/hoi-dap/quyen'])
  sameShape([quyen], [F.hoiDapQuyen()])
  const [answer, node, similar] = await realAll('tp', [['/api/tro-ly', { cauHoi: 'Năm nay chi bao nhiêu cho in ấn?' }], '/api/hoi-dap/nut/Request%3Api%3Ahd-001', '/api/tasks/t6/tuong-tu'])
  assert.equal(answer.answer.by, 'ai')
  assert.ok(answer.citations.some((c: { open: boolean }) => !c.open), 'an aggregate citation')
  sameShape([answer], [F.hoiDapAnswer()])
  sameShape([node], [F.hoiDapNode('Request:pi:hd-001')])
  sameShape([similar], [F.similarRequests()])
})

test('mock black box routes have the BFF shape: list, a record (sound and not), time travel, and bad requests', async () => {
  const [list, last, rec, rec2, theo, followed] = await realAll('lead', ['/api/hop-den', '/api/hop-den?cursor=100', '/api/hop-den/128', '/api/hop-den/121', '/api/theo-ngay?ngay=2026-06-01', '/api/hop-den/theo-goi-y'])
  const [people, today] = await realAll('lead', ['/api/hop-den/nguoi', '/api/ban-sao/hom-nay'])
  sameShape([people], [F.hopDenNguoi('lead')])
  sameShape([today], [F.banSaoHomNay('lead'), F.banSaoHomNay('admin')])
  assert.deepEqual(followed, { coGoiY: 0, theo: 0 }, 'asking for a second look is no advice to follow')
  sameShape([followed], [F.hopDenTheoGoiY('lead')])
  assert.equal(list.items.length, 30)
  sameShape([list, last], [F.hopDenList('lead'), F.hopDenList('lead', 116)])
  // The fake engine knows no such case, so it gives no address; hop-den-routes.test.ts covers the one that has one.
  sameShape([rec, rec2], [128, 117, 116].map((seq) => ({ ...F.hopDenRecord('lead', seq), href: null })))
  sameShape([theo.ngay, theo.homNay], [F.theoNgay('lead', '2026-06-01').ngay, F.theoNgay('admin', '2026-06-01').homNay, F.theoNgay('qtdt', '2026-06-01').ngay])
  sameShape([theo], [F.theoNgay('lead', '2026-06-01')])
  assert.deepEqual([F.validNgay('2026-02-30'), F.validNgay('2026-13-01'), F.validNgay('1999-12-31'), F.validNgay('2099-01-01'), F.validNgay('2026-06-01')], [false, false, false, false, true])
})

// Spec 5 (bài học): the reasons are the graph's (C1 shape); the tờ trình gets the category and amount meanings so a proposal can exist.
const BH_REASON = 'Chưa có biên bản nghiệm thu'
const bhRow = (n: number, extra?: Record<string, unknown>) => ({ key: `Request:bh${n}`, unit: 'hcth', unit_label: 'Phòng Hành chính - Tổng hợp', category: 'thiet-bi', amount: 25_000_000, at: '2026-05-01', reasons: [{ decision: 'tu-choi', reason: BH_REASON }], ...extra })
const BH_ROWS = [1, 2, 3, 4].map((n) => bhRow(n)).concat(['thiet-bi', 'dich-vu', 'cong-tac-phi'].map((category, n) => bhRow(10 + n, { category, reasons: [{ decision: 'bo-sung', reason: 'Thuyết minh chưa rõ mục đích' }] })))
const BH_DMN = '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision id="duyetToTrinh_dieuKien"><decisionTable hitPolicy="COLLECT"><input><inputExpression><text>hangMuc</text></inputExpression></input>'
  + '<input><inputExpression><text>soTien</text></inputExpression></input><output name="reason"/><rule><inputEntry><text>== &quot;thiet-bi&quot;</text></inputEntry><inputEntry><text>&gt;= 25000000</text></inputEntry>'
  + `<outputEntry><text>&quot;${BH_REASON}&quot;</text></outputEntry></rule></decisionTable></decision></definitions>`

test('mock lesson routes have the BFF shape: the list (with and without fields), hide, apply a rule, the requester warnings', async () => {
  const admin = { username: 'qt.quytrinh', name: 'Lê Minh Châu', roles: ['quan-tri-quy-trinh', 'ban-giam-doc', 'ctsv'] }
  const staff = { username: 'nv1', name: 'Nhân viên', roles: ['sinh-vien', 'nhan-vien'] }
  const baiHoc = { rows: BH_ROWS, states: [], dmn: BH_DMN, meanings: true }
  const app = await real(admin, { baiHoc })
  let list: { items: { ma: string; proposal: unknown }[] }, other: unknown, hidden: { item: { hidden: boolean } }, applied: { item: { rule: { version: number } } }
  try {
    list = await app.call('GET', '/api/bai-hoc?quyTrinh=duyet-to-trinh')
    other = await app.call('GET', '/api/bai-hoc?quyTrinh=xac-nhan-sinh-vien')
    const ma = list.items[0].ma
    hidden = await app.call('POST', '/api/bai-hoc/an', { quyTrinh: 'duyet-to-trinh', ma, an: true })
    applied = await app.call('POST', '/api/bai-hoc/luat', { quyTrinh: 'duyet-to-trinh', ma, version: 1, text: BH_REASON, category: 'thiet-bi', min: 25_000_000 })
  } finally { await app.close() }
  assert.equal(list.items.length, 2)
  assert.ok(list.items[0].proposal && list.items[1].proposal === null, 'one lesson with a proposal, one without')
  assert.equal(hidden.item.hidden, true)
  assert.equal(applied.item.rule.version, 1)
  const mockRule = { text: BH_REASON, category: 'thiet-bi', min: 25_000_000, version: 1, by: 'qt.quytrinh', at: new Date().toISOString() }
  const mockList = F.baiHoc('de-nghi-chi-phi')
  sameShape([list, other, hidden, applied], [mockList, F.baiHoc('de-nghi-mua-sam'), { item: mockList.items[0] }, { item: { ...mockList.items[0], rule: mockRule } }])
  const warn = await real(staff, { baiHoc, starters: true })
  let withFields: { fields: unknown }, without: { fields: unknown }
  try {
    withFields = await warn.get('/api/bai-hoc/canh-bao?processId=duyet-to-trinh%3A1%3A1')
    without = await warn.get('/api/bai-hoc/canh-bao?processId=xac-nhan-sinh-vien%3A1%3A1')
  } finally { await warn.close() }
  assert.ok(withFields.fields && without.fields === null)
  sameShape([withFields, without], [F.canhBao('duyet-to-trinh:1:1'), F.canhBao('xac-nhan-sinh-vien:1:1')])
})

// Spec 4 (quy chế): the seven routes over a fake gateway holding the enterprise's bundled processes and one decision table.
const DN = (p: string): string => readFileSync(new URL(`../../../processes/doanh-nghiep/${p}`, import.meta.url), 'utf8')
async function realQuyChe() {
  const db: {
    quy_che: { ma: string; ten: string; phien_ban: number; at: string }[]
    dieu: ({ ma: string; phien_ban: number } & Record<string, unknown>)[]
    lk: { ma: string; ref: string; loai: string; quy_trinh: string; dich: string; trang_thai?: string; at?: string }[]
  } = { quy_che: [], dieu: [], lk: [] }
  const val = (url: URL, k: string): string | null => { const v = url.searchParams.get(k); return v === null ? null : v.replace(/^eq\./, '').replace(/^"|"$/g, '') }
  const gw = async (_tok: string, path: string, opts: GwOptions = {}): Promise<unknown> => {
    const url = new URL(`http://x${path}`)
    if (opts.raw && path.includes('/process-definitions/')) return DN(`${path.includes('tam-ung') ? 'tam-ung' : 'mua-sam'}.bpmn20.xml`)
    if (opts.raw) return DN('mua-sam.cap-duyet.dmn')
    if (path.startsWith('/data/cau_hinh?')) return []
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 2, data: [{ id: 'mua-sam:1:1', key: 'mua-sam', name: 'Đề nghị mua sắm' }, { id: 'tam-ung:1:1', key: 'tam-ung', name: 'Tạm ứng' }] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { data: [{ deploymentId: 'd1', resourceName: 'cap.dmn' }] }
    if (path.startsWith('/workflow/runtime/process-instances?')) return { total: 3 }
    if (path === '/data/rpc/ekg_mo_phong') {
      return { requests: [{ key: 'Request:import:1', label: 'Quảng cáo · 02/03/2026', unit: 'mkt', process: 'mua-sam', amount: 4.5e6, status: 'approved', submittedAt: '2026-03-02', decidedAt: '2026-03-02' }],
        budgets: [{ unit: 'mkt', label: 'Phòng Marketing', limit: 600e6, headThreshold: 5e6 }, { unit: 'kho', label: 'Kho vận', limit: 300e6, headThreshold: 3e6 }] }
    }
    if (path === '/workflow-dmn/dmn-rule/execute') {
      const v = Object.fromEntries((opts.body as { inputVariables: { name: string; value: number }[] }).inputVariables.map((x) => [x.name, x.value]))
      const up = v.dm_nguong_truong_phong < v.soTien
      return { resultVariables: [[{ name: 'capDuyet', value: up ? 'ban-giam-doc' : 'truong-phong' }, { name: 'lyDoChuyenCap', value: up ? 'Vượt ngưỡng Trưởng phòng được duyệt' : '' }]] }
    }
    const by = (r: { ma?: string; ref?: string }) => (!val(url, 'ma') || r.ma === val(url, 'ma')) && (!val(url, 'ref') || r.ref === val(url, 'ref'))
    if (url.pathname === '/data/quy_che') return db.quy_che.filter(by)
    if (url.pathname === '/data/quy_che_dieu') return db.dieu.filter((r) => by(r) && (!val(url, 'phien_ban') || r.phien_ban === +val(url, 'phien_ban')!)).map(({ ma, phien_ban, ...c }) => c)
    if (url.pathname === '/data/quy_che_lien_ket') return db.lk.filter((r) => by(r) && (!val(url, 'trang_thai') || r.trang_thai === val(url, 'trang_thai')))
    if (path === '/data/rpc/quy_che_luu') {
      const p = (opts.body as { p: { ma: string; ten: string; dieu: Record<string, unknown>[] } }).p
      const cur = db.quy_che.find((r) => r.ma === p.ma)
      const v = (cur?.phien_ban ?? 0) + 1
      db.quy_che = db.quy_che.filter((r) => r.ma !== p.ma).concat({ ma: p.ma, ten: p.ten, phien_ban: v, at: ago(0) })
      db.dieu.push(...p.dieu.map((d) => ({ ma: p.ma, phien_ban: v, ...d })))
      return { ma: p.ma, phien_ban: v, moi: true }
    }
    if (path === '/data/rpc/quy_che_lien_ket_luu') {
      const p = (opts.body as { p: { ma: string; ref: string; loai: string; quy_trinh: string; dich: string; trang_thai?: string } }).p
      db.lk = db.lk.filter((r) => !(r.ma === p.ma && r.ref === p.ref && r.loai === p.loai && r.quy_trinh === p.quy_trinh && r.dich === p.dich)).concat({ ...p, at: ago(0) })
      return p
    }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const user = { username: 'qt', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'u' }
  const quyCheAi = { propose: async () => [{ id: 'luat:mua-sam:muaSam_capDuyet#r4', lyDo: 'Cùng ngưỡng' }] }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} }, verifyUser: async () => user, quyCheAi } as unknown as AppDeps)
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: Record<string, unknown>) => {
    const res = await app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
    assert.equal(res.statusCode, 200, `${method} ${url}: ${res.body}`)
    return res.json()
  }
  return { app, call }
}

test('mock quy chế answers have the BFF shape: all seven routes, a new version with its comparison, links of every state', async () => {
  const { app, call } = await realQuyChe()
  const V1 = 'Điều 1. Thẩm quyền phê duyệt\nVượt ngưỡng Trưởng phòng được duyệt thì Ban Giám đốc duyệt.\nĐiều 2. Hồ sơ\nLưu hồ sơ.'
  const V2 = 'Điều 1. Thẩm quyền phê duyệt\nVượt mức mới thì Ban Giám đốc duyệt.\nĐiều 3. Khác\nNội dung khác.' // Điều 1 changed, Điều 2 gone, Điều 3 new
  try {
    const reg1 = await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V1 })
    const base = '/api/quy-che/quy-che-chi-tieu'
    const link = { ref: 'Điều 1', loai: 'luat', quyTrinh: 'mua-sam', dich: 'muaSam_capDuyet#r4' }
    const proposed = await call('POST', `${base}/de-xuat`, { ref: 'Điều 1' })
    // R4 stays proposed (state null in the detail), the step is confirmed (state ok).
    const manual = await call('POST', `${base}/lien-ket`, { ...link, loai: 'buoc', dich: 'tpReview', trangThai: 'dong-y' })
    const reg2 = await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: V2 })
    const preview = await call('POST', '/api/quy-che/xem-truoc', { ten: 'Quy chế chi tiêu', text: V1 })
    const [list, detail, detail1, compare, cands] = await Promise.all([call('GET', '/api/quy-che'), call('GET', base), call('GET', `${base}?phienBan=1`),
      call('GET', `${base}/so-sanh`), call('GET', '/api/quy-che/ung-vien?quyTrinh=mua-sam')])
    assert.ok(detail.chuaThucThi.length > 0 && cands.items.length > 0 && compare.dieu.some((d: { anhHuong: unknown[] }) => d.anhHuong.length > 0))

    const s = F.quyCheSeed()
    const mReg2 = F.quyCheRegister('admin', s, { ten: 'Quy chế chi tiêu', text: 'Điều 1. Phạm vi áp dụng\nMới.\nĐiều 2. Định mức chi\nMỗi phòng chi trong định mức năm được giao.\nĐiều 3. Chia nhỏ khoản chi\nKhông chia nhỏ khoản chi để né ngưỡng phê duyệt.\nĐiều 4. Thẩm quyền phê duyệt\nĐã đổi.' })
    sameShape([reg1, reg2], [mReg2])
    sameShape([list], [F.quyCheList('admin', s), F.quyCheList('lead', s)])
    sameShape([detail, detail1], [F.quyCheDetail('admin', s, s.ma), F.quyCheDetail('lead', s, s.ma, 1)])
    sameShape([compare], [F.quyCheCompare('admin', s, s.ma)])
    sameShape([preview], [F.quyChePreview('admin', s, { ten: 'Quy chế chi tiêu', text: 'Điều 1. Phạm vi áp dụng\nKhác.' })])
    sameShape([proposed, manual], [F.quyCheDeXuat('admin', F.quyCheSeed(), s.ma, { ref: 'Điều 1' }), F.quyCheLink('admin', F.quyCheSeed(), s.ma, { ref: 'Điều 2', loai: 'luat', quyTrinh: 'mua-sam', dich: 'dinh-muc#r1', trangThai: 'dong-y' })])
    sameShape([cands], [F.quyCheUngVien('admin', 'mua-sam')])
    // Both sides refuse the same requests with the same status: version 0 is 404, a target that is no candidate is 400.
    const status = async (method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => (await app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })).statusCode
    const mockStatus = (fn: () => unknown) => { try { fn(); return 200 } catch (e) { return (e as ApiError).status } }
    assert.equal(await status('GET', `${base}?phienBan=0`), 404)
    assert.equal(mockStatus(() => F.quyCheDetail('admin', s, s.ma, 0)), 404)
    assert.equal(await status('POST', `${base}/lien-ket`, { ...link, dich: 'muaSam_capDuyet#r99', trangThai: 'dong-y' }), 400)
    assert.equal(mockStatus(() => F.quyCheLink('admin', s, s.ma, { ref: 'Điều 2', loai: 'luat', quyTrinh: 'mua-sam', dich: 'khong-co#r9', trangThai: 'dong-y' })), 400)
    // The mock's errors carry the BFF's words.
    assert.throws(() => F.quyCheDetail('admin', s, 'khong-co'), { status: 404, body: { message: 'Không tìm thấy quy chế này' } })
  } finally { await app.close() }
})

test('mock simulation answers have the BFF shape: the detail flag, the form with a suggestion, a run with a move, the same refusals', async () => {
  const { app, call } = await realQuyChe()
  try {
    const text = (n: string) => `Điều 4. Thẩm quyền phê duyệt\nTrưởng phòng được duyệt khoản chi đến ${n} đồng.`
    await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: text('5.000.000') })
    const base = '/api/quy-che/quy-che-chi-tieu'
    await call('POST', `${base}/lien-ket`, { ref: 'Điều 4', loai: 'luat', quyTrinh: 'mua-sam', dich: 'muaSam_capDuyet#r4', trangThai: 'dong-y' })
    await call('POST', '/api/quy-che', { ten: 'Quy chế chi tiêu', text: text('3.000.000') })
    const detail = await call('GET', base)
    const form = await call('GET', `${base}/mo-phong?ref=${encodeURIComponent('Điều 4')}`)
    const run = await call('POST', `${base}/mo-phong`, { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: 3e6 }] })
    assert.equal(detail.dieu[0].moPhong, true)
    assert.deepEqual(form.goiY, { cu: 5e6, moi: 3e6, tuPhienBan: 1 })
    assert.equal(run.doiCap, 1)

    const s = F.quyCheSeed()
    const t = F.quyCheDetail('admin', s, s.ma).dieu.map((d) => `${d.ref}. ${d.tieuDe}\n${d.noiDung}`).join('\n').replace('5.000.000', '3.000.000')
    F.quyCheRegister('admin', s, { ten: 'Quy chế chi tiêu', text: t })
    const mForm = F.quyCheMoPhongForm('admin', s, s.ma, 'Điều 4')
    assert.deepEqual(mForm.goiY, form.goiY)
    // The rest of the detail is compared by the test above; here only the new flag, on every clause of both sides.
    assert.ok([detail, F.quyCheDetail('admin', s, s.ma)].every((d) => d.dieu.every((c: { moPhong: unknown }) => typeof c.moPhong === 'boolean')))
    assert.deepEqual(F.quyCheDetail('admin', s, s.ma, 1).dieu.map((c) => c.moPhong).filter(Boolean), [], 'an old version is never simulated')
    sameShape([form], [mForm])
    sameShape([run], [F.quyCheMoPhong('admin', s, s.ma, { ref: 'Điều 4', thayDoi: [{ donVi: 'mkt', nguong: 3e6 }] })])
    const status = async (method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => (await app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })).statusCode
    const mockStatus = (fn: () => unknown) => { try { fn(); return 200 } catch (e) { return (e as ApiError).status } }
    assert.equal(await status('GET', `${base}/mo-phong?ref=${encodeURIComponent('Điều 9')}`), 400)
    assert.equal(mockStatus(() => F.quyCheMoPhongForm('admin', s, s.ma, 'Điều 9')), 400)
    assert.equal(await status('POST', `${base}/mo-phong`, { ref: 'Điều 4', thayDoi: [{ donVi: 'khong-co', nguong: 1 }] }), 400)
    assert.equal(mockStatus(() => F.quyCheMoPhong('admin', s, s.ma, { ref: 'Điều 4', thayDoi: [{ donVi: 'khong-co', nguong: 1 }] })), 400)
  } finally { await app.close() }
})

test('mock digital twin answers have the BFF shape: search, node card, and the two export documents', async () => {
  const [tim, nut, nutOrg, ld, ngsi] = await realAll('lead', ['/api/ban-sao/tim?q=marketing', '/api/ban-sao/nut?key=Unit%3Amkt', '/api/ban-sao/nut?key=Organization%3Aplacetflow', '/api/ban-sao/xuat?dang=jsonld', '/api/ban-sao/xuat?dang=ngsi'])
  sameShape([tim], [F.banSaoTim('lead', 'marketing')])
  sameShape([nut, nutOrg], [F.banSaoNut('lead', 'Unit:mkt'), F.banSaoNut('lead', 'Organization:placetflow')])
  assert.ok(tim.items.length > 0 && nut.links.length > 0, 'the real side has content to compare')
  // The mock export is a static stand-in (the server's mapping imports node:crypto, which the browser build cannot): same top-level
  // keys, and every key of its sample object is one the real mapping writes.
  const mockLd = F.banSaoXuat('lead', 'jsonld') as { '@graph': Record<string, unknown>[] }
  assert.deepEqual(Object.keys(mockLd).sort(), Object.keys(ld).sort())
  assert.ok(Object.keys(mockLd['@graph'][0]).every((k) => ld['@graph'].some((o: Record<string, unknown>) => k in o)))
  const mockNgsi = F.banSaoXuat('lead', 'ngsi') as Record<string, unknown>[]
  assert.ok(Object.keys(mockNgsi[0]).every((k) => ngsi.some((o: Record<string, unknown>) => k in o)))
  assert.throws(() => F.banSaoXuat('lead', 'xml'), { status: 400 })
})

// Spec 6 (thay đổi): the four routes over a fake gateway holding two versions of the bundled mua-sam, a changed step name,
// a changed and an added row of the cấp duyệt table, open work, one confirmed clause link and a finished request.
async function realThayDoi() {
  const { shapeOf } = await import('../../../server/ekg/thay-doi.ts')
  const { clearDmnCache } = await import('../../../server/ekg/dmn-cache.ts')
  const BPMN = DN('mua-sam.bpmn20.xml')
  const CAP = DN('mua-sam.cap-duyet.dmn')
  const DK = DN('mua-sam.dieu-kien.dmn')
  const [P1, P2] = ['a', 'b'].map((c) => 'muaSam_capDuyet__' + c.repeat(32))
  const pin = (xml: string, k: string) => xml.split('muaSam_capDuyet</flowable:string>').join(`${k}</flowable:string>`)
  const r4 = /<rule id="r4">[\s\S]*?<\/rule>/.exec(CAP)![0]
  const CAP2 = CAP.replace(r4, r4.replace('Vượt ngưỡng Trưởng phòng được duyệt', 'Vượt mức Trưởng phòng được duyệt')).replace('</decisionTable>', `${r4.replaceAll('r4', 'r9').replace('Vượt ngưỡng Trưởng phòng được duyệt', 'Khoản lớn')}</decisionTable>`)
  const V: Record<string, string> = { 1: pin(BPMN, P1), 2: pin(BPMN.replace('name="Ban Giám đốc duyệt"', 'name="Ban Giám đốc xét duyệt"'), P2) }
  const cands = shapeOf({ key: 'mua-sam', name: 'Đề nghị mua sắm', bpmn: V[1], dmns: [{ xml: CAP }, { xml: DK }] }).candidates
  const cand = cands.find((c) => c.dich === 'muaSam_capDuyet#r4')!
  const vars = (unit: string) => [{ name: 'ledgerAmount', value: 'soTien' }, { name: 'ledgerUnit', value: 'cb_don_vi' }, { name: 'soTien', value: 1000 }, { name: 'cb_don_vi', value: unit }]
  const hist = [{ id: 'i1', processDefinitionId: 'mua-sam:1:10', startTime: '2026-01-05T00:00:00Z', variables: vars('hcth') }, { id: 'i2', processDefinitionId: 'mua-sam:2:20', startTime: '2026-02-05T00:00:00Z', variables: vars('hcth') }]
  const act = (pid: string, id: string, type: string, s: number) => ({ processInstanceId: pid, activityId: id, activityType: type, startTime: `2026-01-0${s}T00:00:00Z`, endTime: `2026-01-0${s}T02:00:00Z` })
  const acts = [act('a', 'tpReview', 'userTask', 1), act('a', 'bgdReview', 'userTask', 2), act('a', 'bgdReview', 'userTask', 3), act('a', 'end', 'endEvent', 4), act('b', 'tpReview', 'userTask', 1), act('b', 'supplement', 'userTask', 2), act('b', 'tpReview', 'userTask', 3), { ...act('b', 'bgdReview', 'userTask', 4), endTime: null }]
  // A link to a step id that is gone, whose text lives on under another id in version 2.
  const moved = shapeOf({ key: 'mua-sam', name: 'Đề nghị mua sắm', bpmn: V[2], dmns: [{ xml: CAP2 }, { xml: DK }] }).candidates.find((c) => c.loai === 'buoc' && c.dich === 'bgdReview')!
  const link = { ma: 'qc', ref: 'Điều 4', loai: 'luat', quy_trinh: 'mua-sam', dich: cand.dich, bam_dieu: 'D4', bam_dich: cand.bam, trang_thai: 'dong-y' }
  const stepLink = { ma: 'qc', ref: 'Điều 4', loai: 'buoc', quy_trinh: 'mua-sam', dich: 'buoc-cu', bam_dieu: 'D4', bam_dich: moved.bam, trang_thai: 'dong-y' }
  const gw = async (_tok: string, path: string, opts: GwOptions = {}): Promise<unknown> => {
    const url = new URL(`http://x${path}`)
    if (opts.raw && path.includes('/process-definitions/')) return V[decodeURIComponent(path.split('/process-definitions/')[1].split('/')[0]).split(':')[1]]
    if (opts.raw) return ({ [P1]: CAP, [P2]: CAP2, muaSam_capDuyet: CAP, muaSam_dieuKien: DK } as Record<string, string>)[decodeURIComponent(path.split('/deployments/')[1].split('/')[0])]
    if (url.pathname === '/workflow-dmn/dmn-repository/decisions') return { data: [{ deploymentId: url.searchParams.get('key'), resourceName: 'd.dmn' }] }
    if (url.pathname === '/workflow/repository/process-definitions') {
      const v = url.searchParams.get('version')
      if (url.searchParams.get('key') && url.searchParams.get('key') !== 'mua-sam') return { data: [] }
      const vs = url.searchParams.get('latest') === 'true' ? [2] : [2, 1].filter((x) => !v || x === +v)
      return { data: vs.map((x) => ({ id: `mua-sam:${x}:${x * 10}`, key: 'mua-sam', version: x, name: 'Đề nghị mua sắm' })) }
    }
    if (url.pathname === '/workflow/runtime/process-instances') return { total: hist.length }
    if (path === '/workflow/query/historic-process-instances') return { data: hist, total: hist.length }
    if (path === '/workflow/query/tasks') return { data: [{ processInstanceId: 'i1', taskDefinitionKey: 'bgdReview' }, { processInstanceId: 'i2', taskDefinitionKey: 'tpReview' }], total: 2 }
    if (url.pathname === '/workflow/history/historic-activity-instances') return { data: +url.searchParams.get('start')! ? [] : acts }
    if (url.pathname === '/data/vai_tro') return [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]
    if (url.pathname === '/data/ns_don_vi') return [{ ma_dv: 'hcth', ten: 'Phòng HCTH' }]
    if (url.pathname === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (url.pathname === '/data/quy_che') return [{ ma: 'qc', ten: 'Quy chế chi', phien_ban: 3 }]
    // eq. values are read literally, as PostgREST does: a quoted key finds nothing.
    const eq = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '') ?? null
    if (url.pathname === '/data/quy_che_dieu') return eq('ma') === null || eq('ma') === 'qc' ? [{ ma: 'qc', ref: 'Điều 4', tieu_de: 'Thẩm quyền', bam: 'D4' }] : []
    if (url.pathname === '/data/quy_che_lien_ket') return eq('quy_trinh') === 'mua-sam' ? [link, stepLink] : []
    if (url.pathname === '/data/cau_hinh') return []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  clearDmnCache()
  const user = { username: 'qt', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'u' }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} }, verifyUser: async () => user } as unknown as AppDeps)
  const call = async (method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => {
    const res = await app.inject({ method, url, headers: { authorization: 'Bearer test' }, ...(payload && { payload }) })
    return { status: res.statusCode, body: res.json() }
  }
  return { app, call }
}

test('mock thay đổi answers have the BFF shape: list, two versions, the canvas draft, actual paths, and the refusals', async () => {
  const { packageToGraph } = await import('../../../server/canvas/codec.ts')
  const { availableTemplates } = await import('../../../server/workflow/templates.ts')
  const { app, call } = await realThayDoi()
  try {
    const pkg = { bpmn: DN('mua-sam.bpmn20.xml'), dmns: ['mua-sam.cap-duyet.dmn', 'mua-sam.dieu-kien.dmn'].map((f) => ({ name: f, xml: DN(f) })) }
    const graph = packageToGraph(pkg, { sources: SOURCES, templates: availableTemplates() }).graph
    const ok = async (m: 'GET' | 'POST', u: string, b?: Record<string, unknown>) => { const r = await call(m, u, b); assert.equal(r.status, 200, `${m} ${u}: ${JSON.stringify(r.body)}`); return r.body }
    const [list, cmp, draft, paths] = [await ok('GET', '/api/thay-doi'), await ok('GET', '/api/thay-doi/mua-sam?tu=1&den=2'),
      await ok('POST', '/api/thay-doi/mua-sam/nhap', { graph, baseVersion: 1 }), await ok('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=1')]
    assert.ok(cmp.luat.length && cmp.quyChe.lienKet.length && cmp.quyChe.chuaCoDieu.length && paths.canh.length && paths.lapLai.length, 'the fake data gives every list an item')
    sameShape([list], [F.thayDoiList('admin'), F.thayDoiList('lead')])
    sameShape([cmp, draft], [F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '2' }), F.thayDoiCompare('admin', 'mua-sam', { draft: { graph, baseVersion: 1 } })])
    sameShape([paths], [F.thayDoiPaths('admin', 'mua-sam', '1'), F.thayDoiPaths('admin', 'mua-sam', '2')])
    // The refusals carry the same status and words on both sides.
    const mock = (fn: () => unknown) => { try { fn(); return {} as { status?: number; message?: string } } catch (e) { return { status: (e as ApiError).status, message: (e as ApiError).body?.message } } }
    const same = async (m: 'GET' | 'POST', u: string, fn: () => { status?: number; message?: string }) => { const r = await call(m, u, m === 'POST' ? { graph, baseVersion: 1 } : undefined); assert.deepEqual([r.status, r.body.message], [fn().status, fn().message], u) }
    await same('GET', '/api/thay-doi/khong-co', () => mock(() => F.thayDoiCompare('admin', 'khong-co')))
    await same('GET', '/api/thay-doi/mua-sam?tu=1&den=9', () => mock(() => F.thayDoiCompare('admin', 'mua-sam', { tu: '1', den: '9' })))
    await same('GET', '/api/thay-doi/mua-sam?tu=2&den=2', () => mock(() => F.thayDoiCompare('admin', 'mua-sam', { tu: '2', den: '2' })))
    await same('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=9', () => mock(() => F.thayDoiPaths('admin', 'mua-sam', '9')))
    await same('GET', '/api/thay-doi/mua-sam/duong-di?phienBan=x', () => mock(() => F.thayDoiPaths('admin', 'mua-sam', 'x')))
    assert.deepEqual(mock(() => F.thayDoiList('sv')), { status: 403, message: 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này' })
    assert.deepEqual(mock(() => F.thayDoiCompare('lead', 'mua-sam', { draft: { graph, baseVersion: 1 } })), { status: 403, message: 'Chỉ quản trị quy trình được dùng chức năng này' })
  } finally { await app.close() }
})

// The risk bulletin: the BFF route over the same graph read, units and waiting reviews as the mock gives the same items,
// in the same order, to the leader and to the head of HCTH, and nothing to anyone else.
test('mock bulletin has the BFF items and shape for the leader, a unit head and anyone else', async () => {
  const gw = async (_t: string, path: string, opts: GwOptions = {}): Promise<unknown> => {
    if (path === '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv') return F.BULLETIN_UNITS
    if (path === '/data/rpc/ekg_ban_tin') return F.bulletinRead()
    if (path === '/data/ban_tin_da_xem?select=key,at,nguoi,ly_do') return []
    if (path.startsWith('/data/nguon_ngoai?kieu=eq.tep') || path.startsWith('/data/ekg_nguon?view=like.ngoai_')) return []
    if (path.startsWith('/data/phieu_du_lieu_nhat_ky?')) return F.phieuHistory().filter((h) => h.trang_thai === 'tu-choi')
    if (path.startsWith('/data/phieu_du_lieu?')) return F.phieuRows()
    if (path === '/workflow/query/tasks') {
      if ((opts.body as { candidateUser?: string }).candidateUser) return { data: [] }
      const groups = (opts.body as { candidateGroupIn?: string[] }).candidateGroupIn
      const data = F.bulletinTasks().filter((t) => !groups || t.groups.some((g) => groups.includes(g))).map(({ groups: _, ...t }) => t)
      return { total: data.length, data }
    }
    if (path.startsWith('/workflow/repository/process-definitions?latest')) return { data: F.bulletinDefinitions() }
    if (path.startsWith('/data/cau_hinh')) return []
    if (/^\/workflow\/runtime\/tasks\/[^/]+\/identitylinks$/.test(path)) return [{ type: 'candidate', group: 'tp-hcth' }]
    if (path === '/data/ns_can_bo?select=ma_cb,ho_ten,don_vi,chuc_vu') return [{ ma_cb: 'cv.hcth', ho_ten: 'Lê Thu Hà', don_vi: 'hcth', chuc_vu: 'Chuyên viên' }]
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async (path: string) => ({ status: 200, body: path.includes('tp-hcth') ? [{ username: USER.tp!.username }] : [] })
  for (const who of ['lead', 'tp', 'ctsv', 'admin', 'ht']) {
    const app = await buildApp({ logger: false, gw, bffToken: async () => 'svc', ekgSync: { run: async () => ({}), touch() {}, start() {} },
      verifyUser: async () => ({ ...USER[who], token: 'user' }), narrateBulletin: async (b: Parameters<typeof templateSummary>[0]) => ({ text: templateSummary(b), by: 'template' }), idp } as unknown as AppDeps)
    app.chat = {} as typeof app.chat
    try {
      const res = await app.inject({ url: '/api/ban-tin', headers: { authorization: 'Bearer x' } })
      assert.equal(res.statusCode, 200, res.body)
      const real = res.json()
      const mock = F.banTin(who)
      assert.deepEqual(real.items, mock.items, who)
      assert.deepEqual(real.the, mock.the, who)
      assert.equal(real.level, mock.level, who)
      sameShape([real], [mock])
    } finally { await app.close() }
  }
  assert.ok(F.banTin('lead').items.some((i) => i.code === 'sharedContact') && !F.banTin('tp').items.some((i) => i.code === 'sharedContact'))
  assert.deepEqual(F.banTin('ctsv'), { level: null, items: [], the: [], summary: null, syncedAt: null, syncError: false, daXuLy: [] })
  assert.deepEqual(F.banTin('ht').items.map((i) => i.code), ['phieuGuiLoi'], 'the administrator gets the ticket never sent, nothing else')
  assert.ok(F.banTin('tp').items.some((i) => i.code === 'phieuQuaHan'))
  assert.ok(F.banTin('lead').items.some((i) => i.code === 'phieuKhongApDung'))
})

// Data change tickets: the BFF route over the same rows lists the same sources and tickets for the board, the administrator
// and the head of HCTH (only HCTH's source), and refuses whoever cannot see the map.
test('mock tickets of Liên thông are the BFF ones for each viewer', async () => {
  const gw = async (svc: string, path: string, opts?: GwOptions): Promise<unknown> => (path.startsWith('/data/ns_don_vi?') ? F.BULLETIN_UNITS : (F.phieuGateway as (s: string, p: string, o?: GwOptions) => Promise<unknown>)(svc, path, opts))
  for (const who of ['lead', 'ht', 'tp', 'ctsv']) {
    const app = await buildApp({ logger: false, gw, bffToken: async () => 'svc', ekgSync: { run: async () => ({}), touch() {}, start() {} },
      verifyUser: async () => ({ ...USER[who], token: 'user' }) } as unknown as AppDeps)
    try {
      const res = await app.inject({ url: '/api/lien-thong/phieu', headers: { authorization: 'Bearer x' } })
      const mock = await F.lienThongPhieu(who).catch((e: unknown) => ({ status: (e as ApiError).status, message: (e as ApiError).message }))
      if (res.statusCode !== 200) assert.deepEqual({ status: res.statusCode, message: res.json().message }, mock, who)
      else assert.deepEqual(res.json(), mock, who)
    } finally { await app.close() }
  }
  assert.deepEqual((await F.lienThongPhieu('tp')).nguon.map((s) => [s.view, s.xemDuoc]), [['ngoai_van_phong_pham', false], ['hc_doi_tac', true]])
  assert.ok(!JSON.stringify(await F.lienThongPhieu('ht')).includes('qtvt.example'), 'the receive address never leaves')
})
