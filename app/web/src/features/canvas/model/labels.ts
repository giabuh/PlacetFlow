// SPDX-License-Identifier: Apache-2.0
// The plain words a designer reads for every canvas identifier: data (variables), form fields, steps, groups, sources and
// columns, kinds, rows and branches. Never a raw id. Business words come from the org's terms through `ctx.words`, so a school
// that says "phụ huynh" for "người gửi" reads its own words.
// Two identical files: app/server/canvas/labels.ts and app/web/src/features/canvas/model/labels.ts (the production image has
// no web/ folder and web does not import from server/); web/src/features/canvas/__tests__/labels-copy.test.ts asserts they are
// byte-identical. So this file imports only ./output-values.ts (also identical in both).
//
// ctx = { sources, roles, words }
//   sources: map view → { nhan, cot: { col: { nhan, kieu } } } (web: sourceMap(catalog.sources))
//   roles:   array { ma, ten } of the org, or null when unknown
//   words:   { t(key), T(key) } giving the org word for a term key (hoSo, vanBan, nguoiGui, phongBan…), mid-sentence / capitalized

import { valueOfCell, valueLabel, isChoiceOutput, type OutputLike, type RoleLike } from './output-values.ts'

type TermKey = 'hoSo' | 'deNghi' | 'vanBan' | 'quyTrinh' | 'nguoiGui' | 'nguoiDuyet' | 'nguoiNhan' | 'donVi' | 'phongBan' | 'hopViec'
type WordsLike = { t: (key: TermKey) => string; T: (key: TermKey) => string }
type SourceColumnLike = { nhan?: string; kieu?: string }
type SourceLike = { view?: string; nhan?: string; cot?: Record<string, SourceColumnLike> }
type WordsCtx = { words: WordsLike }
type SourcesCtx = { sources?: Record<string, SourceLike> }
type RolesCtx = { roles?: RoleLike[] | null }
type LabelCtx = { sources?: Record<string, SourceLike>; roles?: RoleLike[] | null; words: WordsLike }
type FieldLike = { id: string; name?: string; type?: string; values?: { id: string; name: string }[] }
type LabelNode = {
  id: string
  kind: string
  name?: string
  props?: { fields?: FieldLike[]; [key: string]: unknown } | Record<string, unknown>
  parts?: { dmn?: { table?: string }; [key: string]: unknown }
}
type LabelTable = { key?: string; name?: string; hit?: string; role?: string; outputs?: OutputLike[] }
type LabelLookup = { name: string; view: string }
type LabelGraph = { nodes?: LabelNode[]; lookups?: LabelLookup[]; tables?: LabelTable[] }

export const UNNAMED_FIELD = 'Mục chưa đặt tên'
export const UNNAMED_COLUMN = 'Cột chưa đặt tên'
export const UNNAMED_OUTPUT = 'Kết quả chưa đặt tên'
export const UNNAMED_GROUP = 'Nhóm chưa đặt tên'
export const MISSING_SOURCE = 'Nguồn không còn trong hệ thống'
export const MISSING_TEMPLATE = 'Mẫu không còn trong hệ thống'
export const MISSING_STEP = 'Một bước không còn trong quy trình'
export const STALE = 'Dữ liệu cũ (không còn dùng được)'
// The outputs the builder writes without a label (the generated DMN files carry no label attribute).
export const OUTPUT_WORDS: Record<string, string> = { capDuyet: 'Cấp duyệt', lyDoChuyenCap: 'Lý do chuyển cấp', reason: 'Lý do' }
export const KIND_WORDS: Record<string, string> = { string: 'Chữ', number: 'Số', boolean: 'Đúng / Sai' }

const FIELD_KINDS = new Set(['start', 'staff', 'revise'])
const LOOKUP_CONFIG = /^lookup_\d+_(.+)$/
const HIDDEN_BRANCH = /^nhanh\d+$/
const t = (ctx: WordsCtx, key: TermKey): string => ctx.words.t(key)
const T = (ctx: WordsCtx, key: TermKey): string => ctx.words.T(key)

// Words for the variables the engine fills itself.
const SYSTEM_WORDS: Record<string, (c: WordsCtx) => string> = {
  initiator: (c) => T(c, 'nguoiGui'),
  quanLyNhom: (c) => `Nhóm quản lý ${t(c, 'quyTrinh')}`,
  moTa: (c) => `Mô tả ${t(c, 'quyTrinh')}`,
  phongBan: (c) => `${T(c, 'phongBan')} phụ trách`,
  decision: () => 'Kết quả duyệt',
  comment: (c) => `Ý kiến ${t(c, 'nguoiDuyet')}`,
  lastApprover: (c) => `${T(c, 'nguoiDuyet')} gần nhất`,
  lastApproverGroup: () => 'Nhóm duyệt gần nhất',
  approvalTrail: () => 'Lịch sử duyệt',
  approvers: () => 'Những người đã duyệt',
  exceptionNote: () => 'Ghi chú ngoại lệ',
  supplementBefore: (c) => `${T(c, 'hoSo')} trước khi bổ sung`,
  supplementChanges: () => 'Phần đã bổ sung',
  revisionHistory: (c) => `Lịch sử sửa ${t(c, 'hoSo')}`,
  ruleOk: () => 'Đạt quy tắc sàng lọc',
  ruleReasons: () => 'Lý do không đạt quy tắc',
  aiVerdict: () => 'Kết luận của AI',
  aiReview: () => 'Nhận xét của AI',
  issued: (c) => `Đã cấp ${t(c, 'vanBan')}`,
  documentId: (c) => `Mã ${t(c, 'vanBan')} đã cấp`,
  issueError: (c) => `Lỗi khi cấp ${t(c, 'vanBan')}`,
  workerError: () => 'Lỗi hệ thống',
  documentTemplate: (c) => `Mẫu ${t(c, 'vanBan')}`,
  ledgerAmount: () => 'Số tiền ghi sổ',
  ledgerUnit: (c) => `${T(c, 'donVi')} ghi sổ`,
  screeningRule: () => 'Cấu hình sàng lọc AI: bảng quy tắc',
  screeningCriteria: () => 'Cấu hình sàng lọc AI: tiêu chí',
  screeningNormal: (c) => `Cấu hình sàng lọc AI: mô tả ${t(c, 'hoSo')} bình thường`,
  screeningFields: () => 'Cấu hình sàng lọc AI: các ô được xem xét',
  screeningContext: () => 'Cấu hình sàng lọc AI: dữ liệu tra cứu kèm theo',
  screeningAttachment: () => 'Cấu hình sàng lọc AI: tệp đính kèm',
  lyDoChuyenCap: () => 'Lý do chuyển cấp',
  fbPostId: () => 'Mã bài đăng Facebook',
  fbPermalink: () => 'Liên kết bài đăng Facebook',
  fbPublished: () => 'Đã đăng lên Facebook',
}

const KIND_TITLES: Record<string, (c: WordsCtx) => string> = {
  start: (c) => `${T(c, 'nguoiGui')} nộp ${t(c, 'hoSo')}`,
  lookup: () => 'Tra dữ liệu',
  rule: () => 'Quy tắc tính',
  branch: () => 'Rẽ nhánh',
  approval: () => 'Duyệt',
  approvalTask: () => 'Duyệt (một cổng)',
  staff: () => 'Nhập thông tin',
  revise: (c) => `Trả lại ${t(c, 'nguoiGui')} sửa`,
  screening: () => 'Sàng lọc AI',
  issue: (c) => `Cấp ${t(c, 'vanBan')}`,
  issueTask: (c) => `Cấp ${t(c, 'vanBan')} (một cổng)`,
  write: (c) => `Ghi vào dữ liệu ${t(c, 'phongBan')}`,
  facebookPublish: () => 'Đăng bài Facebook',
  plugin: () => 'Plugin',
  end: () => 'Kết quả',
}

// The catalog's source list ({ view, nhan, cot }[]) as the map the server uses (view → source).
export const sourceMap = <T extends { view: string }>(list: T[] | null | undefined): Record<string, T> => Object.fromEntries((list ?? []).map((s) => [s.view, s]))

const fieldOf = (graph: LabelGraph, id: string): FieldLike | null => {
  for (const n of graph.nodes ?? []) {
    if (!FIELD_KINDS.has(n.kind)) continue
    const f = ((n.props as { fields?: FieldLike[] } | undefined)?.fields ?? []).find((x) => x.id === id)
    if (f) return f
  }
  return null
}
// Outputs a designer named (value and reason tables); a branch's hidden table is the engine's.
const outputOf = (graph: LabelGraph, name: string): OutputLike | undefined => (graph.tables ?? []).filter((x) => x.role !== 'branch').flatMap((x) => x.outputs ?? []).find((o) => o.name === name)
const collectOf = (graph: LabelGraph, name: string): LabelTable | undefined => (graph.tables ?? []).find((x) => x.hit === 'COLLECT' && x.key === name)
// The branch step whose hidden table writes `name`, or null.
const branchOf = (graph: LabelGraph, name: string): LabelNode | null => {
  const table = (graph.tables ?? []).find((x) => x.role === 'branch' && (x.outputs ?? []).some((o) => o.name === name))
  return table ? (graph.nodes ?? []).find((n) => n.kind === 'branch' && n.parts?.dmn?.table === table.key) ?? null : null
}
const isBranchOutput = (graph: LabelGraph, name: string): boolean => HIDDEN_BRANCH.test(name) || (graph.tables ?? []).some((x) => x.role === 'branch' && (x.outputs ?? []).some((o) => o.name === name))
const byLength = (lookups: LabelLookup[] | undefined): LabelLookup[] => [...(lookups ?? [])].sort((a, b) => b.name.length - a.name.length)

// The name of a form field (start, staff or revise), UNNAMED_FIELD when it has none, null when no form has that id.
export function fieldLabel(graph: LabelGraph, id: string): string | null {
  const f = fieldOf(graph, id)
  return f ? (f.name?.trim() ? f.name : UNNAMED_FIELD) : null
}

// The plain title of a step kind ("Duyệt", "Cấp <vanBan>"…).
export const kindTitle = (ctx: WordsCtx, kind: string): string => KIND_TITLES[kind]?.(ctx) ?? 'Một bước'

// A step's name, else its kind's title, else MISSING_STEP. Never its id.
export function nodeLabel(graph: LabelGraph, ctx: WordsCtx, id: string): string {
  const n = (graph.nodes ?? []).find((x) => x.id === id)
  if (!n) return MISSING_STEP
  return n.name?.trim() ? n.name : kindTitle(ctx, n.kind)
}

// A group (org role) by its `ten`.
export function roleLabel(ctx: RolesCtx & WordsCtx, code: string): string {
  if (!Array.isArray(ctx.roles)) return 'Một nhóm (chưa tải được danh sách nhóm)'
  const r = ctx.roles.find((x) => x.ma === code)
  if (!r) return `Nhóm không còn trong ${t(ctx, 'donVi')}`
  return r.ten?.trim() ? r.ten : UNNAMED_GROUP
}

// A source's `nhan`, else MISSING_SOURCE.
export const sourceLabel = (ctx: SourcesCtx, view: string): string => ctx.sources?.[view]?.nhan || MISSING_SOURCE

// A source column's `nhan`, UNNAMED_COLUMN when unnamed, STALE when the source or column is gone.
export function columnLabel(ctx: SourcesCtx, view: string, col: string): string {
  const source = ctx.sources?.[view]
  if (!source || !Object.hasOwn(source.cot ?? {}, col)) return STALE
  return source.cot![col].nhan || UNNAMED_COLUMN
}

// "Nguồn · Cột": the one way a lookup column reads.
export const sourceColumnLabel = (ctx: SourcesCtx, view: string, col: string): string => `${sourceLabel(ctx, view)} · ${columnLabel(ctx, view, col)}`

// A data kind in words: string/number/boolean (and form types long/enum/file).
export const kindWord = (kind: string): string => KIND_WORDS[kind] ?? ({ long: 'Số', enum: 'Chọn một', file: 'Tệp', photo: 'Ảnh chụp', signature: 'Chữ ký tay', location: 'Vị trí', scan: 'Quét mã' } as Record<string, string>)[kind] ?? 'Loại khác'
// Row and branch numbers from a 0-based array index: rowWord(0) = "Dòng số 1", branchWord(1) = "Nhánh 2".
export const rowWord = (index: number): string => `Dòng số ${index + 1}`
export const branchWord = (index: number): string => `Nhánh ${index + 1}`

// True for data the engine fills itself; false for form fields, lookup columns, table outputs and anything unknown.
export function isSystem(graph: LabelGraph, name: string): boolean {
  if (fieldOf(graph, name) || outputOf(graph, name)) return false
  return Object.hasOwn(SYSTEM_WORDS, name) || name.endsWith('_by') || name.endsWith('_found') || LOOKUP_CONFIG.test(name)
    || Boolean(collectOf(graph, name)) || isBranchOutput(graph, name)
}

// The plain label of a data name (variable). Unknown names read STALE.
export function labelOf(graph: LabelGraph, ctx: LabelCtx, name: string): string {
  const field = fieldLabel(graph, name)
  if (field) return field
  // Longest lookup name first: only a guard for imported names that break the letters-only rule (`cb_dv` beside `cb`).
  for (const l of byLength(graph.lookups)) {
    if (!name.startsWith(`${l.name}_`)) continue
    const col = name.slice(l.name.length + 1)
    if (Object.hasOwn(ctx.sources?.[l.view]?.cot ?? {}, col)) return sourceColumnLabel(ctx, l.view, col)
    if (!ctx.sources?.[l.view] && col !== 'found') return MISSING_SOURCE
  }
  if (name.endsWith('_found')) {
    const l = (graph.lookups ?? []).find((x) => x.name === name.slice(0, -6))
    if (l) return `${sourceLabel(ctx, l.view)}: có dữ liệu`
  }
  const cfg = LOOKUP_CONFIG.exec(name)
  if (cfg) {
    const l = (graph.lookups ?? []).find((x) => x.name === cfg[1])
    return `Cấu hình tra cứu: ${l ? sourceLabel(ctx, l.view) : MISSING_SOURCE}`
  }
  const plugin = (graph.nodes ?? []).find((n) => n.kind === 'plugin' && name.startsWith(`pl_${n.id}_`))
  if (plugin) return name === `pl_${plugin.id}_port` ? `Nhánh đã chọn ở "${nodeLabel(graph, ctx, plugin.id)}"` : `Kết quả của "${nodeLabel(graph, ctx, plugin.id)}"`
  const out = outputOf(graph, name)
  if (out && (out.label?.trim() || OUTPUT_WORDS[name] || !HIDDEN_BRANCH.test(name))) return out.label?.trim() ? out.label : OUTPUT_WORDS[name] ?? UNNAMED_OUTPUT
  const collect = collectOf(graph, name)
  if (collect) return collect.name?.trim() ? `Các lý do của "${collect.name}"` : 'Các lý do của quy tắc'
  if (isBranchOutput(graph, name)) {
    const n = branchOf(graph, name)
    return n ? `Nhánh đã chọn ở "${nodeLabel(graph, ctx, n.id)}"` : 'Nhánh đã chọn'
  }
  if (Object.hasOwn(SYSTEM_WORDS, name)) return SYSTEM_WORDS[name](ctx)
  if (name.endsWith('_by')) {
    const id = name.slice(0, -3)
    return (graph.nodes ?? []).some((n) => n.id === id) ? `Người xử lý: ${nodeLabel(graph, ctx, id)}` : 'Người xử lý'
  }
  return OUTPUT_WORDS[name] ?? STALE
}

// labelOf bound to one graph and ctx: (name) => string.
export const labelsOf = (graph: LabelGraph, ctx: LabelCtx): ((name: string) => string) => (name) => labelOf(graph, ctx, name)

// (varName, raw) => the name a stored value is shown by: a table output's value name, an enum field's choice name, an org group's
// name for a raw group code, else the raw text. Never a code that has a name.
export function valueNamer(graph: LabelGraph, ctx: RolesCtx): (name: string, raw: unknown) => string {
  return (name, raw) => {
    const o = outputOf(graph, name)
    if (Array.isArray(o?.values)) {
      const v = valueOfCell(o, typeof raw === 'string' ? JSON.stringify(raw) : String(raw))
      if (v && v.from !== 'data') return valueLabel(v, ctx.roles)
      if (!v && isChoiceOutput(o) && raw !== '' && !o.values.some((x) => x.from === 'data')) return 'giá trị đã bị xoá'
    }
    const choice = fieldOf(graph, name)?.type === 'enum' ? fieldOf(graph, name)!.values?.find((x) => x.id === raw) : null
    if (choice) return choice.name
    return Array.isArray(ctx.roles) ? ctx.roles.find((r) => r.ma === raw && r.ten?.trim())?.ten ?? String(raw) : String(raw)
  }
}
