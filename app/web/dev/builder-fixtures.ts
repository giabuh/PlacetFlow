// SPDX-License-Identifier: Apache-2.0
// The mock's builder routes (catalog, suggest) and the sample processes the canvas opens, one of each shape: the commonest company shape, one with
// routing, an escalation and a ledger, and one view-only. Listed only for the administration page and the canvas, so the overview's figures do not change.
import { normalizeSpec } from '../../server/builder/spec-normalize.ts'
import type { CatalogPlugin, ProcessSpec, SpecApproval, SpecDecision } from '../../server/builder/types.ts'
import type { PluginManifest } from '../../server/plugins/types.ts'
import type { FlowGraphJson, FlowGraphJsonEdge, FlowGraphJsonNode } from '../../server/workflow/types.ts'
import { SOURCES } from '../../test/support/test-sources.ts'
import { wayOf, type SentenceCtx } from '../../server/canvas/sentences.ts'
import type { CanvasGraph } from '../../server/canvas/types.ts'
import { wordsFrom } from '../../server/org/terms.ts'
import { apiError, type ApiError } from '../src/core/api-error.ts'
import { adminProcess, adminProcesses, manages, roles } from './fixtures.ts'
import { catalogOperations } from '../../server/plugins/operations.ts'
import TRAINING from '../../server/plugins/__tests__/fixtures/training-tools.json' with { type: 'json' }
import MST_CHECK from '../../server/plugins/__tests__/fixtures/mst-check.json' with { type: 'json' }
import XAC_NHAN from '../../processes/specs/xac-nhan-sinh-vien.json' with { type: 'json' }
import DE_CUONG from '../../processes/specs/duyet-de-cuong.json' with { type: 'json' }
import TO_TRINH from '../../processes/specs/duyet-to-trinh.json' with { type: 'json' }

const DECISIONS: SpecDecision[] = ['duyet', 'tu-choi', 'bo-sung']
const COMPANY: ProcessSpec = { specVersion: 1, key: 'de-nghi-mua-sam', name: 'Đề nghị mua sắm', description: 'Nhân viên đề nghị mua sắm, trưởng đơn vị duyệt.', department: 'Hành chính', nextFieldNo: 2, nextStepNo: 3, managers: ['ctsv'], starterGroups: ['nhan-vien'],
  fields: [{ id: 'title', name: 'Nội dung cần mua', type: 'string', required: true }], lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }],
  rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không tìm thấy thông tin của người gửi' }],
  approvals: [{ id: 'buoc1Review', name: 'Trưởng đơn vị duyệt', groupFrom: 'cb_nhom_truong_don_vi', decisions: DECISIONS, onlyIf: { var: 'cb_found', value: true }, escalateIf: { var: 'cb_found', value: false } }, { id: 'buoc2Review', name: 'Ban Giám đốc duyệt', group: ['ban-giam-doc'], decisions: DECISIONS }],
  document: { template: 'phieu-phe-duyet' } }
const LEDGER: ProcessSpec = { specVersion: 1, key: 'de-nghi-chi-phi', name: 'Đề nghị chi phí', description: 'Có định mức và chuyển cấp theo số tiền.', department: 'Tài chính', nextFieldNo: 3, nextStepNo: 3, managers: ['ctsv'], starterGroups: ['nhan-vien'],
  fields: [{ id: 'title', name: 'Nội dung chi', type: 'string', required: true }, { id: 'muc2', name: 'Số tiền', type: 'long', required: true }],
  lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }, { name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' }],
  rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không tìm thấy thông tin của người gửi' }, { when: [{ var: 'dm_found', op: '==', value: false }], reason: 'Chưa có định mức năm nay' }],
  routing: { cases: [{ when: [{ var: 'cb_found', op: '==', value: false }], value: 'cap-cao', reason: 'Không xác định được nơi gửi' }, { when: [{ var: 'dm_found', op: '==', value: false }], value: 'cap-cao', reason: 'Chưa có định mức năm nay' }, { when: [{ var: 'dm_con_lai', op: '<', ref: 'muc2' }], value: 'cap-cao', reason: 'Vượt định mức còn lại' }], default: 'thuong' },
  approvals: [{ id: 'buoc1Review', name: 'Người phụ trách trực tiếp của nơi gửi xem xét nội dung, số tiền và chứng từ đi kèm trước khi chuyển', groupFrom: 'cb_nhom_truong_don_vi', decisions: DECISIONS, onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cap-cao' } }, { id: 'buoc2Review', name: 'Ban Giám đốc duyệt', group: ['ban-giam-doc'], decisions: DECISIONS }],
  document: { template: 'phieu-phe-duyet', ledger: { amount: 'muc2', unit: 'cb_don_vi' } } }
const SPECS: Record<string, ProcessSpec> = Object.fromEntries([COMPANY, LEDGER, XAC_NHAN as ProcessSpec, DE_CUONG as ProcessSpec, TO_TRINH as ProcessSpec].map((spec) => [spec.key, spec]))
const VIEW_ONLY_KEY = 'de-nghi-chung'
const OTHER_GROUP = 'Quy trình này do nhóm khác quản lý'
type AdminHealth = { deadLetters: number; oldestReviewDays: number | null } | null
// The line of the list, by the server's own sentences.
export const sentenceCtx = (): SentenceCtx => ({ roles: roles(), sources: SOURCES as unknown as SentenceCtx['sources'], words: wordsFrom(null) })
export const wayIn = (graph: CanvasGraph) => wayOf(graph, sentenceCtx())
const SENDS = 'Sinh viên gửi → Phòng Công tác sinh viên duyệt'
export const stoppedKeys = new Set<string>()
const row = (key: string, name: string, hasSpec: boolean, health: AdminHealth) => ({ way: 'Nhân viên gửi → Trưởng đơn vị của người gửi duyệt → Ban Giám đốc duyệt', stopped: stoppedKeys.has(key), key, name, version: 4, deployedAt: new Date(Date.now() - 864e5).toISOString(), running: 3, managers: ['ctsv'], hasSpec, health })

// The enabled plugins, picked as server/builder/catalog.ts picks them.
export const pluginManifests = [MST_CHECK, TRAINING] as PluginManifest[]
const plugins = (): CatalogPlugin[] => pluginManifests.flatMap(catalogOperations)
export const catalog = () => ({ plugins: plugins(), sources: Object.values(SOURCES), roles: roles().filter((r) => r.ma !== 'admin'), templates: [{ code: 'phieu-xac-nhan-chung', label: 'Phiếu xác nhận', title: 'PHIẾU XÁC NHẬN' }, { code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt', title: 'PHIẾU PHÊ DUYỆT' }] })

// A bundled process has its own version and count; the two below stand for processes made in the designer.
const facts = (key: string) => ({ version: adminProcess(key)?.version ?? 4, running: adminProcess(key)?.running ?? 3 })

export function specAnswer(key: string) {
  if (SPECS[key]) return { spec: SPECS[key] as ProcessSpec | null, viewOnlyReason: null as string | null, ...facts(key), graph: graphOf(SPECS[key]) }
  if (key !== VIEW_ONLY_KEY) return null
  return { spec: null as ProcessSpec | null, viewOnlyReason: 'Tệp này được viết tay, nên chỉ xem được sơ đồ.' as string | null, ...facts(key), graph: graphOf({ ...COMPANY, rules: [] }) }
}

const isKnown = (key: string): boolean => !!(SPECS[key] || adminProcess(key) || key === VIEW_ONLY_KEY)
const managersOf = (key: string): string[] => adminProcess(key)?.managers ?? ['ctsv']
const refusal = (status: number, message: string, extra: Record<string, unknown> = {}): ApiError => apiError(status, { message, ...extra })

// As GET …/spec/:key: an unknown key is a 404, a process of another group a 403.
export function specRefusal(key: string, who: string): ApiError | null {
  if (!isKnown(key)) return refusal(404, 'Không tìm thấy quy trình')
  return manages(who, managersOf(key)) ? null : refusal(403, OTHER_GROUP)
}

// What an upload answers when its embedded spec does not rebuild to the same file (?stripped=1 in the mock).
export const STRIPPED = 'Tệp BPMN khác với quy trình dựng từ bản thiết kế'
export const conflictBody = (version: number | null) => ({ message: version === null ? 'Quy trình đã bị xóa khỏi nền tảng' : `Quy trình đã có phiên bản ${version} mới hơn bản bạn đang sửa`, version })
export const adminRows = (who: string) => [
  ...adminProcesses(who).map((p) => ({ ...p, way: SENDS, stopped: stoppedKeys.has(p.key), hasSpec: true, health: { deadLetters: 0, oldestReviewDays: null } as AdminHealth })),
  ...(manages(who, ['ctsv']) ? [{ ...row(COMPANY.key, COMPANY.name, true, { deadLetters: 0, oldestReviewDays: 1 }), refusals: ['Bước "Trưởng phòng duyệt" có nhiều đường ra có thể đi cùng lúc: hãy nối tới một chia trường hợp rồi mới chia đường'], fixIn: 'file' as const }, { ...row(LEDGER.key, LEDGER.name, true, { deadLetters: 2, oldestReviewDays: 5 }), refusals: ['Đường "Hết giờ" của bước "Trưởng phòng duyệt" dẫn tới bước "Cấp văn bản" khi chưa ai duyệt: hãy nối đường này tới một bước duyệt khác hoặc tới kết quả không được duyệt'] }, row('de-nghi-chung', 'Đề nghị chung', false, null)] : []),
]

// The wire graph (graphJson in server/workflow/progress.ts) as a chain; the mock has no BPMN to read one from.
function graphOf(spec: ProcessSpec): FlowGraphJson {
  const nodes: FlowGraphJsonNode[] = []
  const edges: FlowGraphJsonEdge[] = []
  const node = (id: string, kind: string, name: string, flags: Partial<FlowGraphJsonNode> = {}) => nodes.push({ id, kind, name, review: false, supplement: false, issue: false, ...flags })
  const edge = (from: string, to: string, label?: string) => edges.push({ from, to, ...(label && { label }) })
  const reviewId = (a: SpecApproval, i: number): string => a.id ?? `buoc${i + 1}Review`
  const entry = (i: number): string => (i === spec.approvals.length ? 'issue' : spec.approvals[i].onlyIf ? `gw${i}` : reviewId(spec.approvals[i], i))
  node('start', 'startEvent', '')
  const services = [spec.lookups.length && ['lookup', 'Tra cứu dữ liệu'], spec.rules.length && ['rule', 'Kiểm tra điều kiện'], spec.routing && ['route', 'Xác định cấp duyệt'], ['screen', 'AI đọc trước']].filter(Boolean) as [string, string][]
  let last = 'start'
  for (const [id, name] of services) {
    node(id, 'serviceTask', name)
    edge(last, id)
    last = id
  }
  node('screenTimeout', 'boundaryEvent', '', { attachedTo: 'screen', duration: 'PT2M' })
  edge('screen', 'screenTimeout')
  edge('screenTimeout', entry(0))
  edge('screen', entry(0))
  spec.approvals.forEach((a, i) => {
    if (a.onlyIf) {
      node(`gw${i}`, 'exclusiveGateway', '')
      edge(`gw${i}`, reviewId(a, i))
      edge(`gw${i}`, entry(i + 1))
    }
    node(reviewId(a, i), 'userTask', a.name, { review: true })
    edge(reviewId(a, i), 'end-rejected', 'Từ chối')
    edge(reviewId(a, i), entry(i + 1))
  })
  node('issue', 'serviceTask', spec.document?.stepName ?? 'Cấp văn bản', { issue: true })
  edge('issue', 'end-approved', 'Đã cấp')
  node('end-approved', 'endEvent', 'Hoàn tất')
  node('end-rejected', 'endEvent', 'Từ chối')
  return { start: 'start', nodes, edges }
}

// The assistant's three answers. Normalized as the BFF's: a parity test compares shapes.
const SUGGEST_NOTES: Record<number, { step: number; kind: string; code: string; params: Record<string, string> }[]> = { 1: [{ step: 1, kind: 'check', code: 'description_used', params: {} }], 2: [{ step: 3, kind: 'check', code: 'source_personal', params: { label: 'Hồ sơ nhân viên' } }], 3: [{ step: 5, kind: 'fill', code: 'approver_missing', params: { name: 'Bước cuối', unmatched: 'trưởng ca' } }] }
const PART1 = { name: 'Đề nghị mua thiết bị', description: 'Đề nghị mua thiết bị kèm số tiền', department: '', fields: [{ name: 'Nội dung', type: 'string', required: true }, { name: 'Số tiền', type: 'long', required: true }] }
const PART2 = { ...PART1, lookups: [{ view: 'can_bo', column: 'ma_cb', from: 'initiator' }], rules: [{ when: [{ var: 'muc1', op: '>', value: 20000000 }], reason: 'Trên 20 triệu' }] }
const PART3 = { ...PART2, approvals: [{ name: 'Bước cuối', group: [], decisions: ['duyet', 'tu-choi', 'bo-sung'] }], document: { template: 'phieu-phe-duyet' } }
export function suggestAnswer(part: number) {
  const spec = normalizeSpec({ document: { template: '' }, ...[PART1, PART2, PART3][part - 1] })
  return { part, status: 'ok', spec, notes: SUGGEST_NOTES[part], ...(part === 3 && { aiCriteria: ['Số tiền cao bất thường so với nội dung'] }), openErrors: 2 }
}
// What the parity test's stub model answers, by the tool's description.
export const suggestArgs = (description: string) => (description.startsWith('Đề xuất tên') ? PART1 : description.startsWith('Đề xuất nguồn')
  ? { lookups: [{ view: 'can_bo', from: 'initiator' }], rules: [{ when: [{ var: 'muc1', op: '>', value: 20000000 }], reason: 'Trên 20 triệu' }] }
  : { approvals: [{ name: 'Bước cuối', group: ['khong-co'], unmatched: 'trưởng ca' }], template: 'phieu-phe-duyet', ai_criteria: ['Số tiền cao bất thường so với nội dung'] })
