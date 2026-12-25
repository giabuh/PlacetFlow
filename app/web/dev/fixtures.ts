// SPDX-License-Identifier: Apache-2.0
// Sample data for `vite --mode mock`, shaped like the BFF responses (app/server/index.ts). Never part of a build.
// The rules come from the server's own pure modules (browser-safe: no node: imports); web/dev/__tests__/parity.test.ts checks the
// shapes here against the real BFF.
import { requestGuidance, validateDraft } from '../../server/requests/assistance.ts'
import { whoDecides } from '../../server/requests/level-up.ts'
import type { Reminder } from '../../server/requests/types.ts'
import type { Holder } from '../../server/requests/holder.ts'
import { paperNote, type PaperNews } from '../../server/documents/papers.ts'
import { describe, leftEmpty, shownValue } from '../../server/workflow/forms.ts'
import { progressOf as progressOfSteps, withAnswers } from '../../server/workflow/progress.ts'
import { linkedData, ruleOf, codeLabel } from '../../server/sources/linked.ts'
import type { DangGoi, DichVuChiTiet, HangCho, PhieuMoi } from '../../server/dich-vu/types.ts'
import type { WebCardResponse } from '../../server/mcp/types.ts'
import { noRules } from '../../test/support/shown.ts'
import { SOURCES } from '../../test/support/test-sources.ts'
import { verdictFrom } from '../../server/requests/verdict.ts'
import { chooseView, decisionVerb, trailLine } from '../../server/insights/overview.ts'
import { DEFAULT_TERMS } from '../../server/org/terms.ts'
import { canStart } from '../../server/requests/catalog.ts'
import { ADMIN_ROLE, NOT_ADMIN, manages as ownerOf, uploadRefusal as refusalOf } from '../../server/workflow/ownership.ts'
import { parseXml, byTag, NS, dataObjects, processMeta } from '../../server/workflow/bpmn.ts'
import { readsBudget } from '../../server/ekg/concepts.ts'
import { impactOf } from '../../server/ekg/impact.ts'
import { khaiNiemOf, soSanhNganSach } from '../../server/ekg/tu-dien.ts'
import { goiYOf } from '../../server/tro-ly/goi-y.ts'
import { LEVEL_LABEL } from '../../server/ekg/format.ts'
import { vnToday, addDays } from '../../server/ekg/dates.ts'
import { bulletinOf, forViewer, overdueItems, sortItems, viewerOf } from '../../server/ekg/ban-tin.ts'
import { theOf, type ViecTre } from '../../server/tro-ly/the-ban-tin.ts'
import { createPhieu, maPhieu } from '../../server/ekg/phieu.ts'
import { theoGoiY } from '../src/features/tro-ly/theo-goi-y.ts'
import { highest } from '../../server/ekg/format.ts'
import { apiError } from '../src/core/api-error.ts'
import { money } from '../src/core/format.ts'
import type { ConfigResponse, RoleAdminResponse, RoleStep, Terms, UnitApprover, UnitLock, UnitSummary } from '../../server/org/types.ts'
import type { FlowGraph, FormProperty, PlannedStep, StepState } from '../../server/workflow/types.ts'
import type { BanTinGiaoTamListResponse, BulletinData, HienThi, ImpactLevel, PhieuField, PhieuRow, UsuallySlow } from '../../server/ekg/types.ts'
import { byWait } from '../../server/insights/operations.ts'
import type { BoardColumnKind, OperationsBoardResponse, OverviewDays, OverviewSpeed, OverviewTrend, ProgressResponse, ProgressRow } from '../../server/insights/types.ts'
import type { PluginManifest } from '../../server/plugins/types.ts'
import type { CanvasGraph } from '../../server/canvas/types.ts'

// Whether this server has a model (api.mock.ts ?khongAI=1 turns it off). With one, the content was read by it; without, the rules alone spoke.
export const model = { on: true }
const byOf = (verdict: unknown): 'ai' | 'luat' => (model.on && (verdict === 'hop-le' || verdict === 'can-luu-y') ? 'ai' : 'luat')
const withBy = <R extends { aiVerdict: string | null }>(r: R) => ({ ...r, ...(r.aiVerdict && { aiBy: byOf(r.aiVerdict) }) })

export type MockUser = { sub?: string; name: string; preferred_username: string; realm_access: { roles: string[] } }
export const USERS: Record<string, MockUser> = {
  sv: { name: 'Nguyễn Văn An', preferred_username: '2280600001', realm_access: { roles: ['sinh-vien'] } },
  ctsv: { name: 'Trần Thị Bình', preferred_username: 'canbo.ctsv', realm_access: { roles: ['ctsv'] } },
  admin: { name: 'Lê Minh Châu', preferred_username: 'qt.quytrinh', realm_access: { roles: ['ctsv', 'quan-tri-quy-trinh'] } },
  qtdt: { name: 'Quản trị Đào tạo', preferred_username: 'qt.daotao', realm_access: { roles: ['quan-tri-quy-trinh', 'phong-dao-tao'] } },
  lead: { name: 'Nguyễn Hiệu Trưởng', preferred_username: 'bgd.hieutruong', realm_access: { roles: ['ban-giam-doc'] } },
  tp: { name: 'Phạm Trưởng Phòng', preferred_username: 'tp.hcth', realm_access: { roles: ['nhan-vien', 'tp-hcth'] } },
  kt: { name: 'Đặng Thị Mai', preferred_username: 'ketoan', realm_access: { roles: ['nhan-vien', 'ke-toan'] } }, // keeps the budgets of every unit
  goi: { name: 'Quản trị hệ thống mẫu', preferred_username: 'qt.goi', realm_access: { roles: ['quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh'] } }, // installs a pack
  ht: { sub: 'u-ht', name: 'Vũ Quản Trị', preferred_username: 'qt.hethong', realm_access: { roles: ['quan-tri-he-thong'] } },
}

export type MockManagedUser = { id: string; username: string; firstName: string; lastName: string; email: string; enabled: boolean; roles: string[]; unit: string | null; title: string; hasPassword: boolean | null; full: boolean }
// Keycloak accounts for the user administration page (the BFF's /api/users): the signed-in `ht` first, then 24 more.
const FIRST = ['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Khoa', 'Lan', 'Minh', 'Nam', 'Oanh', 'Phúc']
export const managedUsers = (): MockManagedUser[] => [
  { id: 'u-ht', username: 'qt.hethong', firstName: 'Quản Trị', lastName: 'Vũ', email: 'qt.hethong@example.vn', enabled: true, roles: ['quan-tri-he-thong'], unit: null, title: '', hasPassword: true, full: false },
  ...Array.from({ length: 24 }, (_, i) => ({
    id: `u-${i + 1}`, username: `nv.${String(i + 1).padStart(3, '0')}`, firstName: FIRST[i % FIRST.length], lastName: i % 2 ? 'Trần Thị' : 'Nguyễn Văn',
    email: i % 5 === 4 ? '' : `nv.${String(i + 1).padStart(3, '0')}@example.vn`, enabled: i % 7 !== 6,
    roles: [['nhan-vien'], ['nhan-vien', 'tp-hcth'], ['quan-tri-quy-trinh'], ['ma-la-chua-co']][i % 4],
    ...({ 1: { unit: 'hcth', title: 'Trưởng phòng' }, 2: { unit: 'cnpm', title: 'Giảng viên' }, 3: { unit: 'qtvt', title: 'Nhân viên' } } as Record<number, { unit: string | null; title: string }>)[i] ?? { unit: null, title: '' },
    hasPassword: i !== 4, full: false, ...i === 23 && { username: 'admin', firstName: 'viên', lastName: 'Quản trị', email: 'admin@example.vn', roles: [], full: true },
  })),
]
export const NOT_SYSTEM_ADMIN = 'Chỉ quản trị hệ thống được dùng chức năng này'

// The BFF's /api/units: the label of the fallback role, and per unit its approvers (holders of its role in Keycloak).
// `locked` is null, 'system', 'shared' or 'unsupported'; ids are those of managedUsers (u-7 is a locked account).
export const approver = (id: string): UnitApprover | undefined => {
  const u = managedUsers().find((x) => x.id === id)
  return u && { id: u.id, username: u.username, name: `${u.lastName} ${u.firstName}`.trim(), enabled: u.enabled }
}
export const FALLBACK_ROLE = 'Ban Giám đốc'
export const units = (): UnitSummary[] => [
  { ma: 'hcth', ten: 'Phòng Hành chính - Tổng hợp', role: 'tp-hcth', approvers: ['u-2'], members: 8, locked: null as UnitLock, roleMissing: false },
  { ma: 'qtvt', ten: 'Phòng Quản trị - Vật tư', role: null as string | null, approvers: [], members: 0, locked: null as UnitLock, roleMissing: false },
  { ma: 'ban-giam-doc', ten: 'Ban Giám đốc', role: 'ban-giam-doc', approvers: ['u-ht'], members: 3, locked: 'system' as UnitLock, roleMissing: false },
  { ma: 'cnpm', ten: 'Bộ môn Công nghệ phần mềm', role: 'tbm-cntt', approvers: ['u-7', 'u-3'], members: 12, locked: null as UnitLock, roleMissing: false },
].map((u) => ({ ...u, approvers: u.approvers.map(approver) as UnitApprover[] }))

// The BFF's /api/role-admin: labeled roles with holder counts and kind (unit | system | custom), plus roles with no label.
const PROTECTED = ['admin', 'nhan-vien', 'ban-giam-doc', 'quan-tri-quy-trinh', 'quan-tri-he-thong']
const ROLE_STEPS: Record<string, RoleStep[]> = { ctsv: [{ process: 'Giấy xác nhận sinh viên', step: 'Cán bộ duyệt' }, { process: 'Đăng ký vay vốn', step: 'Kiểm tra hồ sơ' }], 'ban-giam-doc': [{ process: 'Duyệt tờ trình', step: 'Ban Giám đốc duyệt' }, { process: 'Đề nghị mua sắm', step: 'Ban Giám đốc duyệt' }, { process: 'Tạm ứng', step: 'Ban Giám đốc duyệt' }, { process: 'Thanh toán', step: 'Ban Giám đốc duyệt' }], 'phong-dao-tao': [{ process: 'Duyệt đề cương học phần', step: 'Phòng Đào tạo duyệt' }] }
export const roleAdmin = (): RoleAdminResponse => ({
  rows: roles().map((r, i) => {
    const unit = units().find((u) => u.role === r.ma && !u.locked)
    return { ...r, holders: (i * 3) % 7, steps: ROLE_STEPS[r.ma] ?? [], kind: unit ? 'unit' as const : PROTECTED.includes(r.ma) ? 'system' as const : 'custom' as const, ...(unit ? { unit: unit.ma } : {}) }
  }),
  unlabeled: ['khao-thi', 'ma-la-chua-co'],
})

// The BFF's /api/admin/status: the six core services measured for quan-tri-he-thong, and the webhook line.
export const systemStatus = () => ({
  checkedAt: new Date().toISOString(),
  services: [
    { id: 'identity', label: 'Định danh (Keycloak)', ok: true, ms: 42 },
    { id: 'gateway', label: 'Cổng API (APISIX)', ok: true, ms: 8 },
    { id: 'data', label: 'Dữ liệu (PostgreSQL + PostgREST)', ok: true, ms: 15 },
    { id: 'workflow', label: 'Quy trình (Flowable)', ok: true, ms: 60, note: 'Flowable 7.1.0 (default)' },
    { id: 'storage', label: 'Lưu trữ tệp (SeaweedFS)', ok: true, ms: 11 },
    model.on ? { id: 'ai', label: 'AI', ok: true, ms: 24 } : { id: 'ai', label: 'AI', ok: true, ms: 0, off: true as const },
  ],
  webhook: { on: true, lastSent: new Date(Date.now() - 4 * 60_000).toISOString(), pending: 0, failed: 1 },
  hopDen: { pending: 0, reconciling: 0, total: 0, oldestAt: null, oldestAgeMs: null, lastRecoveredAt: null },
})

// The BFF's /api/apps (server/integrations/apps.json): filtered by the viewer's roles; the mock keeps Chat and the MCP door on so every entry is visible.
const PORTAL_APPS = [
  { id: 'chat', name: 'Chat', description: 'Trao đổi theo phòng ban và nhận thông báo việc từ bot PlacetFlow', url: '/chat/oauth/gitlab/login', icon: 'chat', external: true, roles: ['*'] },
  { id: 'mcp', name: 'Kết nối trợ lý AI', description: 'Dùng PlacetFlow từ Claude hoặc ChatGPT bằng tài khoản của bạn', url: '#/ket-noi-ai', icon: 'app', external: false, roles: ['*'] },
  { id: 'tai-khoan', name: 'Tài khoản và mật khẩu', description: 'Đổi mật khẩu, đăng ký vân tay hoặc khuôn mặt để xác nhận', url: '#/tai-khoan', icon: 'account', external: false, roles: ['*'] },
]
export const apps = (who = 'ctsv') => ({
  apps: PORTAL_APPS
    .filter((a) => a.roles.includes('*') || a.roles.some((r) => (USERS[who]?.realm_access?.roles ?? []).includes(r)))
    .map(({ roles: _, ...a }) => a),
})

export const webCard = (): WebCardResponse => ({ id: 'the-1', kind: 'to-chuc', title: 'Sửa đơn vị', expiresAt: Date.now() + 12 * 60_000,
  lines: [{ label: 'Tên đơn vị', before: 'Phòng Quản trị - Vật tư', after: 'Phòng Quản trị thiết bị' }, { label: 'Người duyệt', before: 'Trần Thị Bình', after: 'Lê Minh Châu' }, { label: 'Ghi chú', after: 'Áp dụng từ 01/01/2027' }],
  calls: [{ method: 'PUT', path: '/api/units/qtvt', body: { ten: 'Phòng Quản trị thiết bị', approvers: ['u-3'] } }] })

// api.vai_tro: the label of each Keycloak realm role (`ten` copies the realm description) and its office.
export const roles = () => [
  ['admin', 'Quản trị toàn quyền hệ thống', ''],
  ['sinh-vien', 'Sinh viên', ''],
  ['ctsv', 'Cán bộ Công tác sinh viên', 'Phòng Công tác sinh viên'],
  ['giang-vien', 'Giảng viên', ''],
  ['phong-dao-tao', 'Chuyên viên Phòng Đào tạo', 'Phòng Đào tạo'],
  ['nhan-vien', 'Nhân viên', ''],
  ['ban-giam-doc', 'Ban Giám đốc', 'Ban Giám đốc'],
  ['quan-tri-quy-trinh', 'Quản trị quy trình', ''],
  ['quan-tri-he-thong', 'Quản trị hệ thống', ''],
  ['tbm-cntt', 'Trưởng bộ môn Công nghệ phần mềm', 'Bộ môn Công nghệ phần mềm'],
  ['tbm-qtkd', 'Trưởng bộ môn Quản trị kinh doanh', 'Bộ môn Quản trị kinh doanh'],
  ['tp-hcth', 'Trưởng phòng Hành chính - Tổng hợp', 'Phòng Hành chính - Tổng hợp'],
  ['tp-qtvt', 'Trưởng phòng Quản trị - Vật tư', 'Phòng Quản trị - Vật tư'],
].map(([ma, ten, phong_ban]) => ({ ma, ten, phong_ban }))

// Flowable's form-data properties (RestFormProperty), as the BPMNs in app/processes declare them. The start form has
// value null; /api/tasks/:id fills each value from the instance (`?? ''`), so a task form never holds null.
type MockFormOption = { id: string; name: string }
type MockField = FormProperty & { name: string; value: string | null; readable: boolean; writable: boolean; required: boolean; datePattern: null; enumValues: MockFormOption[] }
const field = (id: string, name: string, type = 'string', { required = false, enumValues = [] }: { required?: boolean; enumValues?: MockFormOption[] } = {}): MockField =>
  ({ id, name, type, value: null, readable: true, writable: true, required, datePattern: null, enumValues })
const opts = (...rows: [string, string][]): MockFormOption[] => rows.map(([id, name]) => ({ id, name }))
const DOC_TYPES = opts(['vay-von', 'Vay vốn ngân hàng chính sách xã hội'], ['nvqs', 'Tạm hoãn nghĩa vụ quân sự'], ['xe-buyt', 'Đi xe buýt'], ['bo-sung', 'Bổ sung hồ sơ'])
const START_FORM: Record<string, MockField[]> = {
  'xac-nhan-sinh-vien': [
    field('docType', 'Loại giấy', 'enum', { required: true, enumValues: DOC_TYPES }),
    field('title', 'Mục đích cụ thể', 'string', { required: true }),
    field('note', 'Ghi chú cho phòng CTSV'),
  ],
  'duyet-de-cuong': [
    field('maHocPhan', 'Mã học phần', 'string', { required: true }),
    field('namHoc', 'Năm học áp dụng', 'enum', { required: true, enumValues: opts(['2026-2027', '2026-2027'], ['2027-2028', '2027-2028']) }),
    field('soTinChi', 'Số tín chỉ', 'long', { required: true }),
    field('title', 'Tên đề cương', 'string', { required: true }),
    field('note', 'Ghi chú cho người duyệt'),
    field('attachment', 'Tệp đề cương (PDF)', 'string', { required: true }),
  ],
  'duyet-to-trinh': [
    field('title', 'Nội dung tờ trình', 'string', { required: true }),
    field('hangMuc', 'Hạng mục', 'enum', { required: true, enumValues: opts(['thiet-bi', 'Mua sắm thiết bị'], ['van-phong-pham', 'Văn phòng phẩm'], ['dich-vu', 'Thuê dịch vụ'], ['cong-tac-phi', 'Công tác phí']) }),
    field('soTien', 'Số tiền (đồng)', 'long', { required: true }),
    field('note', 'Thuyết minh'),
    field('attachment', 'Báo giá (nếu có)'),
  ],
  'de-nghi-khac': [
    field('title', 'Nội dung đề nghị', 'string', { required: true }),
    field('note', 'Ghi chú'),
  ],
}
// Each review step's form; every supplement step repeats its process's start form.
const reviewForm = (approve: string, more: string, exception = true): MockField[] => [
  field('decision', 'Quyết định', 'enum', { required: true, enumValues: opts(['duyet', approve], ['tu-choi', 'Từ chối'], ['bo-sung', more]) }),
  field('comment', 'Ý kiến'),
  ...(exception ? [field('exceptionNote', 'Lý do duyệt ngoại lệ')] : []),
]
const TASK_FORM: Record<string, MockField[]> = {
  ctsvReview: reviewForm('Duyệt', 'Yêu cầu bổ sung'),
  tbmReview: reviewForm('Duyệt', 'Yêu cầu bổ sung', false),
  pdtReview: reviewForm('Duyệt', 'Yêu cầu bổ sung'),
  tpReview: reviewForm('Duyệt', 'Yêu cầu bổ sung'),
  bgdReview: reviewForm('Duyệt', 'Yêu cầu bổ sung'),
  hcthReview: reviewForm('Duyệt', 'Yêu cầu bổ sung'),
}
// /api/tasks/:id form: Flowable's value when it has one, else the instance variable, else ''. A review step's writable
// fields start empty every round (the earlier question is lastComment); the supplement step keeps the earlier answers.
const filled = (form: MockField[], vars: Record<string, unknown> = {}, review = false) => form.map((p) => ({ ...p, value: (review && p.writable) || vars[p.id] == null ? '' : String(vars[p.id]) }))
// /api/tasks/:id details: server/workflow/forms.ts describe over the start form, so enum labels and vi-VN numbers as the BFF shows them.
export const details = (key: string, vars: Record<string, unknown>) => describe(START_FORM[key], Object.entries(vars).map(([name, value]) => ({ name, value })))
// Supplement changes are stored raw; /api/tasks/:id shows before/after with the same formatter as the details.
type MockChange = { id: string; name: string; before: string; after: string }
const shownChanges = (key: string, changes: MockChange[]): MockChange[] => changes.map((c) => {
  const p = START_FORM[key].find((x) => x.id === c.id)
  return p ? { ...c, before: shownValue(p, c.before) as string, after: shownValue(p, c.after) as string } : c
})

// description, department, starters, steps and document are what /api/processes derives from the BPMN (server/workflow/bpmn.ts,
// server/workflow/progress.ts planSteps from the start). The fourth process declares no department: it lands in the "Khác" group.
const planned = (...rows: [string, string, StepState, who?: string, when?: string][]) => rows.map(([id, name, state, who, when]) => ({ id, name, state, ...(id !== 'issue' && { ...(who && { who }), ...(when && { when }), review: true }) }))

export const processes = [
  { id: 'xac-nhan-sinh-vien:3:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', fields: START_FORM['xac-nhan-sinh-vien'],
  description: 'Sinh viên xin giấy xác nhận đang học để vay vốn, hoãn nghĩa vụ quân sự hoặc đi xe buýt. Hồ sơ được đối chiếu với dữ liệu Phòng Đào tạo và Phòng CTSV; giấy có mã QR để bên nhận kiểm tra.',
  department: 'Phòng Công tác sinh viên', starters: ['sinh-vien'],
  steps: planned(['ctsvReview', 'Phòng CTSV duyệt', 'next', 'Phòng Công tác sinh viên'], ['issue', 'Cấp giấy', 'next']), document: 'Giấy xác nhận sinh viên', congKhai: null },
  { id: 'duyet-de-cuong:1:2', key: 'duyet-de-cuong', name: 'Duyệt đề cương học phần', fields: START_FORM['duyet-de-cuong'],
  description: 'Giảng viên gửi đề cương học phần. Trưởng bộ môn phụ trách học phần duyệt chuyên môn, Phòng Đào tạo ban hành; phiếu ban hành có mã QR, đối chiếu được với tệp đề cương gốc.',
  department: 'Phòng Đào tạo', starters: ['giang-vien'],
  steps: planned(['tbmReview', 'Trưởng bộ môn duyệt', 'maybe'], ['pdtReview', 'Phòng Đào tạo duyệt', 'next', 'Phòng Đào tạo'], ['issue', 'Ban hành đề cương', 'next']),
  document: 'Phiếu ban hành đề cương học phần', congKhai: null },
  { id: 'duyet-to-trinh:1:3', key: 'duyet-to-trinh', name: 'Duyệt tờ trình', fields: START_FORM['duyet-to-trinh'],
  description: 'Nhân viên gửi tờ trình chi. Cấp duyệt được chọn theo số tiền và ngân sách còn lại của đơn vị; phiếu phê duyệt có mã QR.',
  department: 'Phòng Kế hoạch - Tài chính', starters: ['nhan-vien'],
  steps: planned(['tpReview', 'Trưởng phòng duyệt', 'maybe', 'Trưởng đơn vị của bạn'], ['bgdReview', 'Ban Giám đốc duyệt', 'maybe', 'Ban Giám đốc', 'khi vượt phần ngân sách còn lại của đơn vị hoặc vượt mức Trưởng phòng được duyệt'], ['issue', 'Cấp phiếu phê duyệt', 'next']),
  document: 'Phiếu phê duyệt', congKhai: null },
  { id: 'de-nghi-khac:1:4', key: 'de-nghi-khac', name: 'Đề nghị khác gửi Phòng Hành chính - Tổng hợp', fields: START_FORM['de-nghi-khac'],
  description: 'Đề nghị chung gửi Phòng Hành chính - Tổng hợp xem xét khi chưa có quy trình riêng; không cấp văn bản.',
  department: '', starters: ['sinh-vien', 'giang-vien', 'nhan-vien'],
  steps: planned(['hcthReview', 'Phòng Hành chính - Tổng hợp duyệt', 'next', 'Trưởng phòng Hành chính - Tổng hợp']), document: null, congKhai: null },
]
const NAME: Record<string, string> = Object.fromEntries(processes.map((p) => [p.key, p.name]))
// /api/processes for one mock user: the BFF lists only what server/requests/catalog.ts canStart allows over the starter groups.
export const startable = (who: string) => processes.filter((p) => canStart(p.starters.map((group) => ({ type: 'candidate', group })), USERS[who].realm_access.roles))

// A public service and its line (spec 2026-12-05 dich-vu-cong-khai). The mock shows them only when opened with ?dv=cho
// or ?dv=goi, so every other screen and its pictures stay as they were. Typed with the BFF's own shapes: the type check
// is the parity of these answers.
export const DICH_VU_MA = 'ho-tich'
export const dichVuRow = { id: 'ho-tich:1:9', key: 'ho-tich', name: 'Hộ tịch', fields: [] as (typeof processes)[number]['fields'],
  description: 'Đăng ký khai sinh, kết hôn, khai tử. Người dân lấy số thứ tự rồi chờ gọi tại quầy.', department: 'Bộ phận một cửa', starters: [] as string[],
  steps: planned(['quay1', 'Tiếp nhận tại quầy', 'next']), document: null, congKhai: DICH_VU_MA }
export const dichVuChiTiet = (): DichVuChiTiet => ({ ma: DICH_VU_MA, ten: 'Hộ tịch', moCua: true, gioMo: '07:30', gioDong: '17:00', conTuXa: 88,
  truong: [
    { id: 'cccd', ten: 'Số căn cước công dân', kieu: 'string', batBuoc: true, goiY: '12 số trên thẻ căn cước', caNhan: { kind: 'cccd', chars: 'digits', min: 12, max: 12 } },
    { id: 'hoTen', ten: 'Họ và tên', kieu: 'string', batBuoc: true, goiY: 'Viết như trên thẻ căn cước', caNhan: {} },
    { id: 'viec', ten: 'Việc cần làm', kieu: 'enum', batBuoc: true, giaTri: [{ id: 'khai-sinh', ten: 'Đăng ký khai sinh' }, { id: 'ket-hon', ten: 'Đăng ký kết hôn' }, { id: 'khai-tu', ten: 'Đăng ký khai tử' }] },
  ],
  tu: { phieu: 'số thứ tự', quay: 'quầy', nguoiGui: 'người dân' } })
const phut = (n: number): string => new Date(Date.now() - n * 60e3).toISOString()
const HANG = [['A-014', 21], ['A-015', 12], ['A-016', 8], ['A-017', 3]] as const
const DANG_GOI: DangGoi = { taskId: 't-goi', so: 'A-014', tieuDe: 'A-014', buoc: 'Tiếp nhận tại quầy', quay: 'Quầy 3', goiLuc: '2026-11-05T02:41:00.000Z', goiLai: 0, uuTien: false, coPhieu: true, doiChieu: null, chuyenToi: ['tp-hcth'] }
// canh: null (the user has no line), 'cho' (nobody called) or 'goi' (a number at the counter, with what the mock changed on it).
// xong: how many numbers left this counter already.
export function hangCho(canh: string | null, doi: Partial<DangGoi> = {}, xong = 0): HangCho {
  if (canh === null) return { nhom: [], dangGoi: null, cho: [] }
  const [dau, ...sau] = HANG.slice(xong), goi = canh === 'goi' && dau
  const cho = (goi ? sau : HANG.slice(xong)).map(([so, truoc]) => ({ so, tieuDe: so, uuTien: so === 'A-015', taoLuc: phut(truoc) }))
  return { nhom: [{ ma: 'ctsv', cho: cho.length, uuTien: cho.filter((c) => c.uuTien).length }], cho,
    dangGoi: goi ? { ...DANG_GOI, taskId: 't-goi' + (xong || ''), so: goi[0], tieuDe: goi[0], uuTien: goi[0] === 'A-015', goiLuc: phut(1), ...doi } : null }
}
// GET /api/tasks/t-goi as the counter reads it: what was submitted (masked) and the one field this step fills in.
export const viecGoi = (id = 't-goi') => ({ id, details: [{ id: 'hoTen', name: 'Họ và tên', value: 'N. V. An' }, { id: 'viec', name: 'Việc cần làm', value: 'Đăng ký khai sinh' }],
  form: [{ id: 'ketQua', name: 'Kết quả tiếp nhận', type: 'string', writable: true, required: true }] })
export const phieuMoi = (): PhieuMoi => ({ so: 'A-018', uuTien: false })

const LONG = 'Xin giấy xác nhận đang học để bổ sung hồ sơ vay vốn tại Ngân hàng Chính sách xã hội chi nhánh huyện Củ Chi, hạn nộp hồ sơ là thứ Sáu tuần này nên em rất mong được Phòng Công tác sinh viên xem xét sớm giúp em'
const ago = (h: number): string => new Date(Date.now() - h * 3600e3).toISOString()
const ISSUED_DOC = '00000000-0000-4000-8000-000000000000'
const verdicts = ['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung']

// /api/requests rows. guidance comes from server/requests/assistance.ts requestGuidance, given what the BFF gives it: the history
// (endTime, endActivityId), the variables and the open task. pi-13 was just sent: an automated step runs, no task is open.
const SUPPLEMENT_XN = 'Bổ sung thông tin'
type MockRevision = { at: string; actor: string; question: string; comment: string; changes: MockChange[] }
const revision = (h: number, question: string, changes: MockChange[], actor = USERS.sv.preferred_username): MockRevision => ({ at: ago(h), actor, question, comment: question, changes })
// Two of the student's papers did not stay as they were issued: one was revoked, one was issued again.
const PAPER_NEWS: Record<string, NonNullable<PaperNews>> = {
  'pi-7': { revoked: true, at: ago(6), reason: 'Thông tin trên văn bản sai: Sai lớp của sinh viên.' },
  'pi-9': { revoked: false, at: ago(5), reason: 'Cấp nhầm: Ghi nhầm mục đích.' },
}
type MockRequestSeed = {
  title: string; status: string; done: boolean; created_at?: string; taskId?: string; comment?: string;
  revisions?: MockRevision[]; aiVerdict?: string; aiReview?: string; task?: { name: string; assignee: string | null } | null;
  end?: string; documentId?: string;
}
// The open step waits since the case was sent or came back; the server reads the createTime of the task.
const waitingSince = (at: string | null) => ({ waitingSince: at, overdue: at !== null && Date.now() - Date.parse(at) >= 72 * 3600e3 })
export function requests() {
  const sv = USERS.sv.preferred_username
  const open = (name: string, assignee: string | null = null) => ({ name, assignee })
  const rows: MockRequestSeed[] = [
    { title: LONG, status: 'Phòng CTSV duyệt', done: false, created_at: ago(50), revisions: [revision(30, 'Bạn đính kèm bảng điểm học kỳ gần nhất.', [{ id: 'note', name: 'Ghi chú cho phòng CTSV', before: '', after: 'Đã đính kèm bảng điểm học kỳ 1' }])], aiVerdict: 'hop-le', aiReview: 'Đủ điều kiện theo quy tắc của quy trình.', task: open('Phòng CTSV duyệt') },
    { title: 'Giấy xác nhận để hoãn nghĩa vụ quân sự', status: SUPPLEMENT_XN, done: false, taskId: 'task-supp', comment: 'Bạn ghi rõ phường cư trú hiện tại.', aiVerdict: 'can-luu-y', aiReview: 'Cần lưu ý: xin gửi giấy cho người nhận ngoài trường.', task: open(SUPPLEMENT_XN, sv) },
    { title: 'Giấy xác nhận đi xe buýt', status: 'Đã duyệt', done: true, comment: 'Hướng dẫn nhận giấy: https://ctsv.truongmau.example.vn/huongdan/nhangiayxacnhansinhvientructuyenkhongcandentruong?ma=2280600001', aiVerdict: 'hop-le', end: 'end-approved', documentId: ISSUED_DOC },
    { title: 'Giấy xác nhận vay vốn học kỳ 1', status: 'Từ chối', done: true, aiVerdict: 'khong-du-dieu-kien', aiReview: 'Không đủ điều kiện: đã dùng hết hạn mức giấy vay vốn trong học kỳ.', comment: 'Đã cấp 1 giấy trong học kỳ này.', end: 'end-rejected' },
    { title: 'Đề nghị xét trợ cấp khó khăn đột xuất học kỳ 1', status: 'Phòng Hành chính - Tổng hợp duyệt', done: false, task: open('Phòng Hành chính - Tổng hợp duyệt') },
  ]
  for (let i = 0; i < 7; i++) {
    const approved = i % 2 === 1
    rows.push({ title: `Giấy xác nhận sinh viên số ${i + 1}`, status: approved ? 'Đã duyệt' : 'Từ chối', done: true, aiVerdict: verdicts[i % 4], end: approved ? 'end-approved' : 'end-rejected', documentId: approved ? ISSUED_DOC : undefined })
  }
  rows.push({ title: 'Giấy xác nhận vay vốn học kỳ 2', status: 'Hồ sơ đang được xử lý', done: false, created_at: ago(0.05), task: null })
  // The api.requests row (id, owner, process_instance_id, process_key, title, created_at), then what the route adds.
  // comment is an instance variable: absent, not null, while unset.
  // The AI label is the reviewers': /api/requests never sends it to the requester.
  return rows.map(({ task = null, end, documentId, aiVerdict, aiReview, ...r }, i) => ({
    id: i + 1, owner: sv, process_instance_id: `pi-${i + 1}`, process_key: i === 4 ? 'de-nghi-khac' : 'xac-nhan-sinh-vien', created_at: ago(i * 20 + 2),
    process: i === 4 ? NAME['de-nghi-khac'] : NAME['xac-nhan-sinh-vien'], amount: null as number | null, taskId: null as string | null, ...waitingSince(task && (r.revisions?.at(-1)?.at ?? r.created_at ?? ago(i * 20 + 2))), escalation: null as string | null, revisions: [] as MockRevision[], running: !r.done && !task, ...r, ...(PAPER_NEWS[`pi-${i + 1}`]?.revoked && { status: 'Đã thu hồi' }),
    guidance: requestGuidance(r.done ? { endTime: ago(1), endActivityId: end } : {}, { initiator: sv, documentId }, task, undefined, { paper: PAPER_NEWS[`pi-${i + 1}`], holder: task && !task.assignee ? { name: i === 4 ? 'Trưởng phòng Hành chính - Tổng hợp' : 'Phòng CTSV' } : null }),
  }))
}

// /api/requests/:pid/timeline of the student's requests. steps are what server/workflow/progress.ts planSteps gives for each
// state (the supplement step is the current step while the student holds it), progress is progressOf(steps) and the
// events are the milestones the BFF lists, oldest first.
const STEP = {
  ctsvReview: 'Phòng CTSV duyệt', supplement: 'Bổ sung thông tin', issueXn: 'Cấp giấy',
  hcthReview: 'Phòng Hành chính - Tổng hợp duyệt', tpReview: 'Trưởng phòng duyệt', bgdReview: 'Ban Giám đốc duyệt', issueTt: 'Cấp phiếu phê duyệt',
}
const CTSV = { by: 'canbo.ctsv', byName: USERS.ctsv.name }

// server/workflow/progress.ts progressOf, with the one part of the flow graph it reads: which ids are the requester's
// supplement step and the issuing step.
const GRAPH = { nodes: new Map<string, { supplement?: boolean; issue?: boolean }>([['supplement', { supplement: true }], ['issue', { issue: true }]]) }
const progressOf = (steps: PlannedStep[]) => progressOfSteps(steps, GRAPH as unknown as FlowGraph)

// pi-1 waits at CTSV after one supplement round, pi-2 is back with the student, pi-3 was issued, pi-4 rejected,
// pi-5 is a student request at Phòng Hành chính - Tổng hợp with an optional Ban Giám đốc step. pi-6… ended like pi-3 or pi-4.
// pi-13 was just sent and an automated step (lookup, rule, AI screening) runs: no step is current yet.
type MockTrailStep = { id: string; name: string; state: StepState; by: string; byName: string; at: string; decision: string; comment: string }
type MockPlan = { trail: MockTrailStep[]; ahead?: [string, string, StepState][]; ended?: string; approved?: boolean; after?: { id: string; name: string; state: StepState }[] }
function plan(r: ReturnType<typeof requests>[number], i: number): MockPlan {
  const ask = (h: number, comment: string): MockTrailStep => ({ id: 'ctsvReview', name: STEP.ctsvReview, state: 'done', ...CTSV, at: ago(h), decision: 'bo-sung', comment })
  const decide = (h: number, decision: string, comment = ''): MockTrailStep => ({ id: 'ctsvReview', name: STEP.ctsvReview, state: 'done', ...CTSV, at: ago(h), decision, comment })
  const issued: { id: string; name: string; state: StepState } = { id: 'issue', name: STEP.issueXn, state: 'done' }
  if (i === 0) return { trail: [ask(40, 'Bạn đính kèm bảng điểm học kỳ gần nhất.')], ahead: [['ctsvReview', STEP.ctsvReview, 'current'], ['issue', STEP.issueXn, 'next']] }
  if (i === 1) return { trail: [ask(10, r.comment!)], ahead: [['supplement', STEP.supplement, 'current'], ['ctsvReview', STEP.ctsvReview, 'next'], ['issue', STEP.issueXn, 'next']] }
  if (i === 4) return { trail: [], ahead: [['hcthReview', STEP.hcthReview, 'current'], ['bgdReview', STEP.bgdReview, 'maybe'], ['issue', STEP.issueTt, 'next']] }
  if (!r.done) return { trail: [], ahead: [['ctsvReview', STEP.ctsvReview, 'next'], ['issue', STEP.issueXn, 'next']] }
  const hours = Date.now() - Date.parse(r.created_at)
  const at = hours / 3600e3 - 4
  const approved = r.status === 'Đã duyệt' || r.status === 'Đã thu hồi'
  return { trail: [decide(at, approved ? 'duyet' : 'tu-choi', r.comment ?? '')], ended: ago(at - 0.1), approved, after: approved ? [issued] : [] }
}

// The BFF's refusals of a timeline: an id Flowable does not know (404), a request someone else sent (403).
export const NO_REQUEST = 'Không tìm thấy hồ sơ'
export const NOT_OWNER = 'Bạn không có quyền xem hồ sơ này'

// /api/requests/:pid/timeline graph: server/workflow/progress.ts requesterGraph of a one-reviewer process.
const node = (id: string, kind: string, name: string, flags: Record<string, unknown> = {}) => ({ id, kind, name, review: false, supplement: false, issue: false, ...flags })
export const TRACK_GRAPHS: Record<string, { start: string; nodes: ReturnType<typeof node>[]; edges: { from: string; to: string; label?: string }[] }> = {
  'xac-nhan-sinh-vien': {
    start: 'start',
    nodes: [node('start', 'startEvent', ''), node('ctsvReview', 'userTask', STEP.ctsvReview, { review: true }), node('supplement', 'userTask', STEP.supplement, { supplement: true }),
      node('issue', 'serviceTask', STEP.issueXn, { issue: true }), node('end-approved', 'endEvent', 'Đã cấp văn bản'), node('end-rejected', 'endEvent', 'Từ chối')],
    edges: [['start', 'ctsvReview'], ['ctsvReview', 'issue', 'Duyệt'], ['ctsvReview', 'end-rejected', 'Từ chối'], ['ctsvReview', 'supplement', 'Bổ sung'], ['supplement', 'ctsvReview'],
      ['issue', 'end-approved', 'Đã cấp'], ['issue', 'ctsvReview', 'Cấp lỗi']].map(([from, to, label]) => ({ from, to, ...(label && { label }) })),
  },
  'duyet-to-trinh': {
    start: 'start',
    nodes: [node('start', 'startEvent', ''), node('tpReview', 'userTask', STEP.tpReview, { review: true }), node('bgdReview', 'userTask', STEP.bgdReview, { review: true }),
      node('supplement', 'userTask', 'Bổ sung tờ trình', { supplement: true }), node('issue', 'serviceTask', STEP.issueTt, { issue: true }),
      node('end-approved', 'endEvent', 'Đã cấp văn bản'), node('end-rejected', 'endEvent', 'Từ chối')],
    edges: [['start', 'tpReview', 'Có'], ['start', 'bgdReview', 'Không'], ['tpReview', 'bgdReview', 'Duyệt'], ['tpReview', 'issue', 'Duyệt'], ['tpReview', 'end-rejected', 'Từ chối'],
      ['tpReview', 'supplement', 'Bổ sung'], ['bgdReview', 'issue', 'Duyệt'], ['bgdReview', 'end-rejected', 'Từ chối'], ['bgdReview', 'supplement', 'Bổ sung'], ['supplement', 'tpReview', 'Có'],
      ['supplement', 'bgdReview', 'Không'], ['issue', 'end-approved', 'Đã cấp'], ['issue', 'bgdReview', 'Cấp lỗi']].map(([from, to, label]) => ({ from, to, ...(label && { label }) })),
  },
}

// The sender's answer among the steps, as the server puts it there.
export const answerAt = ({ at }: { at: string }): PlannedStep => ({ id: 'supplement', name: STEP.supplement, state: 'done', supplement: true, at, byName: 'Bạn' })

export const resendOf = (key: string, values: Record<string, string>) => ({ definition: processes.find((x) => x.key === key)!.id, fields: START_FORM[key].map(({ id, name, type }) => ({ id, name, type: type! })), values, again: [] as string[] })

export function timeline(pid: string) {
  const all = requests()
  const i = all.findIndex((r) => r.process_instance_id === pid)
  if (i < 0) return null
  const r = all[i]
  const p = plan(r, i)
  const steps: PlannedStep[] = [...p.trail, ...(p.after ?? []), ...(p.ahead ?? []).map(([id, name, state]) => { const who = processes.find((x) => x.key === r.process_key)?.steps.find((x) => x.id === id && 'who' in x) as { who?: string } | undefined; return { id, name, state, ...(who?.who && { who: who.who }) } })].map((s) => ({ ...s, ...GRAPH.nodes.get(s.id) }))
  const documentId = p.approved ? ISSUED_DOC : null, news = PAPER_NEWS[pid]
  const events = [
    { at: r.created_at, text: 'Gửi đề nghị' },
    ...r.revisions.map((rev) => ({ at: rev.at, text: 'Bổ sung hồ sơ' })),
    ...p.trail.map((t) => ({ at: t.at, text: trailLine({ ...t, step: t.name }) })),
    ...(documentId ? [{ at: p.ended!, text: 'Đã cấp văn bản' }] : []),
    ...(news ? [{ at: new Date(Date.parse(news.at) - (news.revoked ? 0 : 3600e3)).toISOString(), text: `Đã thu hồi văn bản: ${news.reason.replace(': ', '. ')}` }] : []),
    ...(news && !news.revoked ? [{ at: news.at, text: 'Đã cấp lại văn bản: Ghi đúng mục đích · Sửa: Mục đích cụ thể' }] : []),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  // Spec 3: each decision of the trail was sealed a few seconds after it.
  const seals = p.trail.map((s, k) => ({ seq: 100 + i * 10 + k, at: new Date(Date.parse(s.at) + 3000).toISOString(), decision: s.decision, ok: true }))
  const form = START_FORM[r.process_key]
  const vars: Record<string, string> = { title: r.title, note: 'Em cần nộp trước ngày 30/12.', ...(form.some((f) => f.id === 'docType') && { docType: DOC_TYPES[i % DOC_TYPES.length].id }) }
  const sent = details(r.process_key, vars)
  const again = r.done && (!p.approved || news?.revoked)
  return {
    processInstanceId: pid, process: r.process, processKey: r.process_key, title: r.title, status: r.status, done: r.done, running: r.running, taskId: r.taskId ?? null,
    documentId, paper: news ? { revoked: news.revoked, note: paperNote(news, {}) } : null, steps: withAnswers(steps, r.revisions.map(answerAt)), progress: progressOf(steps), events, seals,
    waitingSince: r.waitingSince, overdue: r.overdue,
    sent, guidance: r.guidance, resend: again ? resendOf(r.process_key, vars) : null, passedOver: null, canWithdraw: !r.done && !p.trail.length, asksMore: steps.some((s) => s.state === 'current' && !s.supplement),
  }
}

// Open work per mock user. ctsv (and admin, who also holds ctsv) review Giấy xác nhận; tp gets tờ trình through the dynamic group
// tp-hcth, and the đề nghị khác of every unit through its fixed group tp-hcth (so tp's inbox holds two processes); qtdt is the Phòng Đào tạo step of đề cương; lead is the Ban Giám đốc step of tờ trình. A student only gets the
// supplement step of their own request. As in /api/tasks, initiator is the username; PEOPLE holds the full names the
// department records (the linked data) know them by.
const TASK_AGES = [1, 6, 11, 20, 30, 80, 100]
const CTSV_QUEUE = ['Nguyễn Văn An', 'Phạm Thu Hà', 'Đỗ Quang Huy', 'Võ Thị Lan', 'Bùi Minh Khoa', 'Hồ Ngọc Mai', 'Đặng Tuấn']
const PEOPLE: Record<string, string> = {
  [USERS.sv.preferred_username]: USERS.sv.name,
  ...Object.fromEntries(CTSV_QUEUE.map((person, i) => [`22806000${10 + i}`, person])),
  'nv.hcth': 'Đỗ Minh Hải', 'nv.qtvt': 'Vũ Thu Trang', 'gv.an': 'Nguyễn Văn An', 'gv.binh': 'Lê Thị Bình',
}
export type MockTask = {
  reminder: Reminder | null
  processDefinitionId: string; mode: 'staff' | 'review' | 'supplement'
  id: string; name: string; taskDefinitionKey: string; createTime: string;
  escalation: string | null; ownRequest: boolean; impactLevel: ImpactLevel | null; impactFailed: boolean; review: boolean;
  ruleWhy: string | null; question: string | null; impactWhy: string | null; initiatorName: string | null; amount: number | null; overdue: boolean
  title: string; initiator: string; aiVerdict: string; aiBy?: 'ai' | 'luat'; processKey: string; process: string;
}
const reviewTask = (id: string, name: string, key: string, hoursAgo: number, rest: Pick<MockTask, 'title' | 'initiator' | 'aiVerdict' | 'processKey' | 'process'> & Partial<MockTask>): MockTask =>
  ({ id, name, mode: 'review', processDefinitionId: `${rest.processKey}:1:mock`, taskDefinitionKey: key, createTime: ago(hoursAgo), escalation: null, ownRequest: false, impactLevel: null, impactWhy: null, impactFailed: false, review: true,
    initiatorName: PEOPLE[rest.initiator] ?? null, amount: null, overdue: hoursAgo >= 72, reminder: null, ruleWhy: null, question: null, ...rest })

// GET /api/tasks/:id/impact for the tờ trình tasks, computed by the server's own impactOf over a small graph of Phòng Hành
// chính - Tổng hợp: a budget of 50.000.000 đ with 18.500.000 đ approved this year, and one supplier that two departments
// know, whose phone number is also a staff member's. task-tp1 is the parity test's t6: the same request over the same slice.
const IMPACT_REQUESTS: Record<string, { title: string; submitter: string; amount: number; vendor: string | null }> = {
  'task-tp1': { title: 'Tờ trình mua máy chiếu phòng B2.04', submitter: 'nv.hcth', amount: 12_500_000, vendor: null },
  'task-tp2': { title: 'Tờ trình sửa điều hòa phòng họp tầng 3', submitter: 'nv.hcth', amount: 36_000_000, vendor: '0109876543' },
  'task-tp3': { title: 'Tờ trình mua văn phòng phẩm quý 4', submitter: 'nv.hcth', amount: 12_500_000, vendor: null },
  'task-bgd1': { title: 'Tờ trình xây dựng phòng thực hành mạng', submitter: 'nv.hcth', amount: 84_000_000, vendor: '0101234567' },
  'task-bgd2': { title: 'Tờ trình thuê đơn vị bảo trì thang máy', submitter: 'nv.qtvt', amount: 84_000_000, vendor: '0109876543' },
}
const SUPPLIER = { key: 'Vendor:mst:0109876543', label: 'Công ty Điện lạnh Mẫu', props: { taxCodes: ['0109876543'], bankAccounts: [] as string[] } }

// A larger request on the same budget, handed past the head of the unit.
const WAITING_BESIDE = (year: number) => ({ key: 'Request:pi:hd-cho', label: 'Mua 6 máy tính xách tay cho phòng', props: { unit: 'hcth', year, process: 'mua-may', category: null, vendor: null, vendorName: null, submitter: 'nv.hcth', status: 'pending' as const, sentBack: false,
  reasons: [] as string[], amount: 45_000_000, submittedAt: vnToday(), decidedAt: null, title: '' } })
export function impactSlice(id: string) {
  const known = IMPACT_REQUESTS[id]?.vendor === SUPPLIER.props.taxCodes[0]
  const year = Number(vnToday().slice(0, 4))
  const peer = (n: number, amount: number, monthDay: string, vendor: string | null = null) => ({ key: `Request:import:HC-${n}`, label: `Khoản chi HC-${n}`, props: {
    unit: 'hcth', year, process: 'duyet-to-trinh', category: null, vendor, vendorName: null, submitter: 'nv.hcth', status: 'approved' as const, sentBack: false,
    reasons: [] as string[], amount, submittedAt: `${year}-${monthDay}`, decidedAt: `${year}-${monthDay}`, title: '' } })
  const record = (view: string, id: string, label: string, department: string) => ({ key: `Record:${view}:${id}`, label: `${label}: ${id}`, props: { view, id }, source: { view, label, department } })
  return {
    budget: { key: `Budget:hcth:${year}`, label: `Ngân sách Phòng Hành chính - Tổng hợp ${year}`, props: { unit: 'hcth', year, limit: 50_000_000, headThreshold: 20_000_000 } },
    nextBudget: null,
    unit: { key: 'Unit:hcth', label: 'Phòng Hành chính - Tổng hợp', props: { code: 'hcth', head: 'tp-hcth' } },
    submitter: null,
    vendor: known ? SUPPLIER : null,
    category: null,
    peers: [...(id === 'task-tp3' ? [WAITING_BESIDE(year)] : []), peer(1, 8_000_000, '01-15', known ? SUPPLIER.key : null), peer(2, 6_000_000, '03-10'), peer(3, 4_500_000, '04-02')],
    vendorRecords: known ? [record('mh_ncc', '0109876543', 'Nhà cung cấp', 'Phòng Quản trị - Vật tư'), record('kt_doi_tuong', 'DT-0042', 'Đối tượng thanh toán', 'Phòng Kế hoạch - Tài chính')] : [],
    contacts: known ? [{ via: 'phone' as const, tail: '217', record: { key: 'Record:ns_lien_he:NV-QT-07', label: 'Liên hệ cá nhân: NV-QT-07' },
      person: { key: 'Person:cb:NV-QT-07', label: 'Vũ Thu Trang', props: { id: 'NV-QT-07', username: 'nv.qtvt', unit: 'qtvt', position: 'Chuyên viên' }, unitLabel: 'Phòng Quản trị - Vật tư' } }] : [],
    state: { version: 1, syncedAt: new Date(Date.now() - 4 * 60_000).toISOString(), error: null, errorAt: null },
  }
}

// Spec 9 (Hỏi đáp), in the shapes of the BFF: GET /api/hoi-dap/quyen, POST /api/tro-ly, GET /api/hoi-dap/nut/:key and
// GET /api/tasks/:id/tuong-tu.
export const hoiDapQuyen = (who = 'tp') => ({ xem: true, nganSach: readsBudget(USERS[who]!.realm_access.roles, BULLETIN_UNITS.map((u) => u.nhom_truong)) })
// api.ekg_hoi_ngan_sach for this account: the budgets of the units they head, all of them for the directors.
export const hoiNganSach = (who: string, p: { unit?: string; year?: number } = {}) => bulletinRead().budgets
  .filter((b) => (!p.unit || p.unit === b.unit) && readsBudget(USERS[who]!.realm_access.roles, [BULLETIN_UNITS.find((u) => u.ma_dv === b.unit)?.nhom_truong]))
  .map((b) => ({ key: `Budget:${b.unit}:${p.year}`, label: `Ngân sách ${b.unitLabel} ${p.year}`, unit: b.unit, year: p.year, limit: b.limit, headThreshold: 10_000_000, approved: b.approved, pending: b.unit === 'hcth' ? 18_500_000 : 0 }))

export const hoiDapAnswer = () => ({
  answer: { text: 'Năm nay Phòng Hành chính đã chi 38.500.000 đ cho 6 đề nghị đã duyệt; nhà cung cấp nhận nhiều nhất là Công ty In Mẫu (21.000.000 đ). Ngân sách văn phòng phẩm còn 11.500.000 đ trên hạn mức 50.000.000 đ.', by: 'ai' },
  citations: [
    { key: 'Request:pi:hd-001', kind: 'Request', kindLabel: 'Đề nghị', label: 'In ấn tài liệu sự kiện cuối năm', line: 'Đã duyệt, 21.000.000 đ', open: true },
    { key: 'Budget:hcth:2026', kind: 'Budget', kindLabel: 'Ngân sách', label: 'Ngân sách Phòng Hành chính 2026', line: 'Hạn mức 50.000.000 đ', open: true },
    { key: 'tong-hop:tong_hop:vendor', kind: 'TongHop', kindLabel: 'Tổng hợp', label: 'Chi theo nhà cung cấp, năm nay', line: '6 đề nghị, 38.500.000 đ', open: false },
  ],
  steps: [
    { tool: 'tong_hop', label: 'Tổng hợp chi theo nhà cung cấp', count: 4 },
    { tool: 'ngan_sach', label: 'Xem ngân sách năm nay', count: 1 },
  ],
  search: 'semantic',
  chi: null,
  cach: 'ai',
  rieng: true,
})

export const hoiDapNode = (key: string) => ({
  key, kind: 'Request', kindLabel: 'Đề nghị', label: 'In ấn tài liệu sự kiện cuối năm',
  facts: [
    { name: 'Số tiền', value: '21.000.000 đ' },
    { name: 'Trạng thái', value: 'Đã duyệt' },
    { name: 'Đơn vị', value: 'Phòng Hành chính' },
    { name: 'Năm', value: '2026' },
    { name: 'Ngày gửi', value: '12/10/2026' },
  ],
  links: [
    { edge: 'SUBMITTED_BY', edgeLabel: 'Người gửi', key: 'Person:cb:NV-001', kind: 'Person', kindLabel: 'Nhân sự', label: 'Vũ Thu Trang' },
    { edge: 'FOR_VENDOR', edgeLabel: 'Nhà cung cấp', key: 'Vendor:in-mau', kind: 'Vendor', kindLabel: 'Nhà cung cấp', label: 'Công ty In Mẫu' },
    { edge: 'CHARGED_TO', edgeLabel: 'Tính vào', key: 'Budget:hcth:2026', kind: 'Budget', kindLabel: 'Ngân sách', label: 'Ngân sách Phòng Hành chính 2026' },
  ],
})

// The suppliers the assistant knows, and what the departments' data say about the first one (server/ekg/hoi-dap.ts kiemTraNcc).
export const SUPPLIERS = [{ key: 'Vendor:mst:1', label: 'Công ty Giấy An Phát', count: 5, amount: 96_500_000 },
  { key: 'Vendor:mst:2', label: 'Công ty TNHH Thiết bị và Giải pháp Văn phòng Toàn cầu Miền Trung', count: 1, amount: 82_000_000 }, { key: 'Vendor:mst:3', label: 'Công ty In Mẫu', count: 3, amount: 33_500_000 }]
export const LECH = {
  conflicts: [{ id: 1, vendor: SUPPLIERS[0]!, concept: 'bankAccount' as const, master: 'Phòng Quản trị vật tư', deviating: 'Phòng Hành chính - Tổng hợp', unit: 'hcth', openedAt: '2026-12-01T02:00:00Z', state: 'mo' as const },
    { id: 2, vendor: SUPPLIERS[2]!, concept: 'bankAccount' as const, master: 'Phòng Quản trị vật tư', deviating: 'Phòng Hành chính - Tổng hợp', unit: 'hcth', openedAt: '2026-12-01T02:00:00Z', state: 'mo' as const }],
  contacts: [{ vendor: SUPPLIERS[0]!, via: 'phone' as const, tail: '217', record: 'Record:ns_lien_he:NV-QT-07', person: { key: 'Person:cb:NV-QT-07', label: 'Vũ Thu Trang' } }],
}
// api.ekg_hoi_nut: a supplier with its requests, and a budget.
export const hoiNut = (key: string) => {
  const s = SUPPLIERS.find((x) => x.key === key)
  if (s) return { key, kind: 'Vendor', label: s.label, props: {}, links: ['In ấn tài liệu sự kiện cuối năm', 'Giấy A4 quý 4'].map((label, i) => ({ edge: 'pays', dir: 'in', key: `Request:pi:hd-00${i + 1}`, kind: 'Request', label })) }
  return key.startsWith('Budget:') ? { key, kind: 'Budget', label: 'Ngân sách Phòng Hành chính 2026', props: { unit: 'hcth', year: 2026, limit: 50_000_000, approved: 38_500_000, pending: 0 }, links: [{ edge: 'ofUnit', dir: 'out', key: 'Unit:hcth', kind: 'Unit', label: 'Phòng Hành chính - Tổng hợp' }] } : null
}

export const similarRequests = () => ({
  items: [
    { key: 'Request:pi:hd-001', label: 'In ấn tài liệu sự kiện cuối năm', amount: 21000000, status: 'approved', statusLabel: 'Đã duyệt', submittedAt: '2026-10-12T02:00:00.000Z', similarity: 0.87 },
    { key: 'Request:pi:hd-002', label: 'In băng rôn cho hội nghị khách hàng', amount: 8500000, status: 'approved', statusLabel: 'Đã duyệt', submittedAt: '2026-08-03T02:00:00.000Z', similarity: 0.74 },
    { key: 'Request:pi:hd-003', label: 'Đặt in sổ tay giới thiệu công ty', amount: 15200000, status: 'pending', statusLabel: 'Đang chờ', submittedAt: '2026-11-01T02:00:00.000Z', similarity: 0.61 },
  ],
  search: 'semantic',
})

const IMPACT_DAU = '0123456789abcdef'
export function impact(id: string, viewer = 'tp.hcth') {
  const r = IMPACT_REQUESTS[id]
  if (!r) throw apiError(404, { message: 'Quy trình này không có số tiền và đơn vị chịu chi' })
  const today = vnToday()
  const request = { key: `Request:pi:${id}`, label: r.title, amount: r.amount, unit: 'hcth', year: Number(today.slice(0, 4)), submitter: r.submitter,
    process: 'duyet-to-trinh', category: null, vendorTaxCode: r.vendor, submittedAt: today }
  const slice = impactSlice(id)
  const i = impactOf({ request, slice, viewer: { username: viewer }, today, held: new Map([['Request:pi:hd-cho', { who: 'Ban Giám đốc đang xem', opens: false }]]) })
  const top = i.factors.find((f) => f.level === i.level)
  const rest = i.factors.filter((f) => f.level && f !== top).length
  // The BFF's fixed sentence (server/ekg/narrate.ts templateSummary, which the parity test holds this to); importing
  // narrate.ts here would pull the Anthropic SDK into the browser bundle.
  const text = top ? `Mức ${LEVEL_LABEL[i.level!]}: ${top.text}${rest ? ` Còn ${rest} yếu tố khác.` : ''}` : 'Chưa đủ dữ liệu để đánh giá mức tác động.'
  // dau names the figures; any 16 hex digits do, no server checks them here.
  return { dau: IMPACT_DAU, level: i.level, summary: { text, by: 'template' }, budget: i.budget, factors: i.factors, graph: i.graph, goiY: goiYOf(i), syncedAt: slice.state!.syncedAt, syncError: false }
}
// GET /api/ban-tin: the risk bulletin, worked out by the BFF's own rules (server/ekg/ban-tin.ts) over a fixed read of the
// graph and two waiting reviews, so the mock cannot drift from them. Dates follow today. The leader sees every item, the
// head of HCTH the items of HCTH and the reviews of their group, anyone else nothing.
export const BULLETIN_UNITS = [{ ma_dv: 'hcth', ten: 'Phòng Hành chính - Tổng hợp', nhom_truong: 'tp-hcth' },
  { ma_dv: 'qtvt', ten: 'Phòng Quản trị vật tư', nhom_truong: 'tp-qtvt' }]
const PRINTER = { key: 'Vendor:mst:0312000777', label: 'Công ty In Mẫu' }
export function bulletinRead(today = vnToday()) {
  return {
    contacts: [{ vendor: PRINTER, via: 'phone' as const, tail: '777', record: 'Record:ns_lien_he:nv.023',
      person: { key: 'Person:cb:nv.023', label: 'Nguyễn Thị Phương Thảo', unit: 'qtvt', unitLabel: 'Phòng Quản trị vật tư' } }],
    conflicts: [{ id: 1, vendor: PRINTER, concept: 'bankAccount' as const, master: 'Phòng Quản trị vật tư', deviating: 'Phòng Hành chính - Tổng hợp',
      unit: 'hcth', openedAt: `${addDays(today, -9)}T02:00:00Z`, state: 'mo' as const }],
    // 11 500 000 đ left at 34 500 000 đ a month: 10 days.
    budgets: [{ unit: 'hcth', unitLabel: 'Phòng Hành chính - Tổng hợp', limit: 50_000_000, approved: 38_500_000, burnPerMonth: 34_500_000, daysLeft: 10 },
      { unit: 'qtvt', unitLabel: 'Phòng Quản trị vật tư', limit: 80_000_000, approved: 0, burnPerMonth: 0, daysLeft: -1 }],
    assets: [{ key: 'Record:qtvt_tai_san:TS-014', label: 'Tài sản: TS-014', name: 'Máy photocopy tầng 2', expiresAt: addDays(today, 12),
      unit: 'hcth', unitLabel: 'Phòng Hành chính - Tổng hợp', department: 'Phòng Quản trị vật tư' }],
    state: { version: 7, syncedAt: ago(0.05), error: null },
  }
}
// Open review tasks as Flowable's task query returns them, with the candidate groups the query filters on.
// One hour past the whole day, so a route that reads its clock before the fake gateway answers still counts the same days.
export const bulletinTasks = () => [5, 8].map((days, i) => ({ id: `task-od${i + 1}`, name: 'Trưởng phòng HCTH duyệt', taskDefinitionKey: 'tpReview',
  processDefinitionId: 'duyet-to-trinh:1:1', createTime: ago(24 * days + 1), assignee: null, groups: ['tp-hcth'] }))
// GET /api/ban-tin/giao-tam for the overdue HCTH reviews: the two waiting tasks and who could stand in.
export const banTinGiaoTam = (given: Record<string, { ten: string; luc: string | null }> = {}): BanTinGiaoTamListResponse => ({
  viec: bulletinTasks().map((t, i) => ({ id: t.id, tieuDe: ['Tờ trình mua máy chiếu phòng B2.04', 'Tờ trình in ấn tài liệu hội nghị'][i], soNgay: [5, 8][i]!, dangGiu: ['Phạm Trưởng Phòng'], daGiao: given[t.id] ?? null })),
  goiY: [{ username: 'tp.qtvt', ten: 'Đinh Công Sơn', ly: 'Trưởng phòng · Phòng Quản trị vật tư', nhom: 'truong', viec: ['task-od1', 'task-od2'] },
    { username: 'bgd.hieutruong', ten: 'Nguyễn Hiệu Trưởng', ly: 'Hiệu trưởng · Ban Giám đốc', nhom: 'bgd', viec: ['task-od1', 'task-od2'], toi: true }, { username: 'pgd', ten: 'Nguyễn Văn Bình', ly: 'Phó Hiệu trưởng · Ban Giám đốc', nhom: 'bgd', viec: ['task-od1', 'task-od2'] },
    { username: 'cv.hcth', ten: 'Lê Thu Hà', ly: 'Chuyên viên · Phòng Hành chính - Tổng hợp', nhom: 'nhan-vien', viec: ['task-od1', 'task-od2'] }, { username: 'nv.hcth', ten: 'Trần Thị Bích', ly: 'Nhân viên · Phòng Hành chính - Tổng hợp', nhom: 'nhan-vien', viec: ['task-od2'] }],
  vang: [{ ten: 'Phạm Trưởng Phòng', vi: 'giu', viec: ['task-od1', 'task-od2'] }, { ten: 'Trần Thị Bích', vi: 'gui', viec: ['task-od1'] }],
})
export const bulletinDefinitions = () => [{ id: 'duyet-to-trinh:1:1', key: 'duyet-to-trinh', name: NAME['duyet-to-trinh'] }]
// The holder of tp-hcth is the head of HCTH alone: their late reviews wait for them and nobody else can be reminded; the leader can
// remind them or hand over.
const lateWork = (who: string): ViecTre => (who === 'tp' ? { cuaToi: bulletinTasks().length, nhac: false, giaoTam: false } : { cuaToi: 0, nhac: true, giaoTam: true })
export type MockChecked = { key: string; luc: string; lyDo: string }
export function banTin(who: string, { today = vnToday(), checked = [] }: { today?: string; checked?: MockChecked[] } = {}) {
  const viewer = viewerOf(USERS[who]?.realm_access.roles ?? [], BULLETIN_UNITS)
  if (!viewer.leader && !viewer.heads.length && !viewer.admin) return { level: null, items: [], the: [], summary: null, syncedAt: null, syncError: false, daXuLy: [] }
  // The tickets as server/ekg/ban-tin-routes.ts readBulletin maps its phieu_du_lieu rows.
  const refusedBy = new Map(phieuHistory().filter((h) => h.trang_thai === 'tu-choi').map((h) => [h.phieu_id, h.boi]))
  const tickets = phieuRows().map((r) => ({ id: r.id, nguon: r.nguon_nhan, phongBan: r.phong_ban, donVi: r.don_vi, trangThai: r.trang_thai, taoLuc: r.tao_luc,
    doiLuc: r.doi_luc, guiLoi: r.gui_loi, loiNhan: r.loi_nhan ?? null, loaiLyDo: r.ly_do?.loai ?? null,
    tuChoiBoi: refusedBy.get(r.id) ?? null, goc: r.ly_do?.goc?.donVi ?? null }))
  const read: BulletinData = { ...bulletinRead(today), tickets }
  const groups = viewer.leader ? null : BULLETIN_UNITS.filter((u) => viewer.heads.includes(u.ma_dv)).map((u) => u.nhom_truong)
  const tasks = bulletinTasks().filter((t) => !groups || t.groups.some((g) => groups.includes(g)))
  const names = new Map(bulletinDefinitions().map((d) => [d.key, d.name]))
  const all = sortItems([...forViewer(bulletinOf({ data: read, today }), viewer), ...overdueItems(tasks, { now: Date.now(), names })])
  const items = all.filter((i) => !checked.some((c) => c.key === i.key))
  const daXuLy = checked.flatMap(({ key, luc, lyDo }) => { const i = all.find((x) => x.key === key); return i ? [{ key, ketLuan: theOf(i, viewer).ketLuan, nguoi: 'Bạn', luc, lyDo, cuaToi: true }] : [] })
  if (!items.length) return { level: highest([]), items, the: [], summary: null, syncedAt: read.state!.syncedAt, syncError: false, daXuLy }
  const level = highest(items.map((i) => i.level))!
  const top = items.find((i) => i.level === level)!
  const rest = items.length - 1
  // The leader's summary reads as the AI's (numbers only from the items), the head's as the fixed sentence of narrate.ts.
  const summary = who === 'lead' && model.on
    ? { text: `Hôm nay có ${items.length} điểm cần chú ý, mức chung ${LEVEL_LABEL[level]}. ${top.text} Ngân sách và hồ sơ chờ duyệt của Phòng Hành chính - Tổng hợp cũng cần xem sớm.`, by: 'ai' }
    : { text: `Mức ${LEVEL_LABEL[level]}: ${top.text}${rest ? ` Còn ${rest} yếu tố khác.` : ''}`, by: 'template' }
  return { level, items, the: items.map((i) => theOf(i, viewer, lateWork(who))), summary, syncedAt: read.state!.syncedAt, syncError: false, daXuLy }
}

// Data change tickets (Liên thông, luồng ghi) as PostgREST holds them: Phòng Quản trị vật tư's supplier list takes changes at a
// receive address (mức 3), Phòng Hành chính - Tổng hợp uploads its stationery file (mức 1). The bulletin reads the same rows:
// one never sent (the administrator's card), one open nine days (the HCTH head's).
// Fixed once, so the BFF and the mock read the same times.
const PHIEU_NOW = Date.now()
const phieuAt = (h: number): string => new Date(PHIEU_NOW - h * 3600e3).toISOString()
const NCC = { view: 'ngoai_nha_cung_cap', nguon_nhan: 'Nhà cung cấp', phong_ban: 'Phòng Quản trị vật tư', don_vi: 'qtvt' }
const VPP = { view: 'ngoai_van_phong_pham', nguon_nhan: 'Văn phòng phẩm', phong_ban: 'Phòng Hành chính - Tổng hợp', don_vi: 'hcth' }
type MockPhieuReason = { loai: string; tieuDe: string; quyTrinh?: string; nguoiGui?: string; nguoiDuyet?: string; deXuat?: number; goc?: { donVi: string; phongBan: string } }
type MockPhieuRow = {
  id: number; view: string; nguon_nhan: string; phong_ban: string; don_vi: string;
  thao_tac: 'them' | 'sua'; khoa_cot: string; khoa_gia_tri: string; ho_so: string | null; de_xuat_id: number | null;
  khop_luc: string | null; khop_ban: string | null; loi_nhan: string | null; gui_loi: string | null;
  trang_thai: string; muc: 'tep' | 'ghi' | 'tu-doc'; tao_luc: string; doi_luc: string;
  truong: PhieuField[]; ly_do: MockPhieuReason;
}
const fromRequest = (title: string): MockPhieuReason => ({ loai: 'ho-so', tieuDe: title, quyTrinh: 'duyet-to-trinh', nguoiGui: 'nv.hcth', nguoiDuyet: 'tp.hcth' })
const row = (id: number, source: typeof NCC, o: Partial<MockPhieuRow> & Pick<MockPhieuRow, 'trang_thai' | 'muc' | 'tao_luc' | 'truong' | 'ly_do'>): MockPhieuRow => ({ id, ...source, thao_tac: 'sua', khoa_cot: 'ma_so_thue', khoa_gia_tri: '0312000777', ho_so: null, de_xuat_id: null,
  khop_luc: null, khop_ban: null, loi_nhan: null, gui_loi: null, ...o, doi_luc: o.doi_luc ?? o.tao_luc })
export const phieuRows = (): MockPhieuRow[] => [
  row(41, NCC, { thao_tac: 'them', khoa_gia_tri: '0312000888', trang_thai: 'da-khop', muc: 'ghi', tao_luc: phieuAt(30), khop_luc: phieuAt(29), khop_ban: `đọc lúc ${phieuAt(29)}`, ho_so: 'pi-4',
    truong: [{ cot: 'ten', nhan: 'Tên nhà cung cấp', cu: null, moi: 'Công ty Giấy An Phát', khaiNiem: null }], ly_do: fromRequest('Đăng ký nhà cung cấp giấy An Phát') }),
  row(42, NCC, { trang_thai: 'da-gui', muc: 'ghi', tao_luc: phieuAt(20), ho_so: 'pi-5',
    truong: [{ cot: 'so_tk', nhan: 'Số tài khoản', cu: '190355550777', moi: '190355550778', khaiNiem: 'bankAccount' }], ly_do: fromRequest('Đổi tài khoản Công ty In Mẫu') }),
  row(43, NCC, { trang_thai: 'gui-loi', muc: 'ghi', tao_luc: phieuAt(50), gui_loi: 'Máy chủ nhận trả mã 503', ho_so: 'pi-6',
    truong: [{ cot: 'dien_thoai', nhan: 'Điện thoại', cu: '0281234777', moi: '0281234778', khaiNiem: null }], ly_do: fromRequest('Cập nhật điện thoại Công ty In Mẫu') }),
  row(44, VPP, { trang_thai: 'cho-xac-nhan', muc: 'tep', tao_luc: phieuAt(24 * 9 + 1), khoa_cot: 'ma_ncc', khoa_gia_tri: 'NCC-07', de_xuat_id: 1,
    truong: [{ cot: 'so_tk', nhan: 'Số tài khoản', cu: '190355550770', moi: '190355550777', khaiNiem: 'bankAccount' }],
    ly_do: { loai: 'xung-dot', tieuDe: 'Dữ liệu lệch: Số tài khoản của Công ty In Mẫu', deXuat: 1, goc: { donVi: 'qtvt', phongBan: 'Phòng Quản trị vật tư' } } }),
  row(45, NCC, { trang_thai: 'tu-choi', muc: 'ghi', tao_luc: phieuAt(12), doi_luc: phieuAt(10), loi_nhan: 'Mã số thuế không tồn tại trong danh sách', ho_so: 'pi-7',
    truong: [{ cot: 'so_tk', nhan: 'Số tài khoản', cu: '190355550777', moi: '190355550999', khaiNiem: 'bankAccount' }], ly_do: fromRequest('Cập nhật tài khoản nhà cung cấp mới') }),
]
// The history of each ticket (api.phieu_du_lieu_nhat_ky), oldest first.
export const phieuHistory = () => phieuRows().flatMap((r) => [{ phieu_id: r.id, trang_thai: 'cho-xac-nhan', boi: 'he-thong', luc: r.tao_luc, ghi_chu: null as string | null },
  ...(r.trang_thai === 'cho-xac-nhan' ? [] : [{ phieu_id: r.id, trang_thai: r.trang_thai,
    boi: r.trang_thai === 'da-khop' || (r.trang_thai === 'tu-choi' && r.loi_nhan) ? 'he-thong' : 'tp.qtvt',
    luc: r.doi_luc, ghi_chu: r.gui_loi }])])
// What GET /api/lien-thong/phieu reads besides the tickets: the active sources, how each takes changes (never the secret), the file sources.
// DOI_TAC comes from the software of HCTH: PlacetFlow reads it and cannot write it (D75), and its head opens the rows (H40).
const DOI_TAC = { view: 'hc_doi_tac', nguon_nhan: 'Đối tác thanh toán', phong_ban: 'Phòng Hành chính - Tổng hợp', don_vi: 'hcth' }
export const PHIEU_SOURCES = [NCC, VPP, DOI_TAC].map((s) => ({ view: s.view, nhan: s.nguon_nhan, phong_ban: s.phong_ban, don_vi: s.don_vi, ca_nhan: s !== DOI_TAC }))
export const PHIEU_CATALOG = [
  { view: NCC.view, cot: { ma_so_thue: { nhan: 'Mã số thuế' }, ten: { nhan: 'Tên nhà cung cấp' }, so_tk: { nhan: 'Số tài khoản' }, dien_thoai: { nhan: 'Điện thoại' } } },
  { view: VPP.view, cot: { ma_ncc: { nhan: 'Mã nhà cung cấp' }, so_tk: { nhan: 'Số tài khoản' } } },
]
export const PHIEU_DICH = [{ view: NCC.view, ap_ngay: false, dia_chi: 'https://qtvt.example/nhan-thay-doi' }]
export const PHIEU_FILES = [{ slug: 'van_phong_pham' }]
// The gateway the BFF's own createPhieu reads through, so the mock lists, filters and words tickets exactly as the route does.
export async function phieuGateway(_svc: string, path: string): Promise<unknown> {
  if (path.startsWith('/data/ekg_nguon?')) return PHIEU_SOURCES
  if (path.startsWith('/data/nguon_du_lieu?')) return PHIEU_CATALOG
  if (path.startsWith('/data/nguon_ghi?')) return PHIEU_DICH
  if (path.startsWith('/data/nguon_ngoai?kieu=eq.tep')) return PHIEU_FILES
  if (path.startsWith('/data/phieu_du_lieu_nhat_ky?')) return phieuHistory()
  if (path.startsWith('/data/phieu_du_lieu?')) return phieuRows()
  throw new Error(`Chưa có dữ liệu giả cho ${path}`)
}
// GET /api/lien-thong/quyen and the map's viewers as server/ekg/lien-thong-routes.ts canViewMap counts them.
const viewerFor = (who: string) => viewerOf(USERS[who]?.realm_access.roles ?? [], BULLETIN_UNITS)
const mapViewer = (who: string): boolean => { const v = viewerFor(who); return v.leader || v.admin || v.heads.length > 0 || (USERS[who]?.realm_access.roles ?? []).includes(ADMIN_ROLE) }
export const lienThongQuyen = (who: string) => ({ xem: mapViewer(who), banDo: mapViewer(who), quanTri: viewerFor(who).admin, taoSo: viewerFor(who).heads.length > 0 || (USERS[who]?.realm_access.roles ?? []).includes(ADMIN_ROLE) })
export async function lienThongPhieu(who: string) {
  if (!mapViewer(who)) throw apiError(403, { message: 'Bạn không có quyền xem yêu cầu sửa dữ liệu' })
  return { nguon: (await createPhieu({ gw: phieuGateway, bffToken: async () => 'svc', shown: noRules }).list(viewerFor(who))).map((s) => ({ ...s, phieu: s.phieu.map(({ pid: _pid, ...p }) => p) })) }
}
const headsHcth = (who: string) => (USERS[who]?.realm_access.roles ?? []).includes('tp-hcth')
// The map with the conflict of the bulletin (id 1) and the ticket its decision made, one that waits for its head and a vendor to confirm.
export const lienThongBanDo = (who = 'tp') => ({
  sources: [{ key: 'DataSource:ngoai_nha_cung_cap', view: 'ngoai_nha_cung_cap', label: 'Nhà cung cấp', department: 'Phòng Quản trị vật tư', unit: 'qtvt', records: 12, linked: 9, tep: false },
    { key: 'DataSource:ngoai_van_phong_pham', view: 'ngoai_van_phong_pham', label: 'Văn phòng phẩm', department: 'Phòng Hành chính - Tổng hợp', unit: 'hcth', records: 40, linked: 31, tep: true },
    { key: 'DataSource:hc_doi_tac', view: DOI_TAC.view, label: DOI_TAC.nguon_nhan, department: DOI_TAC.phong_ban, unit: 'hcth', records: 3, linked: 2, tep: false }],
  links: [{ a: 'DataSource:ngoai_nha_cung_cap', b: 'DataSource:ngoai_van_phong_pham', shared: 6 }],
  open: [{ id: 1, loai: 'xung-dot', state: 'mo', unit: 'hcth', unitName: 'Phòng Hành chính - Tổng hợp', title: 'Dữ liệu lệch giữa các bên', view: 'ngoai_van_phong_pham',
    taoLuc: ago(72), nguoiXuLy: 'Trưởng Phòng Hành chính - Tổng hợp', ...(headsHcth(who) && { viecId: 'lt-1' }),
    phieu: { id: 44, ma: maPhieu(44), trangThai: 'cho-xac-nhan' } },
  { id: 2, loai: 'xung-dot', state: 'mo', unit: 'hcth', unitName: 'Phòng Hành chính - Tổng hợp', title: 'Dữ liệu lệch', view: DOI_TAC.view, taoLuc: ago(30), nguoiXuLy: 'Trưởng Phòng Hành chính - Tổng hợp', ...(headsHcth(who) && { viecId: 'lt-2' }), phieu: null },
  { id: 3, loai: 'gop', state: 'mo', unit: 'qtvt', unitName: 'Phòng Quản trị vật tư', title: 'Xác nhận nhà cung cấp', view: 'ngoai_nha_cung_cap', taoLuc: ago(5), nguoiXuLy: 'Trưởng Phòng Quản trị vật tư', phieu: null }],
  state: { version: 7, syncedAt: ago(0.05), error: null, errorAt: null },
})

const leveled = (t: MockTask): MockTask => {
  if (!IMPACT_REQUESTS[t.id]) return t
  const { level, goiY } = impact(t.id)
  return { ...t, impactLevel: level, impactWhy: level === 'cao' || level === 'nghiem-trong' ? goiY.chips[0]!.nhan : null, amount: instanceVars(t).soTien as number }
}

export const tasks = (who = 'ctsv'): MockTask[] => inboxOf(who).map((t) => withBy({ ...t, ruleWhy: t.mode === 'review' ? ruleOf(instanceVars(t))?.reasons[0] ?? null : null }))
function inboxOf(who: string): MockTask[] {
  if (who === 'staff') {
    return ['An', 'Bình'].map((name, i) => ({
      id: `task-staff-${i}`, mode: 'staff', processDefinitionId: 'tuyen-sinh:1:mock', name: 'Xếp lớp', taskDefinitionKey: 'xepLop', createTime: ago(2 + i),
      title: `TS-00${i + 1} · Nguyễn Minh ${name}`, initiator: 'phong.tuyensinh', initiatorName: null, amount: null, overdue: false, reminder: null, ruleWhy: null, question: null, impactWhy: null, aiVerdict: '', escalation: null,
      ownRequest: false, impactLevel: null, impactFailed: false, review: false, processKey: 'tuyen-sinh', process: 'Tiếp nhận học viên',
    }))
  }
  if (who === 'sv') {
    return [{ id: 'task-supp', mode: 'supplement', processDefinitionId: 'xac-nhan-sinh-vien:1:mock', name: SUPPLEMENT_XN, taskDefinitionKey: 'supplement', createTime: new Date().toISOString(),
      title: 'Giấy xác nhận để hoãn nghĩa vụ quân sự', initiator: USERS.sv.preferred_username, initiatorName: 'Nguyễn Văn An', amount: null, overdue: false, reminder: null, ruleWhy: null, question: ASKED, impactWhy: null, aiVerdict: '', escalation: null, ownRequest: false, impactLevel: null, impactFailed: false, review: false,
      processKey: 'xac-nhan-sinh-vien', process: NAME['xac-nhan-sinh-vien'] }]
  }
  if (who === 'tp') {
    const base = { processKey: 'duyet-to-trinh', process: NAME['duyet-to-trinh'] }
    return [
      reviewTask('task-tp1', 'Trưởng phòng duyệt', 'tpReview', 3, { ...base, title: 'Tờ trình mua máy chiếu phòng B2.04', initiator: 'nv.hcth', aiVerdict: 'hop-le' }),
      reviewTask('task-tp2', 'Trưởng phòng duyệt', 'tpReview', 26, { ...base, title: 'Tờ trình sửa điều hòa phòng họp tầng 3', initiator: 'nv.hcth', aiVerdict: 'khong-du-dieu-kien' }),
      reviewTask('task-tp3', 'Trưởng phòng duyệt', 'tpReview', 98, { ...base, title: 'Tờ trình mua văn phòng phẩm quý 4', initiator: 'nv.hcth', aiVerdict: 'hop-le', reminder: { by: 'Ban Giám đốc', at: ago(1) } }),
      ...[['task-hc1', 9, 'Đề nghị cấp thẻ gửi xe cho cán bộ mới', 'nv.qtvt', 'hop-le'] as const,
        ['task-hc2', 30, 'Đề nghị mượn hội trường cho buổi sinh hoạt câu lạc bộ', 'gv.binh', 'can-luu-y'] as const].map(([id, hours, title, initiator, aiVerdict]) =>
        reviewTask(id, 'Phòng Hành chính - Tổng hợp duyệt', 'hcthReview', hours, { processKey: 'de-nghi-khac', process: NAME['de-nghi-khac'], title, initiator, aiVerdict })),
    ].map(leveled)
  }
  if (who === 'qtdt') {
    const base = { processKey: 'duyet-de-cuong', process: NAME['duyet-de-cuong'] }
    return [
      reviewTask('task-pdt1', 'Phòng Đào tạo duyệt', 'pdtReview', 8, { ...base, title: 'Đề cương học phần Phát triển ứng dụng web (INT3306)', initiator: 'gv.an', aiVerdict: 'hop-le' }),
      reviewTask('task-pdt2', 'Phòng Đào tạo duyệt', 'pdtReview', 40, { ...base, title: 'Đề cương học phần Quản trị dự án phần mềm (INT3117)', initiator: 'gv.binh', aiVerdict: 'can-luu-y' }),
    ]
  }
  if (who === 'lead') {
    const base = { processKey: 'duyet-to-trinh', process: NAME['duyet-to-trinh'] }
    return [
      reviewTask('task-bgd1', 'Ban Giám đốc duyệt', 'bgdReview', 5, { ...base, title: 'Tờ trình xây dựng phòng thực hành mạng', initiator: 'nv.hcth', aiVerdict: 'hop-le', escalation: 'Số tiền vượt mức Trưởng phòng duyệt.' }),
      reviewTask('task-bgd2', 'Ban Giám đốc duyệt', 'bgdReview', 29, { ...base, title: 'Tờ trình thuê đơn vị bảo trì thang máy', initiator: 'nv.qtvt', aiVerdict: 'khong-du-dieu-kien', escalation: 'Số tiền vượt phần ngân sách còn lại của đơn vị.' }),
    ].map(leveled)
  }
  return CTSV_QUEUE.map((_, i) => reviewTask(`task-${i + 1}`, 'Phòng CTSV duyệt', 'ctsvReview', TASK_AGES[i], {
    title: i === 0 ? LONG : `Giấy xác nhận ${DOC_TYPES[i % 3].name.toLowerCase()}`, initiator: `22806000${10 + i}`,
    aiVerdict: i < 3 ? 'hop-le' : verdicts[(i % 3) + 1], escalation: i === 5 ? 'Định mức còn lại vừa bị dùng hết.' : null,
    processKey: 'xac-nhan-sinh-vien', process: NAME['xac-nhan-sinh-vien'],
  }))
}

export const handled = () => [
  { processInstanceId: 'pi-h1', process: NAME['duyet-to-trinh'], title: 'Tờ trình mua máy chiếu phòng B2.04', initiatorName: 'Đỗ Minh Hải' as string | null, amount: 12_500_000 as number | null, decision: 'duyet', decidedAt: ago(5), waitingFor: 'Ban Giám đốc duyệt' as string | null, holder: { name: 'Ban Giám đốc' } as Holder | null, withSender: false, ahead: [] as { name: string; maybe?: true }[], ending: null as string | null, endedAt: null as string | null, escalation: 'Số tiền vượt phần ngân sách còn lại của đơn vị.', issueError: null, paper: null as 'issuing' | 'issued' | null, href: null as string | null },
  { processInstanceId: 'pi-h2', process: NAME['xac-nhan-sinh-vien'], title: 'Giấy xác nhận vay vốn', initiatorName: 'Nguyễn Văn An', amount: null, decision: 'duyet', decidedAt: ago(30), waitingFor: 'Kiểm tra lại trước khi cấp', holder: { name: 'Phòng CTSV', work: true }, withSender: false, ahead: [] as { name: string; maybe?: true }[], ending: null, endedAt: null, href: null, escalation: null, issueError: 'Chưa cấp được văn bản: hồ sơ sinh viên vừa thay đổi.', paper: null },
  { processInstanceId: 'pi-h3', process: NAME['duyet-to-trinh'], title: 'Tờ trình thuê xe đưa đón đoàn khảo sát', initiatorName: 'Đỗ Minh Hải', amount: 18_000_000, decision: 'tu-choi', decidedAt: ago(75), waitingFor: null, holder: null, withSender: false, ahead: [] as { name: string; maybe?: true }[], ending: 'Từ chối', endedAt: ago(75), escalation: null, issueError: null, paper: null, href: null },
]

const AI_REVIEW: Record<string, string> = {
  'hop-le': 'Đủ điều kiện theo quy tắc của quy trình. Trợ lý AI đã đọc nội dung và không thấy vấn đề.',
  'can-luu-y': 'Đủ điều kiện theo quy tắc của quy trình. Trợ lý AI thấy cần xem kỹ: xin gửi giấy cho người nhận ngoài trường.',
  'khong-du-dieu-kien': 'Không đủ điều kiện theo dữ liệu của các phòng.',
  'khong-kha-dung': 'Chưa đủ thông tin để kiểm tra điều kiện.',
}

// The lookups each BPMN declares (lookup_<n>_<name> data objects). The lookup step writes <name>_found and
// <name>_<column>; server/sources/linked.ts linkedData turns them into the cards, with the labels of api.nguon_du_lieu.
const LOOKUPS: Record<string, Record<string, string>> = {
  'xac-nhan-sinh-vien': { lookup_1_sv: 'students:student_id=initiator', lookup_2_hm: 'han_muc_giay:student_id=initiator' },
  'duyet-de-cuong': { lookup_1_cb: 'can_bo:ma_cb=initiator', lookup_2_hp: 'hoc_phan:ma_hp=maHocPhan' },
  'duyet-to-trinh': { lookup_1_cb: 'can_bo:ma_cb=initiator', lookup_2_dm: 'dinh_muc_con_lai:don_vi=cb_don_vi' },
}
const looked = (name: string, found: boolean, row: Record<string, unknown> = {}): Record<string, unknown> => ({ [`${name}_found`]: found, ...(found ? Object.fromEntries(Object.entries(row).map(([k, v]) => [`${name}_${k}`, v])) : {}) })
const staff = (ma_cb: string, don_vi: string, bo_mon: string | null, chuc_vu: string, nhom_truong_don_vi: string) => looked('cb', true, { ma_cb, ho_ten: PEOPLE[ma_cb], don_vi, bo_mon, chuc_vu, nhom_truong_don_vi })
const BUDGET: Record<string, [number, number, number]> = { hcth: [50000000, 20000000, 18500000], qtvt: [30000000, 10000000, 29200000] }
const budget = (unit: string) => { const [han_muc, nguong_truong_phong, da_duyet] = BUDGET[unit]; return looked('dm', true, { don_vi: unit, han_muc, nguong_truong_phong, da_duyet, con_lai: han_muc - da_duyet,
    so_to_trinh_7_ngay: 2, to_trinh_7_ngay: 'Tờ trình mua máy chiếu phòng B2.04; Tờ trình mua văn phòng phẩm quý IV' }) }
const rule = (reason: string | null) => ({ ruleOk: !reason, ruleReasons: reason ?? '' })
const ASKED = 'Bạn ghi rõ phường cư trú hiện tại.'
const CHANGES = [{ id: 'note', name: 'Ghi chú cho phòng CTSV', before: '', after: 'Em ở phường 7, quận Gò Vấp' }]

// The variables of a task's process instance, as Flowable holds them: the start form, the lookups, the rule result,
// the screening verdict and, for the CTSV queue, one supplement round already done (so comment still holds the question).
function instanceVars(row: MockTask): Record<string, unknown> {
  const ai = { aiVerdict: row.aiVerdict, aiReview: byOf(row.aiVerdict) === 'luat' && row.aiVerdict === 'hop-le' ? 'Đủ điều kiện theo quy tắc của quy trình.' : AI_REVIEW[row.aiVerdict] }
  const escalation = row.escalation ? { approvers: ',canbo.ctsv,', lyDoChuyenCap: row.escalation } : {}
  const own = { initiator: row.initiator, title: row.title, ...ai, ...escalation }
  if (row.taskDefinitionKey === 'supplement') {
    return { ...own, docType: 'nvqs', note: 'Xin gửi giấy cho chỉ huy quân sự phường', comment: ASKED, decision: 'bo-sung', ...rule(null) }
  }
  if (row.taskDefinitionKey === 'ctsvReview') {
    const i = Number(row.id.split('-')[1]) - 1
    return { ...own, docType: DOC_TYPES[i % 3].id, note: CHANGES[0].after, comment: ASKED, decision: '',
      revisionHistory: JSON.stringify([revision(30, ASKED, CHANGES, row.initiator)]), supplementChanges: JSON.stringify(CHANGES),
      ...looked('sv', true, { student_id: row.initiator, full_name: PEOPLE[row.initiator], class_name: 'DH22CNTT1', faculty: 'Công nghệ thông tin', status: 'dang-hoc', disciplined: false }),
      ...looked('hm', true, { student_id: row.initiator, so_giay_vay_von: 1, so_giay_nvqs: 0 }),
      ...rule(row.aiVerdict === 'khong-du-dieu-kien' ? 'Đã dùng hết 1 giấy vay vốn trong học kỳ' : null) }
  }
  if (row.taskDefinitionKey === 'tpReview') {
    const ok = row.id !== 'task-tp2'
    // task-tp2 came back from a supplement round: the requester changed the category and raised the amount (stored raw).
    const tpChanges = [{ id: 'hangMuc', name: 'Hạng mục', before: 'thiet-bi', after: 'dich-vu' }, { id: 'soTien', name: 'Số tiền (đồng)', before: '30000000', after: '36000000' }]
    const round = ok ? {} : { supplementChanges: JSON.stringify(tpChanges), revisionHistory: JSON.stringify([revision(20, 'Bạn ghi rõ hạng mục chi.', tpChanges, row.initiator)]) }
    return { ...own, ...round, hangMuc: ok ? 'thiet-bi' : 'dich-vu', soTien: ok ? 12500000 : 36000000,
      // task-tp3 was sent without a word on why and without its quotation.
      ...(row.id === 'task-tp3' ? { note: '' } : { note: 'Thay máy chiếu hỏng không sửa được.', attachment: 'f2/bao-gia.pdf' }),
      ...staff('nv.hcth', 'hcth', null, 'Chuyên viên', 'tp-hcth'), ...budget('hcth'), ...rule(ok ? null : 'Số tiền vượt phần ngân sách còn lại của đơn vị') }
  }
  if (row.taskDefinitionKey === 'bgdReview') {
    const unit = row.initiator === 'nv.qtvt' ? 'qtvt' : 'hcth'
    // task-bgd2 was approved once and came back, because its paper could not be issued.
    return { ...own, ...(row.id === 'task-bgd2' && { issueError: 'Đơn vị chưa có ngân sách năm nay. Muốn vẫn cấp, hãy ghi vì sao vẫn duyệt.', approvedAt: ago(1) }), hangMuc: 'dich-vu', soTien: 84000000, note: '', attachment: 'f3/bao-gia.pdf',
      ...staff(row.initiator, unit, null, 'Chuyên viên', `tp-${unit}`), ...budget(unit), ...rule(row.aiVerdict === 'hop-le' ? null : 'Số tiền vượt phần ngân sách còn lại của đơn vị') }
  }
  if (row.taskDefinitionKey === 'hcthReview') {
    // de-nghi-khac declares no lookup and no screening rule: the reviewer reads the request and the AI opinion only.
    return { ...own, note: row.id === 'task-hc2' ? 'Nhờ phòng gửi giấy mời cho khách ngoài trường.' : '' }
  }
  const missing = row.id === 'task-pdt2'
  return { ...own, maHocPhan: missing ? 'INT3117' : 'INT3306', namHoc: '2026-2027', soTinChi: 3, note: '', attachment: 'f4/de-cuong.pdf',
    ...staff(row.initiator, 'khoa-cntt', 'cntt', 'Giảng viên', 'ban-giam-doc'),
    ...looked('hp', !missing, { ma_hp: 'INT3306', ten_hp: 'Phát triển ứng dụng web', so_tin_chi: 3, bo_mon: 'cntt', so_clo: 3, nhom_truong_bo_mon: 'tbm-cntt',
      chuan_dau_ra: 'CLO1: Trình bày được kiến thức nền tảng của Phát triển ứng dụng web; CLO2: Vận dụng được Phát triển ứng dụng web; CLO3: Đánh giá được giải pháp trong Phát triển ứng dụng web' }),
    ...rule(missing ? 'Mã học phần không có trong danh mục' : null) }
}

// /api/tasks/:id, built the way the route builds it from the task, its form and the instance variables.
export function taskDetail(id: string) {
  const base = id.replace(/-m\d+$/, '')
  const row = ['staff', 'sv', 'tp', 'qtdt', 'lead', 'ctsv'].flatMap(tasks).find((t) => t.id === base) ?? tasks('ctsv')[0]
  if (row.mode === 'staff') return {
    ...row, id, processInstanceId: 'ho-so-' + id, details: [{ id: 'title', name: 'Học viên', value: row.title }, { id: 'phone', name: 'Số điện thoại gia đình', value: '0900000000' }], empty: [],
    form: [{ id: 'lop', name: 'Tên lớp', type: 'string', required: true, readable: true, writable: true, value: '' },
      { id: 'soBuoi', name: 'Số buổi mỗi tuần', type: 'long', required: true, readable: true, writable: true, value: '' }],
    amount: null, ownRequestNote: whoDecides(undefined), reminder: null, staffData: [], linked: [], ghi: [], rule: null, needsPasskey: false, ai: null, revisions: [], changes: [], expense: false, approvedAt: null,
  }
  const v = instanceVars(row)
  const review = row.taskDefinitionKey !== 'supplement'
  return {
    id, processDefinitionId: row.processDefinitionId, processInstanceId: requests().find((r) => r.taskId === id)?.process_instance_id ?? 'ho-so-' + id, taskDefinitionKey: row.taskDefinitionKey, name: row.name, process: row.process, processKey: row.processKey, initiator: v.initiator as string, initiatorName: PEOPLE[v.initiator as string] ?? null, amount: (v.soTien as number | undefined) ?? null, ownRequest: false, ownRequestNote: whoDecides(undefined), reminder: row.reminder,
    form: filled(review ? TASK_FORM[row.taskDefinitionKey] : START_FORM[row.processKey], v, review),
    details: details(row.processKey, v),
    empty: review ? leftEmpty(START_FORM[row.processKey], v, { hints: new Map(), money: row.processKey === 'duyet-to-trinh' }) : [],
    ai: review && v.aiVerdict ? { verdict: v.aiVerdict as string, review: v.aiReview as string, by: byOf(v.aiVerdict) } : null,
    ruleReasons: (v.ruleReasons as string) || null, issueError: (v.issueError as string) || null, approvedAt: (v.approvedAt as string | undefined) ?? null,
    escalation: v.approvers && v.lyDoChuyenCap ? v.lyDoChuyenCap as string : null,
    lastComment: (v.comment as string | undefined) ?? null,
    changes: shownChanges(row.processKey, v.supplementChanges ? JSON.parse(v.supplementChanges as string) as MockChange[] : []),
    revisions: (v.revisionHistory ? JSON.parse(v.revisionHistory as string) as MockRevision[] : []).map((r) => ({ ...r, changes: shownChanges(row.processKey, r.changes) })),
    // Department data is for reviewers and staff steps: the requester's supplement step gets none.
    linked: review ? linkedData(LOOKUPS[row.processKey], v, SOURCES, undefined, true) : [],
    rule: review ? ruleOf(v) : null,
    mode: review ? 'review' : 'supplement', staffData: [], ghi: [], expense: row.processKey === 'duyet-to-trinh',
    needsPasskey: false,
  }
}

// api.document_list rows plus doc_type_label, can_revoke and can_reissue (set in api.mock.ts). doc_type is the docType variable, or the
// process key for a process without one (server/documents/issuing.ts); the label is that docType's enum name, else the process name.
export type MockDocument = {
  title: string; id: string; holder_id: string; full_name: string; doc_type: string; process_key: string; template: string;
  issued_at: string; expires_at: string; status: string; student_changed: boolean; issuer_group: string; doc_type_label: string;
  can_revoke?: boolean; can_reissue?: boolean; revoked_at: string | null; revoke_reason: string | null; revoked_by: string | null; revoked_by_name?: string; replaces: string | null; replaced_by: string | null; reissue_note: string | null;
}
const docLabel = (key: string, type: string): string => DOC_TYPES.find((t) => t.id === type && key === 'xac-nhan-sinh-vien')?.name ?? NAME[key] ?? type
const TEMPLATE: Record<string, string> = { 'xac-nhan-sinh-vien': 'giay-xac-nhan', 'duyet-de-cuong': 'ban-hanh-de-cuong', 'duyet-to-trinh': 'phieu-phe-duyet' }
export function documents(username: string): MockDocument[] {
  const day = 864e5
  const rows = [
    { status: 'hop-le', process_key: 'xac-nhan-sinh-vien', doc_type: 'vay-von', holder_id: '2280600001', full_name: 'Nguyễn Văn An', issuer_group: 'ctsv', title: 'Giấy xác nhận để vay vốn học kỳ này' },
    { status: 'hop-le', process_key: 'xac-nhan-sinh-vien', doc_type: 'xe-buyt', holder_id: '2280600012', full_name: 'Phạm Thu Hà', issuer_group: 'ctsv', title: 'Làm thẻ xe buýt tháng', student_changed: true },
    { status: 'het-han', process_key: 'xac-nhan-sinh-vien', doc_type: 'nvqs', holder_id: '2280600001', full_name: 'Nguyễn Văn An', issuer_group: 'ctsv', title: 'Giấy xác nhận để hoãn nghĩa vụ quân sự' },
    { status: 'da-thu-hoi', process_key: 'xac-nhan-sinh-vien', doc_type: 'vay-von', holder_id: '2280600013', full_name: 'Đỗ Quang Huy', issuer_group: 'ctsv', title: 'Giấy xác nhận để vay vốn ngân hàng' },
    { status: 'hop-le', process_key: 'duyet-de-cuong', doc_type: 'duyet-de-cuong', holder_id: 'gv.lan', full_name: 'Võ Thị Lan', issuer_group: 'phong-dao-tao', title: 'Đề cương học phần Phát triển ứng dụng web (INT3306)' },
  ]
  return rows.map(({ student_changed = false, title, ...r }, i) => ({
    title,
    id: `0000000${i}-0000-4000-8000-000000000000`, holder_id: r.holder_id, full_name: r.full_name, doc_type: r.doc_type, process_key: r.process_key,
    template: TEMPLATE[r.process_key], issued_at: new Date(Date.now() - (i * 9 + 1) * day).toISOString(),
    expires_at: new Date(Date.now() + (r.status === 'het-han' ? -2 : 28) * day).toISOString(), status: r.status, student_changed,
    issuer_group: r.issuer_group, doc_type_label: docLabel(r.process_key, r.doc_type),
    revoked_at: null, revoke_reason: null, revoked_by: null, replaces: null, replaced_by: null, reissue_note: null,
    ...(r.status === 'da-thu-hoi' && { revoked_at: ago(50), revoke_reason: 'Thông tin trên văn bản sai: ghi nhầm ngày sinh', revoked_by: 'canbo.ctsv', revoked_by_name: 'Trần Thị Bình' }),
  })).filter((r) => ['canbo.ctsv', 'qt.quytrinh', 'bgd.hieutruong'].includes(username) || r.holder_id === username)
}

// /api/insights/processes: the processes whose review steps have a fixed candidate group the user holds. A group read
// from data does not count: tờ trình's Trưởng phòng step (candidateGroups="${cb_nhom_truong_don_vi}") gives tp no entry;
// tp's one comes from de-nghi-khac's literal group tp-hcth.
const FIXED_REVIEW_GROUPS: Record<string, string[]> = { 'xac-nhan-sinh-vien': ['ctsv'], 'duyet-de-cuong': ['phong-dao-tao'], 'duyet-to-trinh': ['ban-giam-doc'], 'de-nghi-khac': ['tp-hcth'] }
export const insightProcesses = (who: string) => Object.entries(FIXED_REVIEW_GROUPS)
  .filter(([, groups]) => groups.some((g) => rolesOf(who).includes(g))).map(([key]) => ({ key, name: NAME[key] }))
// POST /api/tasks/batch over the given open tasks: only review steps screened 'hop-le' are approved; every other
// id is reported in skipped with the BFF's message. (The BFF also refuses the whole batch with 403 when one id is not the
// user's; the mock's tasks are always the user's own.)
export function batch(open: MockTask[], ids: string[]) {
  const MAX = 100
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX || !ids.every((i) => typeof i === 'string' && i)) throw new Error(`Hãy chọn từ 1 đến ${MAX} hồ sơ`)
  const done: string[] = []
  const skipped: { id: string; closed?: boolean; message: string }[] = []
  for (const id of new Set(ids)) {
    const t = open.find((x) => x.id === id)
    if (!t) { skipped.push({ id, closed: true, message: 'Việc này đã được xử lý hoặc không còn chờ duyệt' }); continue }
    const high = t.impactLevel === 'cao' || t.impactLevel === 'nghiem-trong'
    if (t.review === true && t.aiVerdict === 'hop-le' && !high) done.push(id)
    else skipped.push({ id, message: t.review !== true ? 'Đây không phải bước duyệt'
      : t.aiVerdict === 'hop-le' && high ? `Mức tác động ${LEVEL_LABEL[t.impactLevel!]}, hãy xem từng hồ sơ` : t.aiVerdict === 'khong-kha-dung' ? 'Nội dung hồ sơ chưa được đọc trước, hãy xem từng hồ sơ' : 'Hồ sơ chưa đạt kiểm tra tự động, hãy xem từng hồ sơ' })
  }
  return { done, skipped }
}

// POST /api/tasks/:id/clarification: the assistant's draft question for a review step that can ask for a supplement;
// the BFF answers 403 on the requester's own supplement step.
export function clarification(id: string) {
  if (taskDetail(id).taskDefinitionKey === 'supplement') throw new Error('Bước này không có yêu cầu bổ sung')
  return { comment: 'Bạn ghi rõ phường, xã cư trú hiện tại để Phòng CTSV xác nhận.' }
}

// managers is the BPMN's quanLyNhom. /api/admin/processes lists only what the user manages (server/workflow/ownership.ts manages);
// anyone without quan-tri-quy-trinh gets the route's 403.
const ADMIN_PROCESSES = [
  { key: 'xac-nhan-sinh-vien', name: NAME['xac-nhan-sinh-vien'], version: 3, deployedAt: ago(48), running: 12, managers: ['ctsv'] },
  { key: 'duyet-de-cuong', name: NAME['duyet-de-cuong'], version: 1, deployedAt: ago(30), running: 4, managers: ['phong-dao-tao'] },
  { key: 'duyet-to-trinh', name: NAME['duyet-to-trinh'], version: 1, deployedAt: ago(30), running: 2, managers: ['ban-giam-doc'] },
]
const rolesOf = (who: string): string[] => USERS[who].realm_access.roles
export { NOT_ADMIN }
export const isAdmin = (who: string): boolean => rolesOf(who).includes(ADMIN_ROLE)
export const manages = (who: string, managers: string[]): boolean => ownerOf(rolesOf(who), managers)
export const adminProcess = (key: string) => ADMIN_PROCESSES.find((p) => p.key === key)
export const adminProcesses = (who = 'admin') => ADMIN_PROCESSES.filter((p) => manages(who, p.managers))

// Why POST /api/admin/processes refuses the upload, or null: the route's checks in its order (administrator, file names,
// then ownership read from the one BPMN's <process id> and quanLyNhom, worded by server/workflow/ownership.ts uploadRefusal).
const FILE_NAME = /^[\w.-]+\.(bpmn20\.xml|dmn)$/
export function uploadRefusal(who: string, files: { name: string; content: string }[]): string | null {
  if (!isAdmin(who)) return NOT_ADMIN
  if (!Array.isArray(files) || !files.length || files.length > 10 || !files.every((f) => typeof f?.name === 'string' && typeof f?.content === 'string' && FILE_NAME.test(f.name))) {
    return 'Gửi 1 tệp .bpmn20.xml và tối đa 9 tệp .dmn'
  }
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return null
  const doc = parseXml(bpmn[0].content)
  const key = byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('id')
  if (!key) return null
  const deployed = ADMIN_PROCESSES.find((p) => p.key === key)
  const label = (g: string) => roles().find((r) => r.ma === g)?.ten ?? g
  return refusalOf({ roles: rolesOf(who), key, deployedManagers: deployed?.managers ?? null, uploadedManagers: processMeta(dataObjects(doc)).managers, label })
}
// The key deployPackage answers with: the one BPMN's <process id>. A package without exactly one BPMN fails the validator.
export function uploadedKey(files: { name: string; content: string }[]): string {
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  const key = bpmn.length === 1 ? byTag(parseXml(bpmn[0].content), NS.bpmn, 'process')[0]?.getAttribute('id') : null
  if (!key) throw new Error('Gói quy trình cần đúng một tệp .bpmn20.xml và các tệp .dmn của nó')
  return key
}

// POST /api/agent/preflight. The missing fields come from server/requests/assistance.ts validateDraft (which also throws the
// route's 400s). The rule is taken as passed; all three screened processes ask the AI (screeningCriteria);
// de-nghi-khac declares no screening rule.
const SCREENED = new Set(['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh'])
const processOf = (processId: string) => processes.find((p) => p.id === processId) ?? processes[0]
export function preflight(processId: string, values: Record<string, unknown>, rulesOnly = false) {
  const p = processOf(processId)
  const draft = validateDraft(p.fields, values)
  const nextSteps = draft.missing.map((f) => `Hãy bổ sung ${f.name!.toLowerCase()}.`)
  if (!SCREENED.has(p.key) || draft.missing.length) {
    const review = SCREENED.has(p.key) ? 'Điền đủ các mục bắt buộc để kiểm tra điều kiện.' : 'Chưa có bước kiểm tra trước cho quy trình này.'
    return { missing: draft.missing, rule: null, ai: null, verdict: 'khong-kha-dung', review, by: 'luat', nextSteps }
  }
  // "một mình" in the content: the sender is the only one who could approve it.
  const blocked = /một mình/i.test(String(draft.values.title ?? '')) ? { blocked: `Chưa gửi được: bước “${p.steps[0]!.name}” chỉ có bạn duyệt được, mà không ai tự duyệt việc của mình. Hãy nhờ người quản trị hệ thống thêm một người vào Ban Giám đốc rồi gửi lại.` } : {}
  // "vượt" in the content fails the rule, to see what the sender is told.
  const failing = /vượt/i.test(String(draft.values.title ?? ''))
  const rule = { ok: !failing, reasons: failing ? ['Đã dùng hết hạn mức giấy loại này trong học kỳ.'] : [] as string[] }
  const note = String(draft.values.note ?? '')
  const ai = rulesOnly ? undefined : !model.on ? null : /gửi|người nhận|công ty/i.test(note) ? { flag: true, reason: 'Ghi chú xin gửi giấy cho người nhận ngoài trường.' } : { flag: false, reason: '' }
  const verdict = verdictFrom(rule, ai)
  if (failing) nextSteps.push('Điều kiện trong hồ sơ hiện chưa đạt. Hãy liên hệ đơn vị xử lý để kiểm tra hoặc làm rõ.')
  if (ai?.flag) nextSteps.push('Hãy kiểm tra lại nội dung theo cảnh báo; người duyệt sẽ quyết định.')
  if (ai === null && !failing) nextSteps.push('Bạn có thể gửi đề nghị ngay.')
  return { missing: draft.missing, rule, ai, ...verdict, nextSteps, ...blocked }
}

// POST /api/agent/draft: the fields the assistant filled (never the attachment), only those of the chosen process.
export function draft(processId: string) {
  const p = processOf(processId)
  const guess: Record<string, string | number> = { docType: 'vay-von', title: 'Bổ sung hồ sơ vay vốn', hangMuc: 'thiet-bi', soTien: 12500000, maHocPhan: 'INT3306' }
  return Object.fromEntries(p.fields.filter((f) => f.id in guess).map((f) => [f.id, guess[f.id]]))
}

// POST /api/requests: the api.requests row it inserted (after validateDraft's 400 for a missing required field).
export function created(processId: string, values: Record<string, unknown>) {
  const p = processOf(processId)
  const { values: v } = validateDraft(p.fields, values, false)
  return { id: 99, owner: USERS.sv.preferred_username, process_instance_id: 'pi-new', process_key: p.key, title: v.title ?? p.name, created_at: new Date().toISOString() }
}

// GET /public/verify/:id (server/documents/routes.ts): moc / nho say which anchors the page sent and matched; khongKhop which failed.
export const DAU_SO = { seq: 128, hash: '3f9a1c2e' + '0'.repeat(24) }
export const verify = (status: string, { moc = false, nho = false, khongKhop = ['moc'], student = true }: { moc?: boolean; nho?: boolean; khongKhop?: string[]; student?: boolean } = {}) => {
  if (status === 'khong-xac-minh') return { status, khong_khop: khongKhop }
  if (status === 'khong-ton-tai') return { status, dau_so: DAU_SO }
  return {
    status, doc_type: 'vay-von', process_key: 'xac-nhan-sinh-vien', template: 'giay-xac-nhan', template_label: 'Giấy xác nhận sinh viên', number_label: 'Mã số sinh viên', doc_type_label: 'Giấy xác nhận sinh viên · Vay vốn', ...(student && { name_short: 'Nguyễn V. A.', student_tail: '0001' }), org_name: 'Trường Đại học Mẫu',
    issued_at: ago(240), expires_at: ago(status === 'het-han' ? 24 : -480), revoked_at: status === 'da-thu-hoi' ? ago(5) : null, pdf_sha256: 'a'.repeat(64),
    dau_so: DAU_SO, ...(moc && { moc_khop: true }), ...(nho && { nho_khop: true }),
  }
}

// /api/overview for the four views (server/insights/overview.ts summarize). Figures for the period scale with days / 30, so the
// 7 / 30 / 90 day choice visibly changes them; ?empty=1 gives what an account with no history sees.
const VN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
const dayLabels = (days: number): string[] => {
  const [y, m, d] = VN_DAY.format(new Date()).split('-').map(Number)
  const last = Date.UTC(y, m - 1, d)
  return Array.from({ length: days }, (_, i) => new Date(last - (days - 1 - i) * 864e5).toISOString().slice(0, 10))
}
const trendOf = (cur: number, prev: number): OverviewTrend => ({ prev, pct: prev > 0 ? Math.round(((cur - prev) / prev) * 100) || 0 : null })
type MockStatCard = { id: string; label: string; value: number; note: string | null; trend: OverviewTrend | null }
const statCard = (id: string, label: string, value: number, { note = null, trend = null }: { note?: string | null; trend?: OverviewTrend | null } = {}): MockStatCard => ({ id, label, value, note, trend })
const REVIEWER_SCOPE: Record<string, string[]> = { ctsv: ['xac-nhan-sinh-vien'], tp: ['duyet-to-trinh', 'de-nghi-khac'], kt: ['duyet-to-trinh'] }
// Whose yearly budgets each may read: the leadership and Kế toán every unit's, a head their own.
const BUDGETS_OF: Record<string, string[] | undefined> = { lead: ['hcth', 'qtvt', 'khoa-cntt'], goi: ['hcth', 'qtvt', 'khoa-cntt'], kt: ['hcth', 'qtvt', 'khoa-cntt'], tp: ['hcth'] }
// Per process over 30 days: [running, approved, rejected, avgHours, aiWarnRate]. running covers the open review tasks of
// tasks() (tờ trình: three at tp, two at lead). de-nghi-khac has ended nothing yet (no average time); its two running
// requests are tp's task-hc1 (passed) and task-hc2 ("Cần xem kỹ"): 50% warnings.
const PER_PROCESS: Record<string, [number, number, number, number | null, number]> = {
  'xac-nhan-sinh-vien': [12, 46, 9, 20.5, 18],
  'duyet-de-cuong': [4, 11, 2, 61.2, 9],
  'duyet-to-trinh': [5, 7, 1, 33.8, 25],
  'de-nghi-khac': [2, 0, 0, null, 50],
}
// Decisions and document events, each tagged with its process: an account sees only those of the processes in its
// scope (overview.ts activityOf reads the instances and documents already narrowed to that scope).
const XN = 'xac-nhan-sinh-vien'
const DC = 'duyet-de-cuong'
const TT = 'duyet-to-trinh'
// [hours ago, process, kind, decision, who, title]; the sentence is built the way overview.ts activityOf words it.
const ACTIVITY: [number, string, string, string | null, string | null, string][] = [
  [1, TT, 'quyet-dinh', 'duyet', 'Phạm Trưởng Phòng', 'Tờ trình mua văn phòng phẩm quý 3'],
  [1.5, XN, 'quyet-dinh', 'duyet', 'Trần Thị Bình', 'Giấy xác nhận vay vốn ngân hàng chính sách'],
  [3, XN, 'cap', null, null, docLabel(XN, 'vay-von')],
  [4, TT, 'cap', null, null, docLabel(TT, TT)],
  [6, XN, 'quyet-dinh', 'bo-sung', 'Trần Thị Bình', 'Giấy xác nhận để hoãn nghĩa vụ quân sự'],
  [7, DC, 'quyet-dinh', 'duyet', 'Quản trị Đào tạo', 'Đề cương học phần Cơ sở dữ liệu (INT2211)'],
  [9, DC, 'cap', null, null, docLabel(DC, DC)],
  [12, DC, 'quyet-dinh', 'duyet', 'Lê Văn Cường', 'Đề cương học phần Cơ sở dữ liệu (INT2211)'],
  [15, TT, 'quyet-dinh', 'tu-choi', 'Nguyễn Hiệu Trưởng', 'Tờ trình thuê xe đưa đón hội thảo'],
  [20, XN, 'quyet-dinh', 'tu-choi', 'Trần Thị Bình', 'Giấy xác nhận vay vốn học kỳ 1'],
  [24, TT, 'quyet-dinh', 'bo-sung', 'Phạm Trưởng Phòng', 'Tờ trình sửa điều hòa phòng họp tầng 3'],
  [26, XN, 'thu-hoi', null, null, docLabel(XN, 'vay-von')],
  [30, DC, 'quyet-dinh', 'bo-sung', 'Quản trị Đào tạo', 'Đề cương học phần Quản trị dự án phần mềm (INT3117)'],
  [40, XN, 'quyet-dinh', 'duyet', 'Trần Thị Bình', 'Giấy xác nhận đi xe buýt'],
]
const activityText = (kind: string, decision: string | null, who: string | null, title: string): string => (kind === 'quyet-dinh' ? `${who} ${decisionVerb(decision as string | undefined)} "${title}"`
  : `Đã ${kind === 'cap' ? 'cấp' : 'thu hồi'} văn bản "${title}"`)
const scopedActivity = (scope: string[]) => ACTIVITY.filter(([, key]) => scope.includes(key)).slice(0, 8)
  .map(([h, , kind, decision, who, title]) => ({ at: ago(h), text: activityText(kind, decision, who, title), kind, decision, who, title, count: 1 }))

// The requester's milestones, worded like overview.ts activityOf, from the same timelines the tracking page shows.
function requesterActivity() {
  const items = requests().flatMap((r) => {
    const t = timeline(r.process_instance_id)!
    const steps = t.steps.filter((st) => st.state === 'done' && st.at)
    const item = (at: string, kind: string, text: string, decided?: PlannedStep) => ({ at, text, kind, decision: decided?.decision ?? null, who: decided ? decided.byName || decided.by! : null, title: r.title, count: 1 })
    return [
      item(r.created_at, 'gui', `Bạn gửi "${r.title}"`),
      ...steps.map((st) => item(st.at!, 'quyet-dinh', trailLine({ ...st, step: st.name }), st)),
      ...r.revisions.map((rev) => item(rev.at, 'bo-sung-lai', `Bạn bổ sung "${r.title}"`)),
      ...(r.done && steps.length ? [item(new Date(Date.parse(steps.at(-1)!.at!) + 36e4).toISOString(), 'ket-thuc', `"${r.title}" đã kết thúc`)] : []),
    ]
  })
  return items.sort((x, y) => Date.parse(y.at) - Date.parse(x.at)).slice(0, 8)
}

// The BFF's `explain`: one sentence per figure on that view (server/insights/overview.ts summarize).
export function overview(who: string, days: OverviewDays, empty = false) {
  const o = overviewBody(who, days, empty)
  const ids = [...o.cards.map((c) => c.id), ...(o.view === 'requester' ? [] : ['process.running', 'process.overdue', 'process.completed', 'process.approved', 'process.rejected', 'process.avgHours', 'process.aiWarnRate']),
    ...(o.view === 'leader' || o.quotas ? ['quota.used'] : [])]
  return { ...o, explain: Object.fromEntries(ids.map((id) => [id, 'Đếm các mục thuộc phạm vi của bạn theo điều kiện của số liệu này.'])) }
}

type MockOverviewTableRow = { key: string; name: string; running: number; overdue: number; completed: number; approved: number; rejected: number; approvalRate: number | null; avgHours: number | null; avgHoursBefore: number | null; aiWarnRate: number | null }
type MockOverviewChart = { kind: 'lines'; labels: string[]; series: { id: string; label: string; values: number[] }[] }
type MockOverviewProgress = { processInstanceId: string; title: string; process: string; current: string | null; holder: Holder | null; at: number | null; of: number | null }
type MockOverviewQuota = { code: string; unit: string; used: number; limit: number; left: number }
function overviewBody(who: string, days: OverviewDays, empty: boolean) {
  const view = chooseView(USERS[who].realm_access.roles, REVIEWER_SCOPE[who]?.length ?? 0)
  const k = days / 30
  const period = (n: number): number => (empty ? 0 : Math.round(n * k))
  const now = (n: number): number => (empty ? 0 : n)
  const trended = (id: string, label: string, cur30: number, prev30: number): MockStatCard => {
    const value = period(cur30)
    return statCard(id, label, value, { trend: trendOf(value, period(prev30)) })
  }
  const scope = view === 'leader' ? Object.keys(PER_PROCESS)
    : view === 'admin' ? adminProcesses(who).map((p) => p.key)
    : REVIEWER_SCOPE[who] ?? []
  const activity = empty ? [] : view === 'requester' ? requesterActivity() : scopedActivity(scope)
  const table: MockOverviewTableRow[] = scope.map((key) => {
    const [running, approved, rejected, avgHours, aiWarnRate] = PER_PROCESS[key]
    const [yes, no] = [period(approved), period(rejected)]
    return { key, name: NAME[key], running: now(running), overdue: now(key === XN ? 3 : key === TT ? 2 : 0), completed: yes, approved: yes, rejected: no, approvalRate: yes + no ? Math.round((100 * yes) / (yes + no)) : null, avgHours: empty ? null : avgHours, avgHoursBefore: empty || avgHours === null || key === DC ? null : Math.round((avgHours + (key === XN ? 4 : -2.5)) * 10) / 10, aiWarnRate: empty ? null : aiWarnRate }
  })
  // Leader and admin: requests arriving and ending per day, as the BFF answers.
  const flow = (): MockOverviewChart => {
    const labels = dayLabels(days)
    const series = (f: (i: number) => number) => labels.map((_, i) => (empty ? 0 : f(i)))
    return { kind: 'lines', labels, series: [{ id: 'incoming', label: 'Hồ sơ đến', values: series((i) => (i * 5 + 2) % 6) }, { id: 'finished', label: 'Kết thúc', values: series((i) => (i * 3 + 1) % 5) }] }
  }
  const readable = ([['hcth', 18500000, 50000000], ['qtvt', 29200000, 30000000], ['khoa-cntt', 7000000, 40000000]] as const).filter(([unit]) => !empty && BUDGETS_OF[who]?.includes(unit))
    .map(([unit, used, limit]) => ({ code: unit, unit: codeLabel(unit, SOURCES.dinh_muc_con_lai.cot.don_vi.gia_tri), used, limit, left: limit - used }))
  const base = { view, days, limited: false, cards: [] as MockStatCard[], chart: null as MockOverviewChart | null, progress: null as MockOverviewProgress[] | null, table: null as MockOverviewTableRow[] | null, speed: null as OverviewSpeed | null, passedOver: who === 'tp' ? now(1) : 0, quotas: (view === 'leader' || readable.length ? readable : null) as MockOverviewQuota[] | null, activity }

  if (view === 'requester') {
    const open = empty ? [] : requests().filter((r) => !r.done).sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))
    return {
      ...base,
      cards: [
        statCard('running', 'Đề nghị đang xử lý', open.length),
        statCard('supplement', 'Cần tôi bổ sung', now(tasks('sv').length)),
        statCard('validDocs', 'Văn bản còn hiệu lực', now(documents(USERS.sv.preferred_username).filter((d) => d.status === 'hop-le').length)),
        trended('finished', 'Đề nghị kết thúc trong kỳ', 3, 0),
      ],
      // With no open task (an automated step runs) current, at and of are null, as the BFF gives them.
      progress: open.map((r) => {
        const t = timeline(r.process_instance_id)!
        return { processInstanceId: t.processInstanceId, title: t.title, process: t.process,
          current: t.steps.find((st) => st.state === 'current')?.name ?? null, holder: t.guidance.holder ?? null, at: t.progress?.at ?? null, of: t.progress?.of ?? null }
      }),
    }
  }
  if (view === 'reviewer') {
    const waiting = empty ? [] : tasks(who)
    const stale = waiting.filter((t) => Date.parse(t.createTime) < Date.now() - 72 * 3600e3).length
    const labels = dayLabels(days)
    const series = (f: (i: number) => number) => labels.map((_, i) => (empty ? 0 : f(i)))
    const incoming = series((i) => (i * 7 + 3) % 5)
    const handledValues = series((i) => (i * 3 + 1) % 4)
    const handled = handledValues.reduce((a, b) => a + b, 0)
    return {
      ...base,
      cards: [
        statCard('waiting', 'Việc đang chờ tôi', waiting.length, { note: stale > 0 ? `${stale} việc quá 3 ngày` : null }),
        statCard('quick', 'Đạt kiểm tra, duyệt nhanh được', waiting.filter((t) => t.aiVerdict === 'hop-le').length),
        statCard('handled', 'Tôi đã xử lý trong kỳ', handled, { trend: trendOf(handled, period(38)) }),
        trended('issued', 'Văn bản nhóm tôi cấp trong kỳ', 31, 0),
      ],
      chart: { kind: 'lines' as const, labels, series: [{ id: 'incoming', label: 'Hồ sơ đến', values: incoming }, { id: 'handled', label: 'Đã xử lý', values: handledValues }] },
      table,
    }
  }
  const stale = table.reduce((n, r) => n + r.overdue, 0)
  const finished = table.reduce((n, r) => n + r.approved + r.rejected, 0)
  const issued = table.reduce((n, r) => n + r.approved, 0)
  return {
    ...base,
    speed: view === 'leader' ? { avgHours: finished ? 27.4 : null, before: period(62) ? 29.9 : null, count: finished, countBefore: period(62) } : null,
    cards: [
      statCard('running', 'Đang xử lý', table.reduce((n, r) => n + r.running, 0)),
      statCard('stale', 'Hồ sơ chờ quá 3 ngày', stale),
      statCard('finished', 'Hồ sơ kết thúc trong kỳ', finished, { trend: trendOf(finished, view === 'leader' ? period(62) : 0) }),
      statCard('issued', 'Văn bản đã cấp trong kỳ', issued, { trend: trendOf(issued, period(48)) }),
    ],
    chart: flow(),
    table,
  }
}

// GET /api/overview/nguon-goc for the mock's own figures: the value is the one the mock overview shows, the items are synthetic
// but add up to it. null when the figure is not on that user's overview (the route's 404).
const RULES: Record<string, string> = {
  count: 'Đếm các mục thuộc phạm vi của bạn theo điều kiện của số liệu này.',
  hours: 'Trung bình thời gian từ lúc bắt đầu đến lúc kết thúc của các mục đã kết thúc trong kỳ.',
  percent: 'Tỷ lệ các mục có cảnh báo khi kiểm tra trên các mục đang chạy.',
  vnd: 'Tổng các phiếu phê duyệt còn hiệu lực và sổ chi cũ của đơn vị trong năm nay.',
}
const COLUMN: Record<string, string> = { running: 'Đang chạy (hiện tại)', overdue: 'Chờ quá 3 ngày', completed: 'Hoàn thành trong kỳ', approved: 'Đã duyệt trong kỳ', rejected: 'Từ chối trong kỳ', avgHours: 'Xử lý trung bình trong kỳ', aiWarnRate: 'Có cảnh báo khi kiểm tra trong kỳ' }
const NOW = new Set(['running', 'supplement', 'validDocs', 'waiting', 'quick', 'stale', 'process.running', 'process.overdue', 'quota.used'])
const staleNote = (t: MockTask): string | null => (Date.parse(t.createTime) < Date.now() - 72 * 3600e3 ? 'quá 3 ngày' : null)
const KIND: Record<string, string> = { stale: 'viec', 'process.overdue': 'viec', handled: 'quyetDinh', issued: 'vanBan', validDocs: 'vanBan' }
export function lineage(who: string, days: OverviewDays, so: string | null, { quyTrinh, donVi }: { quyTrinh?: string | null; donVi?: string | null } = {}, empty = false) {
  const o = overview(who, days, empty)
  let label: string, value: number | null, unit = 'count', trend: OverviewTrend | null = null, ratio: { counted: number; of: number } | null = null
  const card = o.cards.find((c) => c.id === so)
  const key = /^process\.(\w+)$/.exec(so as string)?.[1] as keyof MockOverviewTableRow | undefined
  const row = quyTrinh && o.table?.find((r) => r.key === quyTrinh)
  const quota = so === 'quota.used' && o.view === 'leader' && o.quotas?.find((q) => q.code === donVi)
  if (card) ({ label, value, trend } = card)
  else if (row && COLUMN[key!]) {
    label = `${row.name} · ${COLUMN[key!]}`
    value = row[key!] as number | null
    unit = key === 'avgHours' ? 'hours' : key === 'aiWarnRate' ? 'percent' : 'count'
    if (unit === 'percent' && value !== null) ratio = { counted: Math.round(row.running * value / 100), of: row.running }
  } else if (quota) {
    label = `Đã dùng · ${quota.unit}`
    value = quota.used
    unit = 'vnd'
  } else return null
  const total = unit === 'count' ? value! : 0
  const n = Math.min(total, 50)
  // As the route: a request links to #/de-nghi/<id> for its requester, a task to #/viec/<id>.
  type MockLineageMember = { kind: string; id: string | null; title: string; at: string; note?: string | null; href: string | null; locked?: true; holder?: Holder | null; since?: string | null; with?: 'sender' | 'system' }
  // Behind a figure of open cases a leader reads who has each; they follow them without opening them.
  const open = ['running', 'stale', 'process.running', 'process.overdue'].includes(so!) && o.view !== 'requester'
  const followed = open ? progress(Object.keys(BOARDS()).filter((k) => !quyTrinh || k === quyTrinh).map((k) => operationsBoard(k)), new URLSearchParams()).rows.filter((r) => so!.endsWith('running') || (r.overdue && r.waitsFor === 'group')) : []
  const members: MockLineageMember[] = so === 'running' && o.view === 'requester' ? requests().filter((r) => !r.done).map((r) => ({ kind: 'hoSo', id: r.process_instance_id, title: r.title, at: r.created_at, href: `#/de-nghi/${r.process_instance_id}` }))
    : so === 'supplement' ? tasks('sv').map((t) => ({ kind: 'viec', id: t.id, title: t.title, at: t.createTime, note: staleNote(t), href: `#/viec/${t.id}` }))
    : so === 'waiting' || so === 'quick' ? tasks(who).filter((t) => so === 'waiting' || t.aiVerdict === 'hop-le').map((t) => ({ kind: 'viec', id: t.id, title: t.title, at: t.createTime, note: staleNote(t), href: `#/viec/${t.id}` }))
    : open ? followed.map((r) => ({ kind: KIND[so!] ?? 'hoSo', id: r.id, title: r.title!, at: (KIND[so!] === 'viec' ? r.since : r.startTime) ?? ago(1), note: KIND[so!] === 'viec' ? 'quá 3 ngày' : r.process, href: null, locked: true, holder: r.holder, since: r.since, ...(r.waitsFor !== 'group' && { with: r.waitsFor }) }))
    : []
  // A document is never listed by id (the route gives null); a request or decision keeps its instance id.
  const synthetic = (_: unknown, i: number): MockLineageMember => {
    const kind = KIND[so!] ?? 'hoSo', id = kind === 'vanBan' ? null : `m${i}`
    if (kind === 'viec') return { kind, id, title: `CTSV duyệt · Giấy xác nhận ${['vay vốn', 'đi xe buýt', 'hoãn nghĩa vụ quân sự', 'thuê nhà', 'thực tập'][i % 5]}`, at: ago(24 * (4 + i)), note: 'quá 3 ngày', href: `#/ung-dung/xac-nhan-sinh-vien/ho-so/${id}` }
    return { kind, id, title: `Mục mẫu ${i + 1}`, at: ago(i + 1), note: kind === 'hoSo' ? NAME['xac-nhan-sinh-vien'] : null, href: kind === 'hoSo' ? (o.view === 'requester' ? `#/de-nghi/${id}` : `#/ung-dung/xac-nhan-sinh-vien/ho-so/${id}`) : null }
  }
  const items = quota
    ? [{ kind: 'phieu', id: null, title: 'Phiếu phê duyệt', at: ago(48), note: money(quota.used - 3500000), href: null },
      { kind: 'soChiCu', id: 'SC-001', title: 'SC-001 · Mua sắm', at: ago(240), note: money(3500000), href: null }]
    : Array.from({ length: n }, (_, i) => ({ note: null, ...(members[i] ?? synthetic(null, i)) })).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  return {
    metric: so, label, value, unit, rule: RULES[unit],
    period: NOW.has(so!) ? null : { from: new Date(Date.now() - days * 864e5).toISOString(), to: new Date().toISOString() },
    previous: trend ? { value: trend.prev } : null, ratio, limited: false, computedAt: new Date().toISOString(),
    sources: [{ name: quota ? 'Định mức (tai_chinh.dinh_muc)' : 'Lịch sử hồ sơ', detail: quota ? '' : 'Các hồ sơ trong phạm vi bắt đầu hoặc kết thúc trong kỳ' }],
    items, more: total - n,
    check: quota ? { sum: quota.used, matches: true } : null,
  }
}

// GET /api/config. long: the longest name and words the settings screen accepts, with no spaces (shots.mts long).
export const config = (long = false): ConfigResponse => ({ ai: model.on, ...(long
  ? { orgName: 'M'.repeat(100), phone: '0236 000 0000', terms: Object.fromEntries(Object.keys(DEFAULT_TERMS).map((k) => [k, 'm'.repeat(40)])) as Terms, printNationalHeader: true }
  : { orgName: 'Trường Đại học Mẫu', phone: '0236 000 0000', terms: { ...DEFAULT_TERMS }, printNationalHeader: true }) })

// As the BFF: a process administrator may not change the whole organization.
export const canConfigure = (who: string): boolean => rolesOf(who).some((r) => ['ban-giam-doc', 'quan-tri-he-thong'].includes(r))

// POST /api/admin/processes/preview answer (server/workflow/preview.ts previewPackage), plain data.
const PREVIEW_GRAPH = {
  start: 'start',
  nodes: [node('start', 'startEvent', ''), node('rule', 'businessRuleTask', 'Xác định cấp duyệt'), node('truongPhong', 'userTask', 'Trưởng phòng duyệt', { review: true }),
    node('ketoan', 'userTask', 'Kế toán duyệt', { review: true }), node('timeout', 'boundaryEvent', '', { attachedTo: 'rule', duration: 'PT2M' }), node('end-approved', 'endEvent', 'Đã duyệt'), node('end-rejected', 'endEvent', 'Từ chối')],
  edges: [['start', 'rule'], ['rule', 'timeout'], ['rule', 'truongPhong'], ['truongPhong', 'ketoan'], ['truongPhong', 'end-rejected', 'Từ chối'], ['ketoan', 'end-approved'], ['ketoan', 'end-rejected', 'Từ chối']].map(([from, to, label]) => ({ from, to, ...(label && { label }) })),
}

export const uploadPreview = (key = 'de-nghi-chi-phi') => ({
  ok: true, key, name: 'Đề nghị chi phí', replaces: null, specStripped: null, opensInCanvas: true, warnings: [], graph: PREVIEW_GRAPH,
  steps: {
    info: { name: 'Đề nghị chi phí', key, description: 'Xin duyệt một khoản chi theo mức tiền.', department: 'Phòng Kế hoạch', starters: [{ code: 'giang-vien', label: 'Giảng viên' }], managers: [{ code: 'quan-tri-quy-trinh', label: 'Quản trị quy trình' }] },
    fields: [
      { id: 'noiDung', label: 'Nội dung chi', kind: 'long', options: [], required: true },
      { id: 'soTien', label: 'Số tiền', kind: 'string', options: [], required: true },
      { id: 'loaiChi', label: 'Loại chi', kind: 'enum', options: [{ id: 'muaSam', label: 'Mua sắm' }, { id: 'congTac', label: 'Công tác' }], required: false },
    ],
    lookups: [{ name: 'hanMuc', source: { view: 'han_muc', label: 'Hạn mức đơn vị', department: 'Phòng Kế hoạch' }, column: 'don_vi', from: 'người gửi' }],
    rules: [{
      key: 'cap-duyet', name: 'Cấp duyệt theo số tiền', purpose: 'approval-level', picks: 'Cấp duyệt',
      inputs: ['Số tiền', 'Loại chi', 'Hạn mức còn lại', 'Đơn vị'], outputs: ['Cấp duyệt', 'Cần kế toán'],
      rows: [{ when: ['≤ 5.000.000', 'Mua sắm', 'bất kỳ', 'bất kỳ'], then: ['Trưởng phòng', 'Không'] }, { when: ['> 5.000.000', 'bất kỳ', 'bất kỳ', 'bất kỳ'], then: ['Ban giám đốc', 'Có'] }],
    }],
    approvals: [
      { id: 'truongPhong', name: 'Trưởng phòng duyệt', kind: 'review', who: { column: 'truong_phong', source: 'Hạn mức đơn vị' }, decisions: ['Duyệt', 'Từ chối'], when: [] },
      { id: 'ketoan', name: 'Kế toán duyệt', kind: 'review', who: { groups: ['Kế toán'] }, decisions: ['Duyệt', 'Từ chối'], when: ['Cần kế toán là Có'] },
      { id: 'boSung', name: 'Bổ sung thông tin', kind: 'supplement', who: null, decisions: ['Gửi lại'], when: [] },
    ],
    timers: ['Nhắc người duyệt sau 2 ngày'],
    ai: { criteria: ['Số tiền khớp với chứng từ đính kèm'], normal: ['Chi phí nằm trong hạn mức'], fields: ['Số tiền'], context: ['Hạn mức đơn vị'], attachment: true },
    document: { template: { code: 'phieu-chi', label: 'Phiếu chi' }, ledger: { amount: 'Số tiền', unit: 'Phòng Kế hoạch' } },
  },
})

export const uploadPreviewInvalid = () => ({
  ok: false, problems: ['Phần tử không được phép: <scriptTask id="s1">'],
  // The same labelled graph, plus the element the server refuses.
  graph: { ...PREVIEW_GRAPH, nodes: [...PREVIEW_GRAPH.nodes, node('s1', 'scriptTask', '')] },
})

// GET /api/operations and GET /api/operations/:key (server/insights/operations.ts).
export const NOT_WATCHING = 'Bạn không theo dõi quy trình này'
export const operations = (who = 'ctsv') => {
  const r = rolesOf(who)
  return processes
    .filter((p) => r.includes('ban-giam-doc') || manages(who, adminProcess(p.key)?.managers ?? []) || (FIXED_REVIEW_GROUPS[p.key] ?? []).some((g) => r.includes(g)))
    .map(({ key, name }) => ({ key, name }))
}

const opCase = (id: string, title: string, initiator: string, aiVerdict: string | null, startH: number, waitH: number | null) => ({
  ...withBy({ id, title, initiator, aiVerdict }), initiatorName: PEOPLE[initiator] ?? null, startTime: ago(startH),
  since: waitH === null ? null : ago(waitH), hours: waitH, overdue: waitH !== null && waitH >= 72, href: null as string | null,
})

const BOARDS = (): Record<string, { id: string; name: string; kind: string; cases: ReturnType<typeof opCase>[] }[]> => ({
  'xac-nhan-sinh-vien': [
    { id: 'ctsvReview', name: 'Phòng CTSV duyệt', kind: 'review', cases: [
      opCase('pi-op-1', 'Giấy xác nhận vay vốn ngân hàng chính sách xã hội', '2280600015', 'hop-le', 82, 80),
      opCase('pi-op-2', 'Giấy xác nhận tạm hoãn nghĩa vụ quân sự', '2280600013', 'can-luu-y', 22, 20),
      opCase('pi-op-3', LONG, '2280600010', 'hop-le', 7, 6),
    ] },
    { id: 'supplement', name: 'Bổ sung thông tin', kind: 'supplement', cases: [
      opCase('pi-2', 'Giấy xác nhận để hoãn nghĩa vụ quân sự', '2280600001', 'can-luu-y', 22, 10),
    ] },
    { id: 'auto', name: 'Hệ thống đang xử lý', kind: 'system', cases: [
      opCase('pi-13', 'Giấy xác nhận vay vốn học kỳ 2', '2280600001', null, 0.1, null),
    ] },
  ],
  'duyet-to-trinh': [
    { id: 'tpReview', name: 'Trưởng phòng duyệt', kind: 'review', cases: [
      // The two late ones of the bulletin (bulletinTasks), then those of the inbox of tp.
      opCase('pi-tt-4', 'Tờ trình in ấn tài liệu hội nghị', 'nv.hcth', 'hop-le', 195, 193),
      opCase('pi-tt-5', 'Tờ trình mua ghế cho phòng tiếp công dân', 'nv.hcth', 'hop-le', 123, 121),
      opCase('pi-tt-1', 'Tờ trình mua văn phòng phẩm quý 4', 'nv.hcth', 'hop-le', 52, 50),
      opCase('pi-tt-2', 'Tờ trình sửa điều hòa phòng họp tầng 3', 'nv.hcth', 'can-luu-y', 28, 26),
    ] },
    { id: 'supplement', name: 'Bổ sung tờ trình', kind: 'supplement', cases: [] },
    { id: 'bgdReview', name: 'Ban Giám đốc duyệt', kind: 'review', cases: [
      opCase('pi-tt-3', 'Tờ trình thuê đơn vị bảo trì thang máy', 'nv.qtvt', 'can-luu-y', 85, 80),
    ] },
    { id: 'auto', name: 'Hệ thống đang xử lý', kind: 'system', cases: [] },
  ],
  'duyet-de-cuong': [
    { id: 'tbmReview', name: 'Trưởng bộ môn duyệt', kind: 'review', cases: [] },
    { id: 'supplement', name: 'Bổ sung đề cương', kind: 'supplement', cases: [] },
    { id: 'pdtReview', name: 'Phòng Đào tạo duyệt', kind: 'review', cases: [] },
    { id: 'auto', name: 'Hệ thống đang xử lý', kind: 'system', cases: [] },
  ],
  'de-nghi-khac': [
    { id: 'hcthReview', name: 'Phòng Hành chính - Tổng hợp duyệt', kind: 'review', cases: [
      opCase('pi-kh-1', 'Đề nghị mượn hội trường cho buổi sinh hoạt câu lạc bộ', 'gv.binh', 'can-luu-y', 31, 30),
      opCase('pi-kh-2', 'Đề nghị cấp thẻ gửi xe cho cán bộ mới', 'nv.qtvt', 'hop-le', 10, 9),
    ] },
    { id: 'auto', name: 'Hệ thống đang xử lý', kind: 'system', cases: [] },
  ],
})

// GET /api/progress over boards of the mock, as server/insights/routes.ts answers it. waiting: the viewer's own tasks, found by title;
// remindable: the items of their bulletin about late steps.
const STEP_HOLDER: Record<string, string> = { ctsvReview: 'Phòng CTSV', tpReview: 'Trưởng phòng Hành chính - Tổng hợp', bgdReview: 'Ban Giám đốc', tbmReview: 'Trưởng bộ môn', pdtReview: 'Phòng Đào tạo', hcthReview: 'Trưởng phòng Hành chính - Tổng hợp' }
// One went up a level because its sender is the only approver; one was handed over.
const HELD: Record<string, Holder> = { 'pi-tt-5': { name: 'Ban Giám đốc', instead: STEP_HOLDER.tpReview! }, 'pi-tt-4': { name: 'Lê Thu Hà', instead: STEP_HOLDER.tpReview! } }
export function progress(boards: OperationsBoardResponse[], query: URLSearchParams, { waiting = [], remindable = [] }: { waiting?: { id: string; title?: string }[]; remindable?: string[] } = {}): ProgressResponse {
  const key = query.get('quyTrinh') ?? '', step = query.get('buoc') ?? '', only = query.get('loc') ?? ''
  if (key && !boards.some((b) => b.key === key)) throw new Error(NOT_WATCHING)
  const everything = boards.filter((b) => !key || b.key === key).flatMap((b) => b.columns.flatMap((c) => c.cases.map((x): ProgressRow => {
    const taskId = waiting.find((w) => w.title === x.title)?.id ?? null, item = `overdue:${b.key}:${c.id}`
    return { id: x.id, processKey: b.key, process: b.name, title: x.title, initiator: x.initiator, initiatorName: PEOPLE[x.initiator ?? ''] ?? null, step: c.kind === 'system' ? null : c.name,
      waitsFor: c.kind === 'system' ? 'system' : c.kind === 'supplement' ? 'sender' : 'group', holder: x.holder ?? null,
      startTime: x.startTime, since: x.since, hours: x.hours, overdue: x.overdue, taskId, href: x.href ?? null, remind: !taskId && x.overdue && remindable.includes(item) ? item : null }
  }))).sort(byWait)
  const all = everything.filter((r) => !step || boards.find((b) => b.key === r.processKey)!.columns.some((c) => c.id === step && c.name === r.step))
  const slowest = [...Map.groupBy(everything.filter((r) => r.waitsFor === 'group'), (r) => r.processKey).values()].filter((list) => list[0]!.overdue).map((list) => ({ key: list[0]!.processKey, process: list[0]!.process, name: list[0]!.step!,
    step: boards.find((b) => b.key === list[0]!.processKey)!.columns.find((c) => c.name === list[0]!.step)!.id, waiting: list.filter((r) => r.step === list[0]!.step).length, since: list[0]!.since! }))
  const kept = all.filter((r) => (only === 'qua-han' ? r.overdue : only === 'nguoi-gui' ? r.waitsFor === 'sender' : true))
  const size = 50, page = Math.min(Number(query.get('trang') ?? 1), Math.max(1, Math.ceil(kept.length / size)))
  return { slowest, processes: boards.map(({ key, name }) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, 'vi')), counts: { open: all.length, overdue: all.filter((r) => r.overdue).length, sender: all.filter((r) => r.waitsFor === 'sender').length },
    step: step ? all[0]?.step ?? step : null, rows: kept.slice((page - 1) * size, page * size), total: kept.length, page, size, limited: false }
}

// GET /api/progress/thuong-cham, and the times behind it (thayDoiPaths) for the processes of the mock's boards.
export const boardPaths = (key: string) => ({ ...thayDoiPaths('admin', 'mua-sam', 1), key, name: NAME[key]! })
export const usuallySlow = (who: string): UsuallySlow[] => operations(who).map(({ key }) => { const [slow, next] = boardPaths(key).thoiGian.sort((a, b) => b.gioTrungBinh - a.gioTrungBinh); return { key, process: NAME[key]!, step: slow!.buoc, name: slow!.ten!, hours: slow!.gioTrungBinh, done: slow!.so, next: next!.gioTrungBinh } })

export function operationsBoard(key: string, empty = false): OperationsBoardResponse {
  const boards = BOARDS()
  if (!Object.hasOwn(boards, key)) throw new Error(NOT_WATCHING)
  const columns = boards[key].map((c) => ({ ...c, kind: c.kind as BoardColumnKind, cases: empty ? [] : c.cases.map((x) => ({ ...x, holder: c.kind === 'review' ? HELD[x.id] ?? { name: STEP_HOLDER[c.id] ?? 'Tổ Vận hành' } : null })) }))
  const cases = columns.flatMap((c) => c.cases)
  return {
    key, name: NAME[key], limited: false,
    open: cases.length, overdue: cases.filter((c) => c.overdue).length, overdueHours: 72, columns,
  }
}

// Spec 5 (bài học), in the shapes of the BFF: GET /api/bai-hoc, POST /api/bai-hoc/an, POST /api/bai-hoc/luat and
// GET /api/bai-hoc/canh-bao. Two processes the canvas mock also knows; only the second has the category and amount fields.
export const BAI_HOC_PROCESSES = [{ key: 'de-nghi-mua-sam', name: 'Đề nghị mua sắm' }, { key: 'de-nghi-chi-phi', name: 'Đề nghị chi phí' }]
export const BAI_HOC_FIELDS: Record<string, { category: string; amount: string }> = { 'de-nghi-chi-phi': { category: 'title', amount: 'muc2' } }
export type MockBaiHocRule = { text: string; category: string | null; min: number | null; version: number; by: string; at: string }
export const baiHocLessons = (key: string) => key === 'de-nghi-chi-phi'
  ? [{
    ma: 'chua co bien ban nghiem thu', text: 'Chưa có biên bản nghiệm thu', count: 11, requests: 11, tuChoi: 7, boSung: 4,
    units: [{ code: 'qtvt', label: 'Phòng Quản trị - Vật tư', count: 8 }, { code: 'hcth', label: 'Phòng Hành chính - Tổng hợp', count: 3 }],
    categories: [{ id: 'thiet-bi', label: 'Thiết bị', count: 10 }, { id: 'dich-vu', label: 'Dịch vụ', count: 1 }],
    first: '2026-01-14', last: '2026-10-29', hidden: false, rule: null as MockBaiHocRule | null,
    proposal: { category: { field: 'title', id: 'thiet-bi', label: 'Thiết bị' }, amount: { field: 'muc2', min: 21000000 }, text: 'Chưa có biên bản nghiệm thu', matched: 11, hits: 9 },
  }, {
    ma: 'bao gia khong ro nha cung cap', text: 'Báo giá không ghi rõ nhà cung cấp', count: 4, requests: 4, tuChoi: 0, boSung: 4,
    units: [{ code: 'hcth', label: 'Phòng Hành chính - Tổng hợp', count: 4 }], categories: [{ id: 'van-phong-pham', label: 'Văn phòng phẩm', count: 4 }],
    first: '2026-05-02', last: '2026-09-18', hidden: true, rule: null as MockBaiHocRule | null, proposal: null,
  }]
  : [{
    ma: 'thieu chu ky nguoi de nghi', text: 'Thiếu chữ ký người đề nghị', count: 5, requests: 5, tuChoi: 5, boSung: 0,
    units: [{ code: 'hcth', label: 'Phòng Hành chính - Tổng hợp', count: 5 }], categories: [],
    first: '2026-03-03', last: '2026-10-02', hidden: false, rule: null as MockBaiHocRule | null, proposal: null,
  }]
// quanTri: a process administrator acts on the lessons; a reviewer of the process reads them (Vướng mắc).
export const baiHoc = (key?: string | null, quanTri = true) => {
  const processes = BAI_HOC_PROCESSES
  const quyTrinh = key && processes.some((p) => p.key === key) ? key : processes[0].key
  return { processes, quyTrinh, quanTri, fields: BAI_HOC_FIELDS[quyTrinh] ?? null, reasonsTable: true, items: baiHocLessons(quyTrinh) }
}
// GET /api/bai-hoc/ho-so: the reader may open some of the cases, not all.
export const baiHocHoSo = (total: number) => ({ total, rows: ['Thay điều hòa phòng họp tầng 3', 'Mua ghế xoay cho phòng tiếp công dân', 'Sửa máy photocopy tầng 2'].slice(0, total)
  .map((title, i) => ({ id: `pi-bh-${i + 1}`, title: title as string | null, at: ago(24 * (9 + 20 * i)) as string | null, state: ['Từ chối', 'Đã duyệt', 'Đang xử lý'][i]!, href: `#/ung-dung/de-nghi-chi-phi/ho-so/pi-bh-${i + 1}` })) })
// By definition id (`<key>:<n>:<id>`): the tờ trình process has the category and amount meanings (hangMuc, soTien), as in its form.
export const canhBao = (processId = '') => processId.startsWith('duyet-to-trinh:')
  ? { fields: { category: 'hangMuc', amount: 'soTien' }, items: [{ text: 'Chưa có biên bản nghiệm thu', count: 11, categories: ['thiet-bi'] }, { text: 'Thiếu chữ ký người đề nghị', count: 5, categories: [] }] }
  : { fields: null, items: [{ text: 'Thiếu chữ ký người đề nghị', count: 5, categories: [] }, ...processId.startsWith('mua-sam:') ? [{ text: 'Thiếu báo giá', count: 9, categories: [] }, { text: 'Thuyết minh chưa rõ mục đích', count: 7, categories: [] }] : []] }

// Spec 3 (hộp đen quyết định, tổ chức theo ngày), in the shapes of the BFF: GET /api/hop-den, /api/hop-den/:seq, /api/theo-ngay.
type MockBlackBox = {
  seq: number; ago: number; decision: string; who: string; level: ImpactLevel | null; title: string; amount: number; ok: boolean;
  goiY?: { muc: 'ok' | 'luu-y' | 'chan'; ketLuan: string; chips: { ma: string; muc: string; nhan: string }[] };
  hienThi?: HienThi; // absent: sealed before it was kept
  said?: { yKien: string; ngoaiLe?: string; quyTac?: { dat: boolean; lyDo: string[] } } // the same
}
const BLACK_BOX: MockBlackBox[] = [
  { seq: 128, ago: 5, decision: 'duyet', who: 'tp', level: 'trung-binh', title: 'In ấn tài liệu sự kiện cuối năm', amount: 21_000_000, ok: true, hienThi: 'da-hien',
    said: { yKien: 'Đồng ý. Lần sau gửi trước ít nhất một tuần.', ngoaiLe: 'Nhà in cũ ngừng nhận việc, sự kiện diễn ra trong ba ngày nữa nên không kịp xin đủ ba báo giá.', quyTac: { dat: false, lyDo: ['Khoản trên 20 triệu đồng cần đủ ba báo giá'] } },
    goiY: { muc: 'luu-y', ketLuan: 'Xem lại ngân sách', chips: [{ ma: 'budget.after', muc: 'luu-y', nhan: 'Ngân sách 85% sau khoản này' }, { ma: 'precedent.price', muc: 'ok', nhan: 'Giá đúng mức thường gặp' }] } },
  { seq: 121, ago: 30, decision: 'bo-sung', who: 'tp', level: 'cao', title: 'Mua máy chiếu cho phòng họp lớn', amount: 64_000_000, ok: true, hienThi: 'chua-hien',
    said: { yKien: 'Bạn gửi thêm báo giá của một nơi khác.', quyTac: { dat: true, lyDo: [] } },
    goiY: { muc: 'ok', ketLuan: 'Có thể duyệt', chips: [{ ma: 'budget.after', muc: 'ok', nhan: 'Ngân sách 62% sau khoản này' }] } },
  { seq: 117, ago: 80, decision: 'tu-choi', who: 'lead', level: 'nghiem-trong', title: 'Thuê đơn vị tổ chức hội nghị khách hàng', amount: 240_000_000, ok: false,
    goiY: { muc: 'chan', ketLuan: 'Nên yêu cầu bổ sung: vượt hạn mức năm', chips: [{ ma: 'budget.over', muc: 'chan', nhan: 'Vượt hạn mức năm' }, { ma: 'precedent.price', muc: 'luu-y', nhan: 'Giá cao hơn mức thường gặp 18%' }] } },
  ...Array.from({ length: 33 }, (_, k): MockBlackBox => ({ seq: 116 - k, ago: 100 + k * 9, decision: 'duyet', who: k % 3 ? 'tp' : 'lead', level: k % 2 ? 'thap' : null, title: `Văn phòng phẩm đợt ${33 - k}`, amount: 2_000_000 + k * 150_000, ok: true })),
]
const boxWho = (w: string) => ({ username: USERS[w].preferred_username, name: USERS[w].name })
// The figures went to `impact` when the decider saw them (or nobody asked yet), else to `tinhToan`.
const shownIn = (b: MockBlackBox): boolean => !b.hienThi || b.hienThi === 'da-hien'
const boxRow = (b: MockBlackBox) => ({ seq: b.seq, at: ago(b.ago), processInstanceId: `pi-${b.seq}`, process: 'Duyệt tờ trình', title: b.title, decision: b.decision, by: boxWho(b.who), level: shownIn(b) ? b.level : null, amount: b.amount, why: shownIn(b) && (b.level === 'cao' || b.level === 'nghiem-trong') ? b.goiY!.chips[0]!.nhan : null, hienThi: b.hienThi ?? null })

// Who reads a record: its decider, the leadership and the process admins; the requester gets an empty list and a 404.
const boxReads = (who: string): boolean => ['tp', 'lead', 'admin'].includes(who)
const boxOf = (who: string) => (boxReads(who) ? BLACK_BOX.filter((b) => who !== 'tp' || b.who === 'tp') : [])
// filters: the query of the route (q, quyet-dinh, nguoi, tu, den). The cursor is the last record shown.
export const hopDenList = (who: string, cursor?: string | number | null, filters: Record<string, string> = {}) => {
  const words = fold(filters.q ?? '').split(/\s+/).filter(Boolean)
  const day = (b: MockBlackBox) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(ago(b.ago)))
  const rows = boxOf(who).filter((b) => (!cursor || b.seq < Number(cursor)) && (!filters['quyet-dinh'] || b.decision === filters['quyet-dinh']) && (!filters.nguoi || boxWho(b.who).username === filters.nguoi)
    && (!filters.tu || day(b) >= filters.tu) && (!filters.den || day(b) <= filters.den) && words.every((w) => fold(`${b.title} Duyệt tờ trình ${boxWho(b.who).name}`).includes(w)))
  return { items: rows.slice(0, 30).map(boxRow), next: rows.length > 30 ? rows[29]!.seq : null }
}
// GET /api/hop-den/nguoi: who decided the records the reader may read.
export const hopDenNguoi = (who: string) => ({ nguoi: [...new Set(boxOf(who).map((b) => b.who))].map(boxWho).sort((a, b) => a.name.localeCompare(b.name, 'vi')) })
// GET /api/hop-den/theo-goi-y: over the records the reader may read, as the BFF counts them.
export const hopDenTheoGoiY = (who: string) => {
  const rows = boxReads(who) ? BLACK_BOX.filter((b) => shownIn(b)).filter((b) => who !== 'tp' || b.who === 'tp') : []
  const followed = rows.map((b) => theoGoiY(b.goiY?.muc, b.decision)).filter((x) => x !== null)
  return { coGoiY: followed.length, theo: followed.filter(Boolean).length }
}

// A 1x1 PNG standing for the QR of `<PUBLIC_URL>/#/hop-den/<seq>`.
const QR_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const QUY_CHE = [
  { ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu', phienBan: 2, ref: 'Điều 4', tieuDe: 'Thẩm quyền duyệt chi', bam: 'a1b2c3d4',
    noiDung: 'Khoản chi trên 20 triệu đồng phải được trưởng phòng duyệt trước khi thực hiện.',
    mucTieu: [{ loai: 'buoc', dich: 'tpReview', nhan: 'Trưởng phòng duyệt', buocNay: true, tinhTrang: 'ok' }] },
  { ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu', phienBan: 2, ref: 'Điều 7', tieuDe: 'Mua sắm trên hạn mức', bam: 'e5f6a7b8',
    noiDung: 'Khoản mua sắm vượt hạn mức năm của đơn vị phải có ý kiến của ban giám đốc.',
    mucTieu: [{ loai: 'luat', dich: 'duyetToTrinh_dieuKien', nhan: 'Điều kiện duyệt tờ trình', buocNay: false, tinhTrang: 'xem-lai' }] },
]
export const NO_RECORD = 'Không tìm thấy hồ sơ quyết định này'
export const hopDenRecord = (who: string, seq: string | number) => {
  const b = BLACK_BOX.find((x) => x.seq === Number(seq))
  if (!b || !boxReads(who) || (who === 'tp' && b.who !== 'tp')) return null
  const limit = 50_000_000
  const { level, hienThi, amount, why, ...row } = boxRow(b) // the record has none of them at the top: they live in the sealed body
  return {
    ...row, href: b.seq === 128 ? null : `#/ung-dung/duyet-to-trinh/ho-so/${row.processInstanceId}`, decidedAt: row.at, step: 'Trưởng phòng duyệt', xacThuc: null, thietBi: null, qr: QR_PNG,
    body: {
      v: 1, quyChe: QUY_CHE, request: { pid: `pi-${b.seq}`, key: `Request:pi:pi-${b.seq}`, title: b.title, amount: b.amount, unit: 'hcth', category: 'van-phong-pham' },
      decider: boxWho(b.who), step: 'Trưởng phòng duyệt', graph: { version: 7, syncedAt: ago(b.ago + 0.1), syncError: false },
      ...b.said, ...(b.hienThi && { hienThi: b.hienThi }), ...(!shownIn(b) && { impact: null }),
      [shownIn(b) ? 'impact' : 'tinhToan']: {
        level: b.level, budget: { limit, approved: 18_500_000, pending: 9_000_000, amount: b.amount, remaining: limit - 18_500_000 - b.amount, runOut: null, yearEnd: '2026-12-31' },
        factors: [
          { code: 'budget.share', dimension: 'budget', level: b.level ?? 'thap', text: `Khoản này chiếm ${Math.round((b.amount / limit) * 100)}% hạn mức năm`, facts: {} },
          { code: 'precedent.price', dimension: 'precedent', level: 'thap', text: 'Giá nằm trong khoảng các khoản tương tự', facts: {} },
        ],
        ...(b.goiY && { goiY: b.goiY }),
      },
      ...(b.seq === 116 ? { graph: null, impact: null, quyChe: null, quyCheLoi: true, loi: 'Không đọc được số liệu tác động lúc quyết định' } : {}),
    },
    check: { bamKhop: true, soKhop: b.ok, chuoiKhop: b.ok, dauSo: { seq: b.seq, hash: '3f9a1c2e5b7d9f00aabbccddeeff0011' } },
  }
}

// Money only for the leadership and the admin of every process (`admin`); other readers (qtdt) get nulls, as the real
// ekg_tai_ngay gives a viewer who may not read a unit's budget.
const unitAt = (unit: string, label: string, head: string | null, k: number, since: string, money: boolean) => ({
  unit, label, head: `u-${unit}`, head_label: head, tu_ngay: since,
  han_muc: money ? 50_000_000 * k : null, da_duyet: money ? 11_000_000 * k : null, dang_cho: money ? 4_000_000 * k : null, so_de_nghi: money ? 3 * k : null,
})
export const NO_DATE = 'Ngày không hợp lệ'
export const NO_CURSOR = 'Con trỏ không hợp lệ'
const todayVn = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
// As the BFF's realDate: 2026-02-30 is not a day (Date.parse would roll it over).
const realDay = (ngay: string): boolean => { const d = new Date(`${ngay}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === ngay }
export const validNgay = (ngay: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(ngay) && realDay(ngay) && ngay >= '2000-01-01' && ngay <= todayVn()
export const theoNgay = (who: string, ngay: string) => {
  const today = todayVn()
  const money = ['lead', 'admin'].includes(who)
  const answer = (d: string, k: number) => ({
    ngay: d, nam: Number(d.slice(0, 4)),
    don_vi: [unitAt('kho', 'Kho vận', 'Trưởng phòng Kho vận', k + 1, '2026-01-01', money), unitAt('mkt', 'Phòng Marketing', 'Trưởng phòng Marketing', k, '2026-01-01', money),
      unitAt('mh', 'Phòng Mua hàng', k === 1 ? null : 'Trưởng phòng Mua hàng', k, '2026-09-05', money && k !== 1)],
    thay_doi: d < today ? [
      { kind: 'Budget', key: 'Budget:mkt:2026', label: 'Ngân sách Phòng Marketing 2026', at: '2026-09-20T03:00:00Z', truoc: { limit: 50_000_000, headThreshold: 5_000_000 }, sau: { limit: 60_000_000, headThreshold: 5_000_000 } },
      { kind: 'Unit', key: 'Unit:kho', label: 'Kho vận', at: '2026-10-02T03:00:00Z', truoc: { label: 'Kho vận', head: 'tp-kho-cu' }, sau: { label: 'Kho vận', head: 'u-kho' } },
      { kind: 'Process', key: 'Process:duyet-to-trinh', label: 'Duyệt tờ trình', at: '2026-10-15T03:00:00Z', truoc: { label: 'Duyệt tờ trình', version: 3 }, sau: { label: 'Duyệt tờ trình', version: 4 } },
    ] : [],
  })
  return { ngay: answer(ngay, 1), homNay: answer(today, 2) }
}

// ---- Bản sao số (spec 10): the enterprise demo as the digital twin ------------------------------------------------------
// Names and ids follow app/data/doanh-nghiep/seed.mts and app/processes/doanh-nghiep/*.bpmn20.xml; ban-sao.test.ts checks them
// against both files (seed.mts is not imported here: it pulls node:fs into the browser build).
const TWIN_UNITS = [['bgd', 'Ban Giám đốc'], ['mkt', 'Phòng Marketing'], ['kd', 'Phòng Kinh doanh'], ['kho', 'Kho vận'], ['ktoan', 'Phòng Kế toán'], ['ns', 'Phòng Nhân sự'], ['mh', 'Phòng Mua hàng']]
const TWIN_CATEGORIES = [['phan-mem', 'Phần mềm, bản quyền'], ['thiet-bi', 'Thiết bị'], ['quang-cao', 'Quảng cáo'], ['su-kien', 'Sự kiện'], ['van-phong-pham', 'Văn phòng phẩm'], ['van-chuyen', 'Vận chuyển'], ['cong-tac-phi', 'Công tác phí']]
const TWIN_VENDORS = [['NCC-01', 'Công ty TNHH Phần mềm Vân Khê (mẫu)', 'phan-mem'], ['NCC-02', 'Công ty TNHH Văn phòng phẩm Bình Minh (mẫu)', 'van-phong-pham'], ['NCC-03', 'Công ty CP Thiết bị An Phát (mẫu)', 'thiet-bi'],
  ['NCC-04', 'Công ty TNHH Quảng cáo Ánh Dương (mẫu)', 'quang-cao'], ['NCC-05', 'Công ty TNHH Vận tải Hòa Bình (mẫu)', 'van-chuyen'], ['NCC-06', 'Công ty CP Sự kiện Mặt Trời (mẫu)', 'su-kien'], ['NCC-07', 'Công ty TNHH Giải pháp Kế toán Lam Sơn (mẫu)', 'phan-mem'],
  ['NCC-08', 'Công ty TNHH Văn phòng phẩm Đại Phát (mẫu)', 'van-phong-pham'], ['NCC-09', 'Công ty CP In ấn Hoàng Long (mẫu)', 'quang-cao'], ['NCC-10', 'Công ty TNHH Giấy Tân Tiến (mẫu)', 'van-phong-pham'],
  ['NCC-11', 'Công ty TNHH Giao nhận Nhanh Việt (mẫu)', 'van-chuyen'], ['NCC-12', 'Công ty TNHH Tổ chức Sự kiện Hợp Nhất (mẫu)', 'su-kien'], ['NCC-13', 'Công ty CP Du lịch Lữ hành Biển Xanh (mẫu)', 'cong-tac-phi'],
  ['NCC-14', 'Công ty TNHH Phần mềm Kế toán Thành Công (mẫu)', 'phan-mem'], ['NCC-15', 'Công ty TNHH Dịch vụ Vệ sinh Sạch Xanh (mẫu)', 'van-phong-pham'], ['NCC-16', 'Công ty CP Bao bì Đông Nam (mẫu)', 'van-chuyen'],
  ['NCC-17', 'Công ty TNHH Thiết bị Văn phòng Hải Âu (mẫu)', 'thiet-bi']]
const TWIN_BUDGETS: Record<string, [number, number]> = { mkt: [600, 50], kd: [800, 60], kho: [400, 30], ktoan: [150, 20], ns: [200, 20], mh: [300, 40] }
const TWIN_PROCESSES = [['mua-sam', 'Đề nghị mua sắm', 'Bổ sung đề nghị'], ['thanh-toan', 'Đề nghị thanh toán', 'Bổ sung đề nghị thanh toán'], ['tam-ung', 'Đề nghị tạm ứng', 'Bổ sung đề nghị tạm ứng']]
const TWIN_PEOPLE = [['giamdoc', 'Đỗ Minh Quân', 'bgd', 'Giám đốc'], ['tp.mkt', 'Hoàng Thu Hà', 'mkt', 'Trưởng phòng'], ['nv.mkt', 'Vũ Đức Long', 'mkt', 'Nhân viên'], ['nv.kho', 'Bùi Văn Tài', 'kho', 'Nhân viên kho'], ['ketoan', 'Đặng Thị Mai', 'ktoan', 'Kế toán trưởng'], ['tp.kho', 'Ngô Thị Lan', 'mh', 'Trưởng phòng']]
const TWIN_SINCE = '2026-01-01T00:00:00Z'
const TWIN_LATER: Record<string, string> = { 'Unit:mh': '2026-03-01T00:00:00Z', 'Budget:mh:2026': '2026-03-01T00:00:00Z', 'Vendor:NCC-07': '2026-05-01T00:00:00Z' }
type TwinNode = { key: string; kind: string; label: string; props: Record<string, unknown>; source: { kind: string; ref: string | null }; tu: string }
type TwinEdge = { src: string; dst: string; kind: string }
const twin = (() => {
  const nodes: TwinNode[] = []
  const edges: TwinEdge[] = []
  const node = (kind: string, id: string, label: string, props: Record<string, unknown> = {}, source: { kind: string; ref: string | null } = { kind: 'derived', ref: null }) => nodes.push({ key: `${kind}:${id}`, kind, label, props, source, tu: TWIN_LATER[`${kind}:${id}`] ?? TWIN_SINCE })
  const edge = (src: string, dst: string, kind: string) => edges.push({ src, dst, kind })
  node('Organization', 'placetflow', 'CÔNG TY CỔ PHẦN PLACETFLOW')
  for (const [code, name] of TWIN_UNITS) {
    node('Unit', code, name, { code }, { kind: 'view', ref: 'ns_don_vi' })
    edge(`Unit:${code}`, 'Organization:placetflow', 'subOrganizationOf')
    if (TWIN_BUDGETS[code]) {
      const [limit, head] = TWIN_BUDGETS[code]
      node('Budget', `${code}:2026`, `Ngân sách ${name} 2026`, { unit: code, year: 2026, limit: limit * 1e6, headThreshold: head * 1e6 }, { kind: 'view', ref: 'kt_ngan_sach' })
      edge(`Budget:${code}:2026`, `Unit:${code}`, 'ofUnit')
    }
    if (code !== 'bgd') { node('Role', `tp-${code}`, `Trưởng ${name}`, { code: `tp-${code}` }, { kind: 'keycloak', ref: `tp-${code}` }); edge(`Unit:${code}`, `Role:tp-${code}`, 'hasRole') }
  }
  node('Role', 'ban-giam-doc', 'Ban giám đốc', { code: 'ban-giam-doc' }, { kind: 'keycloak', ref: 'ban-giam-doc' })
  for (const [key, name, supplement] of TWIN_PROCESSES) {
    node('Process', key, name, { key, version: 1, expense: true }, { kind: 'flowable', ref: key })
    for (const [id, label, review] of [['tpReview', 'Trưởng phòng duyệt', 'Role:tp-mkt'] as const, ['bgdReview', 'Ban Giám đốc duyệt', 'Role:ban-giam-doc'] as const, ['supplement', supplement, null] as const]) {
      node('Step', `${key}:${id}`, label, { process: key, id, review: review ? 'duyệt' : 'bổ sung' }, { kind: 'flowable', ref: `${key}:${id}` })
      edge(`Process:${key}`, `Step:${key}:${id}`, 'hasStep')
      if (review === 'Role:ban-giam-doc') edge(`Step:${key}:${id}`, review, 'reviewedBy')
    }
  }
  for (const [code, name] of TWIN_CATEGORIES) node('Category', code, name, { code }, { kind: 'view', ref: 'kt_loai_chi' })
  for (const [code, name, category] of TWIN_VENDORS) { node('Vendor', code, name, {}, { kind: 'view', ref: 'mh_ncc' }); edge(`Vendor:${code}`, `Category:${category}`, 'inCategory') }
  // What the bulletin links to, so its buttons land here too.
  node('Vendor', 'mst:0312000777', 'Công ty In Mẫu', { taxCodes: ['0312000777'] }, { kind: 'view', ref: 'mh_ncc' })
  node('Record', 'qtvt_tai_san:TS-014', 'Tài sản: TS-014', { name: 'Máy photocopy tầng 2' }, { kind: 'view', ref: 'qtvt_tai_san' })
  edge('Record:qtvt_tai_san:TS-014', 'Unit:mh', 'ownedBy')
  for (const [id, name, unit, position] of TWIN_PEOPLE) { node('Person', id, name, { unit, position }, { kind: 'view', ref: 'ns_nhan_su' }); edge(`Person:${id}`, `Unit:${unit}`, 'memberOf') }
  node('DataSource', 'mh_ncc', 'Nhà cung cấp', { view: 'mh_ncc', department: 'Phòng Mua hàng' }, { kind: 'view', ref: 'mh_ncc' })
  // The history, outside the skeleton: it shows as "+N" on the unit and the process.
  for (let i = 1; i <= 8; i += 1) {
    const unit = i % 2 ? 'mkt' : 'kho'
    node('Request', `${unit}-${i}`, `Đề nghị mua sắm ${unit.toUpperCase()}-${i}`, { amount: i * 5_000_000, unit, year: 2026, process: 'mua-sam', category: i % 2 ? 'phan-mem' : 'thiet-bi', status: 'duyet' }, { kind: 'flowable', ref: `mua-sam-${i}` })
    edge(`Request:${unit}-${i}`, 'Process:mua-sam', 'ofProcess')
    edge(`Request:${unit}-${i}`, `Unit:${unit}`, 'ofUnit')
  }
  return { nodes, edges }
})()
const FILL = ['Organization', 'Unit', 'Process', 'Budget', 'Category', 'DataSource', 'Policy', 'Clause', 'Step', 'Role', 'Rule', 'Vendor', 'Person']
const MONEY_KINDS = new Set(['Budget'])
const NO_ROLE = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'
const NO_PARAM = 'Thiếu hoặc sai thông tin'
const NO_NODE = 'Không tìm thấy mục này trong dữ liệu tổ chức'
// What `who` may read on `ngay` (a day, or undefined for open rows): the director sees everything, a process admin no budgets.
function twinRows(who: string, ngay?: string) {
  if (!['lead', 'admin', 'qtdt'].includes(who)) throw apiError(403, { message: NO_ROLE })
  if (ngay !== undefined && !validNgay(ngay)) throw apiError(400, { message: NO_PARAM })
  const seen = (r: TwinNode) => (ngay === undefined || r.tu.slice(0, 10) <= ngay) && (who === 'lead' || !MONEY_KINDS.has(r.kind))
  const nodes = twin.nodes.filter(seen)
  const keys = new Set(nodes.map((n) => n.key))
  return { nodes, keys, edges: twin.edges.filter((e) => keys.has(e.src) && keys.has(e.dst)) }
}
export const banSaoKhung = (who: string, ngay?: string) => {
  const { nodes, edges } = twinRows(who, ngay)
  const eligible = nodes.filter((n) => FILL.includes(n.kind)).sort((a, b) => FILL.indexOf(a.kind) - FILL.indexOf(b.kind) || a.label.localeCompare(b.label, 'vi') || a.key.localeCompare(b.key))
  const chosen = eligible.slice(0, 150)
  const keys = new Set(chosen.map((n) => n.key))
  const hidden = (key: string) => edges.filter((e) => (e.src === key && !keys.has(e.dst)) || (e.dst === key && !keys.has(e.src))).length
  return {
    ngay: ngay ?? null,
    nodes: chosen.map((n) => ({ key: n.key, kind: n.kind, label: n.label, an: hidden(n.key) })),
    edges: edges.filter((e) => keys.has(e.src) && keys.has(e.dst)),
    limited: eligible.length > 150,
  }
}
// GET /api/ban-sao/hom-nay: the wall screen's figures over the applications the viewer hears of.
export const banSaoHomNay = (who: string, empty = false) => {
  const scope = USERS[who].realm_access.roles.includes('ban-giam-doc') ? Object.keys(PER_PROCESS) : adminProcesses(who).map((p) => p.key)
  const steps: Record<string, string> = { [XN]: 'CTSV duyệt', [DC]: 'Trưởng khoa duyệt', [TT]: 'Trưởng phòng duyệt' }
  const suKien = empty ? [] : ([[0.1, XN, null], [0.3, TT, 'duyet'], [0.5, XN, 'bo-sung'], [0.8, DC, null], [1.1, XN, 'duyet'], [1.6, TT, 'tu-choi'], [2.2, XN, 'duyet'], [2.4, 'de-nghi-khac', null]] as [number, string, string | null][])
    .filter(([, key]) => scope.includes(key)).map(([h, key, ketQua]) => ({ at: ago(h), ungDung: NAME[key], buoc: ketQua ? steps[key] : null, ketQua }))
  return { ungDung: scope.map((key, i) => ({ key, name: NAME[key], dangChay: empty ? 0 : PER_PROCESS[key]?.[0] ?? 0, xong: empty ? 0 : [6, 1, 2, 0][i] ?? 0 })),
    dem: empty ? { gui: 0, duyet: 0, tuChoi: 0, boSung: 0 } : { gui: 14, duyet: 7, tuChoi: 1, boSung: 2 }, suKien }
}
const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
export const banSaoTim = (who: string, q = '', loai?: string) => {
  const { nodes } = twinRows(who)
  const text = q.trim()
  if (text.length < 2 || text.length > 100 || (loai && !(loai in KIND_ORDER))) throw apiError(400, { message: NO_PARAM })
  const needle = fold(text)
  const hits = nodes.filter((n) => (!loai || n.kind === loai) && (fold(n.label).includes(needle) || n.key === text))
  hits.sort((a, b) => Number(!fold(a.label).startsWith(needle)) - Number(!fold(b.label).startsWith(needle)) || a.label.localeCompare(b.label, 'vi') || a.key.localeCompare(b.key))
  return { items: hits.slice(0, 20).map(({ key, kind, label }) => ({ key, kind, label })) }
}
const KIND_ORDER = Object.fromEntries([...FILL, 'Request', 'Decision', 'Document', 'Record'].map((k, i) => [k, i]))
export const banSaoNut = (who: string, key = '', ngay?: string) => {
  const { nodes, keys, edges } = twinRows(who, ngay)
  const n = key.length >= 1 && key.length <= 300 ? nodes.find((x) => x.key === key) : undefined
  if (!n) throw apiError(key.length >= 1 && key.length <= 300 ? 404 : 400, { message: key.length >= 1 && key.length <= 300 ? NO_NODE : NO_PARAM })
  const label = (k: string) => nodes.find((x) => x.key === k)
  const prio = (k: string) => (['Decision', 'Request', 'Document'].includes(k) ? 1 : 0)
  const all = edges.filter((e) => e.src === key || e.dst === key).map((e) => {
    const other = label(e.src === key ? e.dst : e.src)!
    const reqEdge = other.kind === 'Decision' ? edges.find((re) => re.src === other.key && re.kind === 'on' && keys.has(re.dst)) : null
    const reqNode = reqEdge ? label(reqEdge.dst) : null
    return { canh: e.kind, huong: e.src === key ? 'ra' : 'vao', key: other.key, kind: other.kind, label: reqNode ? `${other.label} — ${reqNode.label}` : other.label }
  }).filter((l) => keys.has(l.key)).sort((a, b) => prio(a.kind) - prio(b.kind) || a.canh.localeCompare(b.canh) || a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label, 'vi') || a.key.localeCompare(b.key))
  const links = all.slice(0, 60)
  return { node: { key: n.key, kind: n.kind, label: n.label, props: n.props, nguon: n.source, tu: n.tu }, links, total: all.length, limited: all.length > links.length }
}
// A static stand-in for the server's toJsonLd / toNgsiLd (ban-sao.ts imports node:crypto, which the browser build cannot); parity.test.ts checks its keys.
export const banSaoXuat = (who: string, dang: string | null, ngay?: string) => {
  twinRows(who, ngay)
  if (dang === 'ngsi') return [{ id: 'urn:ngsi-ld:Organization:placetflow', type: 'Organization', '@context': ['https://uri.etsi.org/ngsi-ld/v1/ngsi-ld-core-context.jsonld', { Organization: 'http://www.w3.org/ns/org#FormalOrganization' }], name: { type: 'Property', value: 'CÔNG TY CỔ PHẦN PLACETFLOW' } }]
  if (dang !== 'jsonld') throw apiError(400, { message: NO_PARAM })
  return {
    '@context': { '@version': 1.1, org: 'http://www.w3.org/ns/org#', prov: 'http://www.w3.org/ns/prov#', dcat: 'http://www.w3.org/ns/dcat#', rdfs: 'http://www.w3.org/2000/01/rdf-schema#', dct: 'http://purl.org/dc/terms/', xsd: 'http://www.w3.org/2001/XMLSchema#', placetflow: 'urn:placetflow:ns:', 'dct:created': { '@type': 'xsd:dateTime' }, 'placetflow:asOf': { '@type': 'xsd:date' } },
    '@id': `urn:placetflow:Snapshot:${ngay ?? 'current'}`, '@type': ['dcat:Dataset', 'prov:Entity'],
    'dct:created': new Date().toISOString(), 'placetflow:asOf': ngay ?? null, 'placetflow:limited': false,
    '@graph': [{ '@id': 'urn:placetflow:Organization:placetflow', '@type': ['org:FormalOrganization'], 'rdfs:label': 'CÔNG TY CỔ PHẦN PLACETFLOW' }],
  }
}
export const TWIN = twin
// Spec 4 (quy chế), in the shapes of the BFF (spec C3): GET/POST /api/quy-che, /api/quy-che/:ma, /:ma/so-sanh,
// POST /:ma/de-xuat, POST /:ma/lien-ket, GET /api/quy-che/ung-vien. The store is plain data owned by the mock (api.mock.ts).
export const NO_POLICY = 'Không tìm thấy quy chế này'
export const NO_POLICY_VIEW = 'Bạn không được xem quy chế'
export const NO_CLAUSE = 'Không tìm thấy Điều nào trong văn bản'
export const NO_PROCESS = 'Không tìm thấy quy trình'
export const OTHER_TEAM = 'Quy trình này do nhóm khác quản lý'
export const BAD_POLICY = 'Thiếu hoặc sai thông tin'
const PROCESS_NAME: Record<string, string> = { 'mua-sam': 'Đề nghị mua sắm', 'tam-ung': 'Tạm ứng', 'thanh-toan': 'Thanh toán' }
// Who manages each process (the BPMN's quanLyNhom); an unknown key has no managers, so any administrator manages it.
const QC_MANAGERS: Record<string, string[]> = { 'mua-sam': ['ctsv'], 'tam-ung': ['ctsv'], 'thanh-toan': ['ctsv'] }
// null: no such process. A process the processes page knows (ADMIN_PROCESSES) keeps its own managers.
const managersOf = (key: string): string[] | null => QC_MANAGERS[key] ?? adminProcess(key)?.managers ?? null
// The real routes' order: unknown process 404, someone else's 403.
const mustManage = (who: string, key: string): void => {
  const m = managersOf(key)
  if (!m) throw apiError(404, { message: NO_PROCESS })
  if (!manages(who, m)) throw apiError(403, { message: OTHER_TEAM })
}
const canSee = (who: string, key: string): boolean => !isAdmin(who) || manages(who, managersOf(key) ?? [])
const RUNNING: Record<string, number> = { 'mua-sam': 3, 'tam-ung': 1, 'thanh-toan': 0 }
const bamOf = (s: string): string => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0; return h.toString(16).padStart(8, '0').repeat(4) }
const V1: [string, string, string][] = [
  ['Điều 1', 'Phạm vi áp dụng', 'Quy chế áp dụng cho mọi khoản chi nội bộ.'],
  ['Điều 2', 'Định mức chi', 'Mỗi phòng chi trong định mức năm được giao.'],
  ['Điều 3', 'Chia nhỏ khoản chi', 'Không chia nhỏ khoản chi để né ngưỡng phê duyệt.'],
  ['Điều 4', 'Thẩm quyền phê duyệt', 'Trưởng phòng được duyệt khoản chi đến 5.000.000 đồng.'],
  ['Điều 5', 'Chứng từ', 'Mỗi khoản chi phải có chứng từ hợp lệ.'],
  ['Điều 6', 'Tạm ứng', 'Tạm ứng phải hoàn ứng trong 30 ngày.'],
]
type MockClause = { ref: string; thu_tu: number; tieu_de: string; noi_dung: string; bam: string }
type MockPolicyLink = { ref: string; loai: string; quyTrinh: string; quyTrinhTen: string; dich: string; nhan: string; trangThai: string; nguon: string; lyDo: string | null; tinhTrang: string | null }
export type MockQuyCheStore = { ma: string; ten: string; at: string; versions: Record<number, MockClause[]>; links: MockPolicyLink[] }
const clause = ([ref, tieu_de, noi_dung]: [string, string, string], i: number): MockClause => ({ ref, thu_tu: i + 1, tieu_de, noi_dung, bam: bamOf(noi_dung) })
const cand = (loai: string, quyTrinh: string, dich: string, label: string, text: string) => ({ id: `${loai}:${quyTrinh}:${dich}`, loai, quyTrinh, dich, label, text, bam: bamOf(text) })
export const quyCheCandidates = (quyTrinh: string) => {
  const name = PROCESS_NAME[quyTrinh] ?? quyTrinh
  return [
    cand('luat', quyTrinh, 'cap-duyet#r4', `${name}: cấp duyệt · dòng 4 · Vượt mức Trưởng phòng được duyệt`, 'cap duyet vuot nguong truong phong duoc duyet'),
    cand('luat', quyTrinh, 'dinh-muc#r1', `${name}: định mức · dòng 1 · Trong định mức năm`, 'dinh muc trong dinh muc nam'),
    cand('buoc', quyTrinh, 'tpReview', 'Bước Trưởng phòng duyệt', 'buoc truong phong duyet'),
  ]
}
const link = (ref: string, quyTrinh: string, i: number, trangThai: string, nguon: string, tinhTrang: string | null = 'ok', lyDo: string | null = null): MockPolicyLink => {
  const c = quyCheCandidates(quyTrinh)[i]
  return { ref, loai: c.loai, quyTrinh, quyTrinhTen: PROCESS_NAME[quyTrinh] ?? quyTrinh, dich: c.dich, nhan: c.label, trangThai, nguon, lyDo, tinhTrang }
}
export const quyCheSeed = (): MockQuyCheStore => ({
  ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu nội bộ', at: ago(12), versions: { 1: V1.map(clause) },
  links: [link('Điều 2', 'mua-sam', 1, 'dong-y', 'nguoi'), link('Điều 3', 'mua-sam', 2, 'dong-y', 'nguoi'), link('Điều 4', 'mua-sam', 0, 'dong-y', 'nguoi'), link('Điều 4', 'mua-sam', 2, 'dong-y', 'nguoi'), link('Điều 4', 'tam-ung', 0, 'dong-y', 'nguoi'), link('Điều 6', 'tam-ung', 1, 'dong-y', 'nguoi'), link('Điều 5', 'tam-ung', 0, 'de-xuat', 'tu-khoa', 'ok', 'Dùng chung các từ: chứng từ, ngưỡng')],
})

const latest = (s: MockQuyCheStore): number => Math.max(...Object.keys(s.versions).map(Number))
const reads = (who: string): boolean => isAdmin(who) || rolesOf(who).includes('ban-giam-doc')
const need = (who: string, store: MockQuyCheStore, ma: string | null, write: boolean): void => {
  if (write ? !isAdmin(who) : !reads(who)) throw apiError(403, { message: write ? NOT_ADMIN : NO_POLICY_VIEW })
  if (ma && ma !== store.ma) throw apiError(404, { message: NO_POLICY })
}
// The links a viewer sees: all for a leader, else those of processes they manage.
const view = ({ ref, ...l }: MockPolicyLink) => ({ ...l, tinhTrang: l.trangThai === 'dong-y' ? l.tinhTrang : null })
const seen = (who: string, store: MockQuyCheStore, ref: string) => store.links.filter((l) => l.ref === ref && canSee(who, l.quyTrinh)).map(view)
const unenforced = (s: MockQuyCheStore, v: number): string[] => s.versions[v].map((c) => c.ref).filter((r) => !s.links.some((l) => l.ref === r && l.trangThai === 'dong-y' && l.tinhTrang !== 'mat'))
export const quyCheList = (who: string, store: MockQuyCheStore) => {
  need(who, store, null, false)
  const v = latest(store)
  return { items: [{ ma: store.ma, ten: store.ten, phienBan: v, soDieu: store.versions[v].length, chuaThucThi: unenforced(store, v).length, at: store.at }] }
}
// The policy simulation. The seed links Điều 2 (định mức) and Điều 4 (thẩm quyền) to approval-level rows, so those two can
// be simulated; the answer is fixed sample numbers, moved only by Marketing's threshold.
const SIMULABLE: Record<string, ('hanMuc' | 'nguong')[]> = { 'Điều 2': ['hanMuc'], 'Điều 4': ['nguong'] }
const SIM_UNITS = [
  { donVi: 'mkt', ten: 'Phòng Marketing', nguong: 5e6, hanMuc: 600e6 }, { donVi: 'kd', ten: 'Phòng Kinh doanh', nguong: 5e6, hanMuc: 200e6 },
  { donVi: 'kho', ten: 'Kho vận', nguong: 3e6, hanMuc: 300e6 },
]
const NO_SIM = 'Điều này chưa nối với quy tắc nào chạy thử được'
const amountIn = (text: string): string | undefined => (text.match(/(\d{1,3}(?:\.\d{3})+)\s*đồng/) ?? [])[1]?.replace(/\./g, '')
const simNeed = (who: string, store: MockQuyCheStore, ma: string, ref: string | null | undefined): void => {
  need(who, store, ma, false)
  if (!SIMULABLE[ref!]) throw apiError(400, { message: NO_SIM })
}
export const quyCheMoPhongForm = (who: string, store: MockQuyCheStore, ma: string, ref: string | null) => {
  simNeed(who, store, ma, ref)
  const v = latest(store)
  const textOf = (n: number) => store.versions[n]?.find((c) => c.ref === ref)?.noi_dung ?? ''
  const [cu, moi] = [amountIn(textOf(v - 1)), amountIn(textOf(v))].map(Number)
  const goiY = v > 1 && cu && moi && cu !== moi ? { cu, moi, tuPhienBan: v - 1 } : null
  const levers = SIMULABLE[ref!]
  return { ref, nam: 2026, phienBan: v, levers, goiY,
    donVi: SIM_UNITS.map((u) => ({ ...u, goiY: goiY && u[levers[0]] === goiY.cu ? { [levers[0]]: goiY.moi } : {} })) }
}
const SIM_MOVES = [
  { key: 'Request:import:TC-0412', ngay: '2026-03-12', donVi: 'Phòng Marketing', noiDung: 'Quảng cáo · 12/03/2026', soTien: 4_500_000, tu: 'truong-phong', den: 'ban-giam-doc', lyDo: 'Vượt mức Trưởng phòng được duyệt' },
  { key: 'Request:import:TC-0518', ngay: '2026-05-18', donVi: 'Phòng Marketing', noiDung: 'Sự kiện · 18/05/2026', soTien: 3_800_000, tu: 'truong-phong', den: 'ban-giam-doc', lyDo: 'Vượt mức Trưởng phòng được duyệt' },
]
export const quyCheMoPhong = (who: string, store: MockQuyCheStore, ma: string, body: { ref?: string; thayDoi?: { donVi: string; nguong?: number; hanMuc?: number }[] }) => {
  simNeed(who, store, ma, body?.ref)
  if (!Array.isArray(body.thayDoi) || !body.thayDoi.every((c) => SIM_UNITS.some((u) => u.donVi === c.donVi))) throw apiError(400, { message: BAD_POLICY })
  const head = body.thayDoi.find((c) => c.donVi === 'mkt')?.nguong ?? 5e6
  const danhSach = SIM_MOVES.filter((x) => x.soTien > head)
  return { ref: body.ref, nam: 2026, soDeNghi: 38, doiCap: danhSach.length, len: danhSach.length, ve: 0, tien: danhSach.reduce((n, x) => n + x.soTien, 0), vuotDinhMuc: 0,
    theoThang: danhSach.map((x) => ({ thang: x.ngay.slice(0, 7), len: 1, ve: 0 })), danhSach }
}
export const quyCheDetail = (who: string, store: MockQuyCheStore, ma: string, phienBan?: string | number | null) => {
  need(who, store, ma, false)
  const n = phienBan == null ? latest(store) : Number(phienBan)
  if (!Number.isInteger(n) || n < 0) throw apiError(400, { message: BAD_POLICY })
  if (!store.versions[n]) throw apiError(404, { message: NO_POLICY })
  const phienBans = Object.keys(store.versions).map(Number).sort((a, b) => a - b)
  return {
    ma, ten: store.ten, phienBan: n, phienBans,
    dieu: store.versions[n].map((c) => ({ ref: c.ref, tieuDe: c.tieu_de, noiDung: c.noi_dung, lienKet: seen(who, store, c.ref), moPhong: n === latest(store) && !!SIMULABLE[c.ref] })),
    chuaThucThi: unenforced(store, n),
  }
}
const affected = (who: string, store: MockQuyCheStore, ref: string) => [...new Set(store.links.filter((l) => l.ref === ref && l.trangThai === 'dong-y' && canSee(who, l.quyTrinh)).map((l) => l.quyTrinh))]
  .map((key) => ({ key, name: PROCESS_NAME[key] ?? key, dangChay: RUNNING[key] ?? 0 }))
export const quyCheDiff = (old: MockClause[], now: MockClause[]) => {
  const by = (list: MockClause[]) => new Map(list.map((c) => [c.ref, c]))
  const a = by(old)
  const b = by(now)
  const refs = [...new Set([...old.map((c) => c.ref), ...now.map((c) => c.ref)])]
  return refs.map((ref) => {
    const truoc = a.get(ref) ?? null
    const sau = b.get(ref) ?? null
    return { ref, status: !truoc ? 'them' : !sau ? 'bo' : truoc.bam === sau.bam ? 'giu' : 'doi', truoc, sau }
  })
}
export const quyCheCompare = (who: string, store: MockQuyCheStore, ma: string, tu?: string | number | null) => {
  need(who, store, ma, false)
  const den = latest(store)
  const from = tu == null ? den - 1 : Number(tu)
  if (!store.versions[from] || from >= den) throw apiError(400, { message: BAD_POLICY })
  return { tu: from, den, dieu: compared(who, store, store.versions[from], store.versions[den]) }
}
const compared = (who: string, store: MockQuyCheStore, before: MockClause[], now: MockClause[]) => quyCheDiff(before, now).map((d) => ({ ref: d.ref, status: d.status, tieuDe: (d.sau ?? d.truoc)!.tieu_de, anhHuong: d.status === 'doi' || d.status === 'bo' ? affected(who, store, d.ref) : [] }))
// A new version: clauses whose text changed turn their confirmed links to "cần xem lại"; the same text is not a new version.
const clausesIn = (who: string, store: MockQuyCheStore, body: { ten?: unknown; text?: unknown; fileKey?: unknown }): MockClause[] => {
  need(who, store, null, true)
  const text = typeof body.text === 'string' ? body.text : null
  if (typeof body.ten !== 'string' || !body.ten.trim() || (text == null) === (body.fileKey == null) || (text != null && text.length > 200_000)) throw apiError(400, { message: BAD_POLICY })
  const source = text ?? 'Điều 1. Phạm vi áp dụng\nNội dung đọc từ tệp PDF.\nĐiều 2. Định mức chi\nMỗi phòng chi trong định mức năm được giao.'
  const found = [...source.matchAll(/^Điều (\d+)\.?[ \t]*(.*)\n?([^\n]*(?:\n(?!Điều \d)[^\n]*)*)/gm)]
  if (!found.length) throw apiError(400, { message: NO_CLAUSE })
  return found.map((m, i) => clause([`Điều ${m[1]}`, m[2].trim(), m[3].trim()], i))
}
export const quyChePreview = (who: string, store: MockQuyCheStore, body: { ten?: unknown; ma?: unknown; text?: unknown; fileKey?: unknown }) => {
  const now = clausesIn(who, store, body), n = latest(store)
  return { ma: store.ma, ten: store.ten, phienBan: n + 1, dieu: now.map((c) => ({ ref: c.ref, tieuDe: c.tieu_de, noiDung: c.noi_dung })), soSanh: compared(who, store, store.versions[n], now) }
}
export const quyCheRegister = (who: string, store: MockQuyCheStore, body: { ten?: unknown; text?: unknown; fileKey?: unknown }) => {
  const now = clausesIn(who, store, body)
  const n = latest(store)
  const diff = quyCheDiff(store.versions[n], now)
  if (diff.every((d) => d.status === 'giu')) return { ma: store.ma, phienBan: n, moi: false, soSanh: diff }
  store.versions[n + 1] = now
  store.at = new Date().toISOString()
  for (const d of diff) if (d.status === 'doi') for (const l of store.links) if (l.ref === d.ref && l.trangThai === 'dong-y') l.tinhTrang = 'xem-lai'
  return { ma: store.ma, phienBan: n + 1, moi: true, soSanh: diff }
}
const known = (store: MockQuyCheStore, ref: string | undefined): boolean => store.versions[latest(store)].some((c) => c.ref === ref)
export const quyCheDeXuat = (who: string, store: MockQuyCheStore, ma: string, body: { ref?: string }) => {
  need(who, store, ma, true)
  if (!known(store, body?.ref)) throw apiError(400, { message: BAD_POLICY })
  for (const q of ['mua-sam', 'tam-ung']) {
    const c = quyCheCandidates(q)[0]
    if (!canSee(who, q) || store.links.some((l) => l.ref === body.ref && l.quyTrinh === q && l.dich === c.dich)) continue
    store.links.push({ ref: body.ref!, loai: c.loai, quyTrinh: q, quyTrinhTen: PROCESS_NAME[q], dich: c.dich, nhan: c.label, trangThai: 'de-xuat', nguon: 'tu-khoa', lyDo: 'Dùng chung các từ: duyệt, ngưỡng', tinhTrang: null })
  }
  return { lienKet: seen(who, store, body.ref!) }
}
export const quyCheLink = (who: string, store: MockQuyCheStore, ma: string, body: { ref?: string; loai?: string; quyTrinh?: string; dich?: string; trangThai?: string }) => {
  need(who, store, ma, true)
  const ok = known(store, body?.ref) && ['luat', 'buoc'].includes(body.loai!) && typeof body.quyTrinh === 'string' && typeof body.dich === 'string' && ['dong-y', 'tu-choi'].includes(body.trangThai!)
  if (!ok) throw apiError(400, { message: BAD_POLICY })
  mustManage(who, body.quyTrinh!)
  const mine = store.links.find((l) => l.ref === body.ref && l.loai === body.loai && l.quyTrinh === body.quyTrinh && l.dich === body.dich)
  const c = quyCheCandidates(body.quyTrinh!).find((x) => x.dich === body.dich)
  // As the route: a target that is not a candidate can only be dismissed, never added or confirmed.
  if (!c && !(mine && body.trangThai === 'tu-choi')) throw apiError(400, { message: BAD_POLICY })
  if (mine) Object.assign(mine, { trangThai: body.trangThai, nguon: 'nguoi', tinhTrang: 'ok' })
  else store.links.push({ ref: body.ref!, loai: body.loai!, quyTrinh: body.quyTrinh!, quyTrinhTen: PROCESS_NAME[body.quyTrinh!] ?? body.quyTrinh!, dich: body.dich!, nhan: c?.label ?? body.dich!, trangThai: body.trangThai!, nguon: 'nguoi', lyDo: null, tinhTrang: 'ok' })
  return { lienKet: seen(who, store, body.ref!) }
}
export const quyCheUngVien = (who: string, quyTrinh: string | null) => {
  if (!isAdmin(who)) throw apiError(403, { message: NOT_ADMIN })
  if (!quyTrinh) throw apiError(400, { message: BAD_POLICY })
  mustManage(who, quyTrinh)
  return { items: quyCheCandidates(quyTrinh).map(({ bam, ...c }) => c) }
}

// Spec 6 (tác động thay đổi), in the shapes of the BFF (spec C3): GET /api/thay-doi, GET /api/thay-doi/:key?tu=&den=,
// POST /api/thay-doi/:key/nhap, GET /api/thay-doi/:key/duong-di?phienBan=. Steps, groups and rows are the enterprise
// mua-sam process (app/processes/doanh-nghiep); group labels as the enterprise seed writes them to vai_tro.
export const NO_USE = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'
export const NO_PROCESS_TD = 'Không tìm thấy quy trình này'
export const NO_VERSION = 'Không tìm thấy phiên bản này'
export const ONE_VERSION = 'Chỉ có một phiên bản, chưa có gì để so'
const TD_VERSIONS: Record<string, number> = { 'mua-sam': 2, 'tam-ung': 1, 'thanh-toan': 1 }
const tdAllowed = (who: string): boolean => isAdmin(who) || rolesOf(who).includes('ban-giam-doc')
// The real routes' order: not allowed 403, unknown 404, another team's 403.
const tdMust = (who: string, key: string): void => {
  if (!tdAllowed(who)) throw apiError(403, { message: NO_USE })
  if (!(key in TD_VERSIONS)) throw apiError(404, { message: NO_PROCESS_TD })
  if (!canSee(who, key)) throw apiError(403, { message: OTHER_TEAM })
}
export const thayDoiList = (who: string) => {
  if (!tdAllowed(who)) throw apiError(403, { message: NO_USE })
  return { processes: Object.keys(TD_VERSIONS).filter((key) => canSee(who, key)).map((key) => ({
    key, name: PROCESS_NAME[key], phienBan: TD_VERSIONS[key], phienBanCu: Array.from({ length: TD_VERSIONS[key] - 1 }, (_, i) => TD_VERSIONS[key] - 1 - i), dangChay: RUNNING[key] ?? 0,
  })) }
}
const tdNames: Record<string, string> = { 'bat-dau': 'Bắt đầu', 'ket-thuc': 'Kết thúc', tpReview: 'Trưởng phòng duyệt', bgdReview: 'Ban Giám đốc duyệt', supplement: 'Bổ sung đề nghị' }
const tdGroups: Record<string, { ma: string; ten: string }[]> = { tpReview: [{ ma: '${cb_nhom_truong_don_vi}', ten: 'Trưởng đơn vị của người gửi' }], bgdReview: [{ ma: 'ban-giam-doc', ten: 'ban-giam-doc' }], supplement: [{ ma: '${initiator}', ten: 'Người gửi' }] }
const tdNext: Record<string, string[]> = { tpReview: ['supplement', 'bgdReview', 'ket-thuc'], bgdReview: ['supplement', 'bgdReview', 'ket-thuc'], supplement: ['tpReview', 'bgdReview'] }
const tdSide = (id: string, over: Record<string, unknown> = {}) => ({ ten: tdNames[id], nhom: tdGroups[id], tiepTheo: tdNext[id].map((n) => ({ id: n, ten: tdNames[n] })), ...over })
const TD_STEPS = ['tpReview', 'bgdReview', 'supplement']
const TD_WAITING: Record<string, number> = { tpReview: 2, bgdReview: 1, supplement: 0 }
// mua-sam's cấp duyệt table: the head row r4 moves its threshold, the Điều 4 link needs another look.
const TD_ROW = { id: 'r4', text: 'Nếu Số tiền lớn hơn Ngưỡng của Trưởng phòng thì Cấp duyệt là Ban Giám đốc' }
const tdImpact = (draft: boolean, limited?: boolean) => {
  const stepRows = TD_STEPS.map((id) => {
    const changed = !draft && id === 'tpReview'
    return { id, trangThai: changed ? 'doi' : 'giu', doi: changed ? ['ten', 'nhom'] : [], ten: tdNames[id], dangCho: TD_WAITING[id],
      truoc: tdSide(id, changed ? { ten: 'Trưởng phòng xem xét', nhom: [{ ma: 'tp-mkt', ten: 'Trưởng phòng Marketing' }] } : {}), sau: tdSide(id) }
  })
  return {
    buoc: stepRows,
    luat: [{ key: 'muaSam_capDuyet', ten: 'Đề nghị mua sắm: cấp duyệt', trangThai: 'doi', dong: [
      { trangThai: 'doi', truoc: TD_ROW, sau: { id: 'r4', text: 'Nếu Số tiền từ 20.000.000 trở lên thì Cấp duyệt là Ban Giám đốc' } },
      ...(draft ? [] : [{ trangThai: 'them', truoc: null, sau: { id: 'r6', text: 'Nếu Số tiền lớn hơn 500.000.000 thì Cấp duyệt là Ban Giám đốc' } }]),
    ] }],
    cau: draft ? [{ id: 'capDuyet', name: 'Cấp duyệt', before: 'Hệ thống tính theo quy tắc “Cấp duyệt”. Nếu Số tiền lớn hơn Ngưỡng của Trưởng phòng thì Cấp duyệt là Ban Giám đốc.', after: 'Hệ thống tính theo quy tắc “Cấp duyệt”. Nếu Số tiền từ 20.000.000 trở lên thì Cấp duyệt là Ban Giám đốc.' }]
      : [{ id: 'tpReview', name: 'Trưởng phòng duyệt', before: 'Trưởng phòng Marketing duyệt.', after: 'Trưởng đơn vị của người gửi duyệt.' }],
    thayDoiKhac: !draft,
    dangChay: { tong: 3, theoPhienBan: [{ phienBan: 1, so: 2 }, { phienBan: 2, so: 1 }], taiBuocDoi: draft ? 0 : 2 },
    donVi: [{ ma: 'mkt', ten: 'Phòng Marketing', so: 2, taiBuocDoi: draft ? 0 : 1 }, { ma: 'kd', ten: 'Phòng Kinh doanh', so: 1, taiBuocDoi: draft ? 0 : 1 }],
    quyChe: {
      lienKet: [
        { ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu nội bộ', ref: 'Điều 4', tieuDe: 'Thẩm quyền phê duyệt', loai: 'luat', dich: 'cap-duyet#r4', nhan: 'Đề nghị mua sắm: cấp duyệt · dòng 4 · Vượt mức Trưởng phòng được duyệt', truoc: 'ok', sau: 'xem-lai', dichMoi: null },
        ...(draft ? [] : [{ ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu nội bộ', ref: 'Điều 3', tieuDe: 'Chia nhỏ đề nghị', loai: 'buoc', dich: 'tpReview', nhan: 'Bước Trưởng phòng duyệt', truoc: 'ok', sau: 'mat', dichMoi: 'tpReview' }]),
      ],
      chuaCoDieu: draft ? [] : [{ loai: 'luat', dich: 'cap-duyet#r6', nhan: 'Đề nghị mua sắm: cấp duyệt · dòng 6 · Khoản lớn' }],
    },
    limited: !!limited,
  }
}
const tdInt = (v: unknown): number | null => (/^\d{1,6}$/.test(String(v)) && Number(v) >= 1 ? Number(v) : null)
// Two deployed versions (tu < den; defaults den = latest, tu = den − 1) or, with `draft`, the canvas draft against the latest.
export const thayDoiCompare = (who: string, key: string, { tu, den, draft, limited }: { tu?: string | number | null; den?: string | number | null; draft?: { baseVersion?: number; graph?: CanvasGraph | { format?: string } } | null; limited?: boolean } = {}) => {
  tdMust(who, key)
  const latest = TD_VERSIONS[key]
  if (draft) {
    if (!isAdmin(who)) throw apiError(403, { message: NOT_ADMIN })
    if (!Number.isSafeInteger(draft.baseVersion) || draft.baseVersion! < 1 || draft.graph?.format !== 'placetflow-canvas/1') throw apiError(400, { message: BAD_POLICY })
    return { key, name: PROCESS_NAME[key], truoc: { loai: 'phien-ban', phienBan: latest }, sau: { loai: 'nhap', baseVersion: draft.baseVersion, cu: draft.baseVersion! < latest }, ...tdImpact(true, limited) }
  }
  const a = tu == null ? null : tdInt(tu)
  const b = den == null ? latest : tdInt(den)
  if ((tu != null && !a) || !b) throw apiError(400, { message: BAD_POLICY })
  if (latest === 1 && tu == null) throw apiError(400, { message: ONE_VERSION })
  const from = a ?? b - 1
  if (from >= b) throw apiError(400, { message: BAD_POLICY })
  if (b > latest || from < 1) throw apiError(404, { message: NO_VERSION })
  return { key, name: PROCESS_NAME[key], truoc: { loai: 'phien-ban', phienBan: from }, sau: { loai: 'phien-ban', phienBan: b }, ...tdImpact(false, limited) }
}
const TD_DESIGNED = [['bat-dau', 'tpReview'], ['bat-dau', 'bgdReview'], ['tpReview', 'supplement'], ['tpReview', 'bgdReview'], ['tpReview', 'ket-thuc'], ['bgdReview', 'supplement'], ['bgdReview', 'bgdReview'], ['bgdReview', 'ket-thuc'], ['supplement', 'tpReview'], ['supplement', 'bgdReview']]
const TD_TAKEN: Record<string, number> = { 'bat-dau>tpReview': 4, 'bat-dau>bgdReview': 1, 'tpReview>bgdReview': 2, 'tpReview>supplement': 1, 'tpReview>ket-thuc': 1, 'supplement>tpReview': 1, 'bgdReview>ket-thuc': 3, 'bgdReview>tpReview': 1 }
export const thayDoiPaths = (who: string, key: string, phienBan?: string | number | null, { limited }: { limited?: boolean } = {}) => {
  tdMust(who, key)
  const latest = TD_VERSIONS[key]
  const v = phienBan == null ? latest : tdInt(phienBan)
  if (!v) throw apiError(400, { message: BAD_POLICY })
  if (v > latest) throw apiError(404, { message: NO_VERSION })
  const used = v === 1 && key === 'mua-sam'
  const edge = ([tu, den]: [string, string], so: number) => ({ tu, den, tuTen: tdNames[tu], denTen: tdNames[den], so })
  const taken = used ? Object.entries(TD_TAKEN).map(([k, so]) => { const [tu, den] = k.split('>'); return { ...edge([tu, den], so), thietKe: TD_DESIGNED.some(([x, y]) => x === tu && y === den) } }).sort((p, q) => q.so - p.so || p.tu.localeCompare(q.tu) || p.den.localeCompare(q.den)) : []
  return {
    key, name: PROCESS_NAME[key], phienBan: v,
    soHoSo: used ? 5 : 0, soXong: used ? 3 : 0, dangMo: used ? 1 : 0, daRut: used ? 1 : 0, daHuy: 0, canh: taken,
    chuaDi: TD_DESIGNED.filter(([x, y]) => !TD_TAKEN[`${x}>${y}`] || !used).map(([x, y]) => ({ tu: x, den: y, tuTen: tdNames[x], denTen: tdNames[y] })),
    lapLai: used ? [{ buoc: 'tpReview', ten: tdNames.tpReview, soHoSo: 1 }] : [],
    thoiGian: used ? [{ buoc: 'tpReview', ten: tdNames.tpReview, so: 6, gioTrungBinh: 4.5, dangCho: 2, choLauNhat: 150 }, { buoc: 'bgdReview', ten: tdNames.bgdReview, so: 5, gioTrungBinh: 22, dangCho: 0, choLauNhat: null }, { buoc: 'supplement', ten: tdNames.supplement, so: 1, gioTrungBinh: 9.5, dangCho: 0, choLauNhat: null }] : [],
    limited: !!limited,
  }
}

// POST /api/tro-ly/suy-luan: the live reading of "Mua 5 laptop cho phòng Marketing khoảng 80 triệu", step by step, then the answer.
export const suyLuanBuoc = () => [
  { ma: 'hieu', loai: 'hieu', trangThai: 'dang', nhan: 'Đọc câu hỏi' },
  { ma: 'hieu', loai: 'hieu', trangThai: 'xong', nhan: 'Bạn định chi tiền: kiểm tra trước khi gửi', chiTiet: 'laptop · 80.000.000 đ · Phòng Marketing',
    nut: [{ key: 'Unit:mkt', kind: 'Unit', nhan: 'Phòng Marketing' }] },
  { ma: 'buoc-1', loai: 'ngan_sach', trangThai: 'dang', nhan: 'Ngân sách của Phòng Marketing' },
  { ma: 'buoc-2', loai: 'tim_ho_so', trangThai: 'dang', nhan: 'Các lần chi "laptop" đã hoàn thành' },
  { ma: 'buoc-3', loai: 'ly_do', trangThai: 'dang', nhan: 'Vì sao đề nghị loại này hay bị trả' },
  { ma: 'buoc-1', loai: 'ngan_sach', trangThai: 'xong', nhan: 'Ngân sách của Phòng Marketing', chiTiet: '1 kết quả', nut: [{ key: 'Budget:mkt:2026', kind: 'Budget', nhan: 'Ngân sách Marketing 2026' }] },
  { ma: 'buoc-2', loai: 'tim_ho_so', trangThai: 'xong', nhan: 'Các lần chi "laptop" đã hoàn thành', chiTiet: '3 kết quả', nut: [
    { key: 'Request:pi:lt-1', kind: 'Request', nhan: 'Laptop cho nhóm thiết kế' }, { key: 'Request:pi:lt-2', kind: 'Request', nhan: 'Laptop nhân viên mới' },
    { key: 'Request:pi:lt-3', kind: 'Request', nhan: 'Thay laptop hỏng' }] },
  { ma: 'buoc-3', loai: 'ly_do', trangThai: 'xong', nhan: 'Vì sao đề nghị loại này hay bị trả', chiTiet: '4 kết quả', nut: [{ key: 'ly-do:1', kind: 'TongHop', nhan: 'Thiếu báo giá so sánh' }] },
  { ma: 'viet', loai: 'viet', trangThai: 'dang', nhan: 'Viết câu trả lời' },
  { ma: 'viet', loai: 'viet', trangThai: 'xong', nhan: 'Đã đối chiếu mọi con số với dữ liệu' },
  { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'dang', nhan: 'Soạn sẵn đề nghị' },
  { ma: 'de-nghi', loai: 'de-nghi', trangThai: 'xong', nhan: 'Soạn sẵn đề nghị', chiTiet: 'Đề nghị khác gửi Phòng Hành chính - Tổng hợp', nut: [
    { key: 'Process:de-nghi-khac', kind: 'Process', nhan: 'Đề nghị khác' }, { key: 'Clause:quy-che-chi#Điều 5', kind: 'Clause', nhan: 'Điều 5: Thẩm quyền duyệt chi' }] },
]
export const suyLuanKetQua = () => ({
  answer: { text: 'Gửi được, nhưng giá cao hơn 13% so với 3 lần mua laptop trước (thường gặp 71 tr). Sau khoản này Phòng Marketing dùng 72% ngân sách năm; Trưởng phòng duyệt được vì dưới 100 tr. Đề nghị loại này hay bị trả vì thiếu báo giá so sánh, nên kèm sẵn.', by: 'ai' },
  citations: [
    { key: 'Budget:mkt:2026', kind: 'Budget', kindLabel: 'Ngân sách', label: 'Ngân sách Phòng Marketing 2026', line: 'Hạn mức 600.000.000 đ', open: true },
    { key: 'Request:pi:lt-1', kind: 'Request', kindLabel: 'Đề nghị', label: 'Laptop cho nhóm thiết kế', line: 'Đã duyệt, 71.000.000 đ', open: true },
  ],
  steps: [
    { tool: 'ngan_sach', label: 'Ngân sách của Phòng Marketing', count: 1 },
    { tool: 'tim_ho_so', label: 'Các lần chi "laptop" đã hoàn thành', count: 3 },
    { tool: 'ly_do', label: 'Vì sao đề nghị loại này hay bị trả', count: 4 },
  ],
  search: 'semantic',
  chi: { moTa: 'laptop', soTien: 80000000, donVi: 'mkt', loaiChi: null, donViTen: 'Phòng Marketing', loaiChiTen: null, goiY: {
    muc: 'luu-y', ketLuan: 'Gửi được, nhưng xem lại giá',
    chips: [
      { ma: 'gia', muc: 'luu-y', nhan: 'Giá cao hơn mức thường gặp 13%', canCu: [{ fact: 'giá thường gặp 71 tr, theo 3 khoản cùng loại đã hoàn thành' }] },
      { ma: 'ngan-sach', muc: 'luu-y', nhan: 'Ngân sách 72% sau khoản này', canCu: [{ fact: 'hạn mức 600 tr, đã duyệt 300 tr, đang chờ 50 tr' }] },
      { ma: 'ly-do', muc: 'luu-y', nhan: 'Hay bị trả vì: Thiếu báo giá so sánh', canCu: [{ fact: '4 đề nghị cùng loại' }] },
      { ma: 'tham-quyen', muc: 'ok', nhan: 'Trưởng phòng duyệt (≤ 100 tr)', canCu: [] },
    ],
    nganSach: { han: 600000000, daDung: 300000000, khoanNay: 80000000, con: 220000000, dangCho: 50000000 },
    gia: { diem: [69000000, 71000000, 72000000], trungVi: 71000000, khoanNay: 80000000, chenh: 0.127 },
  } },
  cach: 'ai',
  rieng: true,
  deNghi: { processId: 'de-nghi-khac:1:4', key: 'de-nghi-khac', name: 'Đề nghị khác gửi Phòng Hành chính - Tổng hợp',
    values: { title: 'Mua 5 laptop cho phòng Marketing, khoảng 80.000.000 đ', note: 'Kèm báo giá của ít nhất 3 nhà cung cấp' },
    muc: [{ id: 'title', ten: 'Nội dung đề nghị', giaTri: 'Mua 5 laptop cho phòng Marketing, khoảng 80.000.000 đ' }, { id: 'note', ten: 'Thuyết minh', giaTri: 'Kèm báo giá của ít nhất 3 nhà cung cấp' }],
    conThieu: [], buocDuyet: ['Phòng Hành chính - Tổng hợp duyệt'],
    dieu: [{ ma: 'quy-che-chi', ref: 'Điều 5', tieuDe: 'Thẩm quyền duyệt chi' }], boi: 'ai' },
})

// GET /api/admin/lien-thong/nguon: two active vendor sources (only one is master), a waiting one and a CSV link; one budget unit is off.
export const lienThongNguon = () => {
  const reg = (view: string, nhan: string, extra: { khoa?: string | null; khai_niem: Record<string, string>; goc?: string[]; trang_thai: string; returned?: unknown }) =>
    ({ view, nhan, phong_ban: 'Phòng Tài chính', thuc_the: 'Vendor', khoa: null as string | null, don_vi: 'TC', ca_nhan: false, goc: [] as string[], ...extra })
  const sources = [
    reg('ncc_hop_dong', 'Hợp đồng nhà cung cấp', { khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode' }, goc: ['Vendor.taxCode'], trang_thai: 'hoat-dong' }),
    reg('ncc_thanh_toan', 'Thanh toán nhà cung cấp', { khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode', stk: 'Vendor.bankAccount' }, trang_thai: 'hoat-dong' }),
    reg('ncc_moi', 'Nhà cung cấp mới', { khoa: 'mst', khai_niem: { mst: 'Vendor.taxCode' }, trang_thai: 'cho-xac-nhan', returned: null }),
    reg('ngoai_ncc_sheet', 'Nhà cung cấp trên bảng tính', { khoa: 'mst', khai_niem: { stk: 'Vendor.bankAccount' }, trang_thai: 'hoat-dong' }),
  ]
  const links = [{ slug: 'ncc_sheet', view: 'ngoai_ncc_sheet', ten: 'Nhà cung cấp trên bảng tính', phong_ban: 'Phòng Tài chính', url: 'https://example.org/ncc.csv', coToken: false, docLuc: '2026-11-10T01:00:00Z', soDong: 42, loi: null, loiLuc: null }]
  const catalog = sources.map((s) => ({ view: s.view, nhan: s.nhan, cot: { mst: { nhan: 'Mã số thuế' }, stk: { nhan: 'Số tài khoản' } } }))
  const processes = [{ key: 'thanh-toan-ncc', name: 'Thanh toán nhà cung cấp', lookups: ['ncc_thanh_toan'] }]
  const units = [{ ma_dv: 'TC', ten: 'Phòng Tài chính' }, { ma_dv: 'DT', ten: 'Phòng Đào tạo' }]
  return {
    sources,
    candidates: [{ view: 'tai_san', nhan: 'Tài sản', phong_ban: 'Phòng Hành chính', ca_nhan: false, columns: [{ name: 'ma', label: 'Mã tài sản', kieu: 'text' }, { name: 'ten', label: 'Tên tài sản', kieu: 'text' }] }],
    units: units.map((u) => ({ code: u.ma_dv, name: u.ten, coTruong: true })),
    links,
    concepts: { Vendor: { label: 'Nhà cung cấp', concepts: [{ value: 'Vendor.taxCode', label: 'Mã số thuế' }, { value: 'Vendor.bankAccount', label: 'Số tài khoản' }] } },
    tuDien: {
      khaiNiem: khaiNiemOf({ registry: sources, catalog, links, processes }),
      nganSach: soSanhNganSach([{ don_vi: 'TC', da_duyet: 5000000 }, { don_vi: 'DT', da_duyet: 2000000 }], [{ don_vi: 'TC', da_duyet: 5000000 }, { don_vi: 'DT', da_duyet: 1500000 }], units),
      dongBoLuc: '2026-11-10T02:30:00Z',
    },
  }
}

// --- Plugins (admin page "Plugin"): the rows of GET /api/admin/plugins, in the shape of server/plugins/routes.ts. ---
export type MockPluginItem = {
  id: string; version: string; enabled: boolean; installed_by: string; updated_at: string; manifest: PluginManifest;
  usedBy: { key: string; name: string }[];
  runs: { id: number; plugin_id: string; version: string; job_id: string; outcome: string; port: string | null; message: string | null; at: string }[];
}
export const pluginMstCheck = (): MockPluginItem => ({
  id: 'mst-check', version: '1.0.0', enabled: true, installed_by: 'admin', updated_at: new Date(Date.now() - 86_400_000).toISOString(),
  manifest: {
    schema: 1, id: 'mst-check', version: '1.0.0', license: 'Apache-2.0', title: 'Kiểm tra mã số thuế', description: 'Kiểm chữ số kiểm tra của mã số thuế doanh nghiệp',
    config: [], reads: [{ id: 'taxCode', label: 'Mã số thuế', type: 'string' }], writes: [{ id: 'normalized', label: 'Mã số thuế đã chuẩn hoá', type: 'string' }],
    ports: [{ id: 'valid', label: 'Hợp lệ' }, { id: 'invalid', label: 'Không hợp lệ' }], tryResult: { port: 'valid', writes: { normalized: '0101234567' } }, egress: [],
  },
  usedBy: [{ key: 'kiem-tra-doanh-nghiep', name: 'Kiểm tra doanh nghiệp' }],
  runs: [{ id: 2, plugin_id: 'mst-check', version: '1.0.0', job_id: 'j2', outcome: 'done', port: 'valid', message: null, at: new Date(Date.now() - 3_600_000).toISOString() }],
})
export const pluginSecret = (): string => `mock-${'x7Kq2'.repeat(6)}`

// GET /api/thiet-bi (server/ot): a server room breaching its temperature with a request open, and a warehouse within
// its thresholds. The history ends now, one reading every 5 s; ?empty=1 is the install with no simulator.
export function thietBi(empty = false) {
  if (empty) return { coSoLieu: false, thietBi: [
    { id: 'phong-may-chu', ten: 'Phòng máy chủ', viTri: 'Tầng 3, trụ sở chính', donVi: 'Phòng Kế toán', chiSo: [] },
    { id: 'kho-hang', ten: 'Kho hàng trung tâm', viTri: 'Khu B, kho Bình Dương', donVi: 'Kho vận', chiSo: [] }] }
  const now = Date.now()
  const at = (i: number, n: number) => new Date(now - (n - 1 - i) * 5000).toISOString()
  const series = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => ({ luc: at(i, n), giaTri: Math.round(f(i) * 10) / 10 }))
  const metric = (chiSo: string, ten: string, donVi: string, toiThieu: number | null, toiDa: number | null, lichSu: { luc: string; giaTri: number }[], suCo: unknown = null) => {
    const last = lichSu.at(-1)!
    return { chiSo, ten, donVi, toiThieu, toiDa, giaTri: last.giaTri, luc: last.luc, lichSu, suCo,
      vuot: (toiDa != null && last.giaTri > toiDa) || (toiThieu != null && last.giaTri < toiThieu) }
  }
  return { coSoLieu: true, thietBi: [
    { id: 'kho-hang', ten: 'Kho hàng trung tâm', viTri: 'Khu B, kho Bình Dương', donVi: 'Kho vận', chiSo: [
      metric('do-am', 'Độ ẩm', '%', null, 80, series(60, (i) => 68 + 5 * Math.sin(i / 9)), { mo: false, pid: requests()[1].process_instance_id, tieuDe: 'Mua máy hút ẩm cho Kho hàng trung tâm: độ ẩm 84,2 % vượt ngưỡng ≤ 80 %', taoLuc: new Date(now - 26 * 3600_000).toISOString(), loi: null, href: null }),
      metric('nhiet-do', 'Nhiệt độ', '°C', null, 35, series(60, (i) => 30 + 2 * Math.sin(i / 14))),
    ] },
    { id: 'phong-may-chu', ten: 'Phòng máy chủ', viTri: 'Tầng 3, trụ sở chính', donVi: 'Phòng Kế toán', chiSo: [
      metric('cong-suat', 'Công suất điện', 'kW', null, 6, series(60, (i) => 4 + 0.4 * Math.sin(i / 7))),
      metric('do-am', 'Độ ẩm', '%', 30, 70, series(60, (i) => 50 + 5 * Math.sin(i / 11))),
      metric('nhiet-do', 'Nhiệt độ', '°C', 18, 27, series(60, (i) => (i < 48 ? 23.5 + Math.sin(i / 6) : 27.4 + (i - 48) * 0.2)),
        { mo: true, pid: requests()[0].process_instance_id, tieuDe: 'Sửa điều hòa Phòng máy chủ: nhiệt độ 29,6 °C vượt ngưỡng 18–27 °C', taoLuc: new Date(now - 40_000).toISOString(), loi: null, href: `#/de-nghi/${requests()[0].process_instance_id}` }),
    ] },
  ] }
}
