// SPDX-License-Identifier: Apache-2.0
// ?mua=1: a purchase, a payment and an advance of the sample enterprise, for whoever is signed in. Their suppliers are found by name as the server
// finds them (server/sources/suppliers.ts). ?mua=hong: the list of suppliers does not load. An amount above 50 million goes past the head
// of the unit, above 90 million it is more than is left of the budget; "ngân sách" in the title fails a rule about data the sender does not enter.
import { requestGuidance, validateDraft } from '../../server/requests/assistance.ts'
import type { PreflightResponse, ProcessCatalogField, ProcessCatalogItem, RequestListItem, RequestTimelineResponse, SuppliersResponse } from '../../server/requests/types.ts'
import { findSuppliers } from '../../server/sources/suppliers.ts'
import { WITHDRAWN } from '../../server/workflow/progress.ts'
import type { DescribedField } from '../../server/workflow/types.ts'
import { describe } from '../../server/workflow/forms.ts'
import { apiError } from '../src/core/api-error.ts'

const field = (id: string, name: string, over: Partial<ProcessCatalogField> = {}) => ({ id, name, type: 'string', required: false, readable: true, writable: true, ...over }) as ProcessCatalogField
const KINDS = [['phan-mem', 'Phần mềm, bản quyền'], ['thiet-bi', 'Thiết bị'], ['van-phong-pham', 'Văn phòng phẩm'], ['quang-cao', 'Quảng cáo']].map(([id, name]) => ({ id: id!, name: name! }))
const common = [field('loaiChi', 'Loại chi', { type: 'enum', required: true, enumValues: KINDS }), field('soTien', 'Số tiền (đồng)', { type: 'long', required: true })]
const process = (key: string, name: string, description: string, fields: ProcessCatalogField[]): ProcessCatalogItem => ({ id: key + ':1:1', key, name, description, fields, department: 'Phòng Kế toán', starters: [], document: 'Phiếu phê duyệt', congKhai: null,
  steps: [{ id: 'tpReview', name: 'Trưởng phòng duyệt', state: 'maybe', who: 'Trưởng đơn vị của bạn', review: true }, { id: 'bgdReview', name: 'Ban Giám đốc duyệt', state: 'maybe', who: 'Ban Giám đốc', review: true, when: 'khi vượt phần ngân sách còn lại của đơn vị hoặc vượt ngưỡng Trưởng phòng được duyệt' }, { id: 'issue', name: 'Cấp phiếu phê duyệt', state: 'next' }] })
const PROCESSES = [
  process('mua-sam', 'Đề nghị mua sắm', 'Nhân viên đề nghị mua hàng hóa, dịch vụ. Cấp duyệt theo ngưỡng và ngân sách còn lại của đơn vị; phiếu phê duyệt có mã QR.', [
    field('title', 'Nội dung đề nghị', { required: true }), ...common, field('mstNcc', 'Nhà cung cấp (mã số thuế)', { supplier: { department: 'Phòng Mua hàng', nameField: 'tenNcc' } }),
    field('tenNcc', 'Tên nhà cung cấp'), field('note', 'Thuyết minh'), field('attachment', 'Báo giá')]),
  process('thanh-toan', 'Đề nghị thanh toán', 'Thanh toán cho nhà cung cấp theo hóa đơn; cấp duyệt theo ngưỡng và ngân sách còn lại của đơn vị.', [
    field('title', 'Nội dung thanh toán', { required: true }), ...common, field('mstNcc', 'Bên nhận tiền (mã số thuế)', { required: true, supplier: { department: 'Phòng Mua hàng' } }),
    field('soHoaDon', 'Số hóa đơn', { required: true }), field('attachment', 'Hóa đơn')]),
  process('tam-ung', 'Đề nghị tạm ứng', 'Nhân viên đề nghị tạm ứng cho công việc; khoản tạm ứng tính vào ngân sách của đơn vị.', [
    field('title', 'Mục đích tạm ứng', { required: true }), field('soTien', 'Số tiền (đồng)', { type: 'long', required: true }),
    field('hanHoanUng', 'Ngày dự kiến hoàn ứng', { type: 'date', required: true, notPast: true, hint: 'Ngày bạn nộp hóa đơn và trả lại tiền thừa.' }), field('note', 'Thuyết minh'), field('attachment', 'Giấy tờ kèm theo', { hint: 'Ví dụ giấy mời, báo giá, kế hoạch công tác.' })]),
]
// The first of data/doanh-nghiep/seed.mts VENDORS, which the browser cannot read, and a name that needs two lines on a phone.
const VENDORS = ([['9900100001', 'Công ty TNHH Phần mềm Vân Khê (mẫu)'], ['9900100002', 'Công ty TNHH Văn phòng phẩm Bình Minh (mẫu)'], ['9900100003', 'Công ty CP Thiết bị An Phát (mẫu)'], ['9900100004', 'Công ty TNHH Quảng cáo Ánh Dương (mẫu)'],
  ['9900100005', 'Công ty TNHH Vận tải Hòa Bình (mẫu)'], ['9900100008', 'Công ty TNHH Văn phòng phẩm Đại Phát (mẫu)'], ['9900100017', 'Công ty TNHH Thiết bị Văn phòng Hải Âu (mẫu)'], ['9900100021', 'Công ty TNHH Một thành viên Thương mại Dịch vụ Kỹ thuật và Thiết bị Văn phòng Phẩm Miền Nam (mẫu)'],
  ...Array.from({ length: 9 }, (_, i) => ['99001001' + (10 + i), `Công ty TNHH Dịch vụ số ${i + 1} (mẫu)`])] as [string, string][]).map(([mst, ten]) => ({ mst, ten }))
// A supplier of a case by name, as the server gives it with the number behind it (?mua=1 also puts one on the approver's page).
export const named = (f: DescribedField): DescribedField => { const v = f.id === 'mstNcc' && VENDORS.find((x) => x.mst === f.value); return v ? { ...f, named: `${v.ten} (${v.mst})` } : f }
export const SUPPLIER = named({ id: 'mstNcc', name: 'Nhà cung cấp (mã số thuế)', value: '9900100021' })
const NOT_LISTED: Record<string, string> = { 'mua-sam': 'Nhà cung cấp chưa có trong danh sách của Phòng Mua hàng', 'thanh-toan': 'Bên nhận tiền chưa có trong danh sách nhà cung cấp của Phòng Mua hàng: cần đối chiếu số tài khoản trước khi trả' }
const BUDGET = 'Đơn vị chưa có định mức ngân sách năm nay'

export function purchaseMock(params: URLSearchParams, user: { preferred_username: string }) {
  const on = params.has('mua')
  const sent = new Map<string, { row: RequestListItem; p: ProcessCatalogItem; values: Record<string, unknown>; looks: number }>()
  // The head of a unit reads who decides instead (D55).
  const head = user.preferred_username.startsWith('tp.')
  const processes = !head ? PROCESSES : PROCESSES.map((p) => ({ ...p, steps: p.steps.map((s) => (s.id === 'tpReview' ? { ...s, who: 'Ban Giám đốc' } : s)) }))
  const byId = (id: unknown) => processes.find((p) => p.id === id)
  const high = (values: Record<string, unknown>) => Number(values.soTien) > 50_000_000
  return {
    processes: () => (on ? processes : []),
    requests: () => [...sent.values()].map((s) => s.row).reverse(),
    owns(route: string, body: unknown, query: string): boolean {
      return on && (route === '/requests/suppliers' ? !!byId(new URLSearchParams(query).get('processId')) : sent.has(route.split('/')[2] ?? '') || !!byId((body as { processId?: string } | undefined)?.processId))
    },
    async respond(route: string, body: unknown, query: string): Promise<unknown> {
      if (route === '/requests/suppliers') {
        if (params.get('mua') === 'hong') throw apiError(502, { message: 'Không đọc được danh sách nhà cung cấp' })
        return await findSuppliers(async () => VENDORS, '', { view: 'mh_ncc_mst', number: 'mst', name: 'ten', department: '' }, new URLSearchParams(query).get('q') ?? '') satisfies SuppliersResponse
      }
      const known = sent.get(route.split('/')[2] ?? '')
      if (known && route.endsWith('/withdraw')) {
        Object.assign(known.row, { status: 'Đã rút lại', done: true, running: false, waitingSince: null, guidance: requestGuidance({ endTime: new Date().toISOString(), deleteReason: WITHDRAWN }, { initiator: user.preferred_username }, null) })
        return { ok: true }
      }
      if (known) return timeline(known)
      const { processId, values } = body as { processId: string; values: Record<string, unknown> }, p = byId(processId)!
      if (route === '/agent/preflight') {
        const draft = validateDraft(p.fields, values), listed = !NOT_LISTED[p.key] || VENDORS.some((v) => v.mst === draft.values.mstNcc)
        const reasons = [...(/ngân sách/i.test(String(draft.values.title ?? '')) ? [BUDGET] : []), ...(listed ? [] : [NOT_LISTED[p.key]!])]
        return { missing: draft.missing, rule: draft.missing.length ? null : { ok: !reasons.length, reasons }, ai: null, verdict: reasons.length ? 'khong-du-dieu-kien' : 'hop-le', review: '', by: 'luat',
          nextSteps: reasons.includes(BUDGET) ? ['Điều kiện trong hồ sơ hiện chưa đạt. Hãy liên hệ đơn vị xử lý để kiểm tra hoặc làm rõ.'] : [], ...(!listed && { about: { [NOT_LISTED[p.key]!]: 'mstNcc' } }) } satisfies PreflightResponse
      }
      if (route !== '/requests') throw apiError(404, { message: 'Không có trong bản thử' })
      const { values: v } = validateDraft(p.fields, values, false), id = 'mua-' + (sent.size + 1)
      const row = { id: 900 + sent.size, owner: user.preferred_username, process_instance_id: id, process_key: p.key, title: String(v.title), created_at: new Date().toISOString() }
      sent.set(id, { p, values: v, looks: 0, row: { ...row, process: p.name, amount: Number(v.soTien) || null, status: 'Đề nghị đang được xử lý', done: false, running: true, comment: undefined, taskId: null, waitingSince: null, overdue: false, escalation: null, revisions: [], guidance: requestGuidance({}, { initiator: row.owner }, null) } as unknown as RequestListItem })
      return row
    },
  }
  // The first look finds the system at work, the second the person who decides.
  function timeline(s: { row: RequestListItem; p: ProcessCatalogItem; values: Record<string, unknown>; looks: number }): RequestTimelineResponse {
    const { row, p, values } = s, [first, board, issue] = p.steps, open = high(values) ? board! : first!
    if (!row.done && s.looks++) Object.assign(row, { status: open.name, running: false, waitingSince: row.created_at, guidance: requestGuidance({}, { initiator: row.owner }, { name: open.name }, undefined, { holder: high(values) ? { name: 'Ban Giám đốc' } : head ? { name: 'Ban Giám đốc', instead: 'Trưởng phòng Hành chính - Tổng hợp' } : { name: 'Trưởng phòng Hành chính - Tổng hợp' } }) })
    const later = { ...board!, state: 'maybe' as const, when: 'khi vượt phần ngân sách còn lại của đơn vị hoặc vượt ngưỡng Trưởng phòng được duyệt (50.000.000 đ)' }
    const steps = row.done ? [] : [...(row.running ? [{ ...first!, state: 'maybe' as const, ...(head && { when: 'thay bạn' }) }, later] : [{ ...open, state: 'current' as const }, ...(high(values) ? [] : [later])]), { ...issue!, state: 'next' as const, issue: true as const }]
    const text = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '').map(([id, v]) => [id, String(v)]))
    return { processInstanceId: row.process_instance_id, process: row.process ?? null, processKey: p.key, title: row.title ?? null, status: row.status, done: row.done, running: row.running, waitingSince: row.running ? null : row.created_at ?? null, overdue: false, taskId: null, documentId: null, paper: null,
      steps, progress: null, events: [{ at: row.created_at as string, text: 'Gửi đề nghị' }], seals: [], sent: describe(p.fields, Object.entries(text).map(([name, value]) => ({ name, value }))).map(named), guidance: row.guidance,
      passedOver: !row.done && !row.running && high(values) ? { steps: [first!.name], reason: Number(values.soTien) > 90_000_000 ? 'Vượt phần ngân sách còn lại của đơn vị' : 'Vượt ngưỡng Trưởng phòng được duyệt (50.000.000 đ)' } : null,
      resend: row.done ? { definition: p.id, fields: p.fields.map(({ id, name, type }) => ({ id, name: name!, type: type! })), values: text, again: [] } : null, canWithdraw: !row.done, asksMore: !row.done && !row.running }
  }
}
