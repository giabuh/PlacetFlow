// SPDX-License-Identifier: Apache-2.0
// Adds one row to a canvas graph's reasons table (the lessons page deploys it through the canvas routes) and reads a
// proposed rule aloud. Pure; limits and the row-id pattern are those of server/canvas/shape.ts and model.ts.
import type { CanvasTableInput, CanvasTableRow, CanvasTableType } from '../../../../server/canvas/types.ts'
import type { LessonProposal } from '../../../../server/ekg/types.ts'
import { money } from '../../core/format.ts'

type StartNodeLike = { kind: 'start'; props?: { fields?: Array<{ id: string; name: string }> } }
type GraphNodeLike = StartNodeLike | { kind: string; props?: unknown }
export type ReasonTableLike = { role: string; inputs: CanvasTableInput[]; rows: CanvasTableRow[] }
export type ReasonGraphLike = { tables?: ReasonTableLike[]; nodes?: GraphNodeLike[] }
export type AddReasonRowInput = {
  categoryField: string
  category: string
  amountField: string
  min: number
  text: string
  labels?: Record<string, string>
}
export type AddReasonRowResult<G> = { graph: G; error?: undefined } | { error: string; graph?: undefined }
export type ParseMinResult = { min: number; error?: undefined } | { error: string; min?: undefined }

const MAX_INPUTS = 10
const MAX_ROWS = 200
const ROW_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const UNSAFE = /["\\$#{}]|; /
// The minimum amount as typed: plain digits or dots as thousands separators ("21.000.000") → { min } or { error }.
export function parseMin(text: unknown): ParseMinResult {
  const s = String(text ?? '').trim()
  const n = /^\d+$/.test(s) ? Number(s) : /^\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replaceAll('.', '')) : NaN
  return Number.isSafeInteger(n) && n > 0 ? { min: n } : { error: 'Số tiền tối thiểu phải là số nguyên dương, ví dụ 21000000 hoặc 21.000.000' }
}
export const NOTE = 'Từ lý do hay bị trả lại'

// { fieldId: name } of the start block's form fields, for the words of a rule.
export const fieldNames = (graph: { nodes?: GraphNodeLike[] } | null | undefined): Record<string, string> => Object.fromEntries((graph?.nodes ?? []).find((n): n is StartNodeLike => n.kind === 'start')?.props?.fields?.map((f) => [f.id, f.name]) ?? [])

export const ruleWords = (proposal: Pick<LessonProposal, 'category' | 'amount'>, names: Record<string, string> = {}): string =>
  `${names[proposal.category.field] || 'Loại'} = ${proposal.category.label} và ${names[proposal.amount.field] || 'Số tiền'} ≥ ${money(proposal.amount.min)}`

// → { graph } (a new object) or { error } (Vietnamese, shown in the dialog).
export function addReasonRow<G extends ReasonGraphLike>(graph: G, { categoryField, category, amountField, min, text, labels = {} }: AddReasonRowInput): AddReasonRowResult<G> {
  const at = (graph?.tables ?? []).findIndex((t) => t.role === 'reasons')
  if (at < 0) return { error: 'Phiên bản này chưa có bảng lý do để thêm quy tắc' }
  if (typeof text !== 'string' || !text.trim() || text.length > 160 || UNSAFE.test(text) || text !== text.trim()) return { error: 'Nội dung quy tắc để trống, quá 160 ký tự hoặc có ký tự không dùng được' }
  if (typeof category !== 'string' || !category || UNSAFE.test(category) || !Number.isSafeInteger(min) || min <= 0) return { error: 'Thiếu hoặc sai thông tin của quy tắc' }
  const old = graph.tables![at]
  const out = `"${text}"`
  const same = old.rows.filter((r) => r.out?.[0] === out)
  if (same.length) {
    const a = old.inputs.findIndex((c) => c.var === categoryField)
    const b = old.inputs.findIndex((c) => c.var === amountField)
    if (a >= 0 && b >= 0 && same.some((r) => r.cells[a] === `== "${category}"` && r.cells[b] === `>= ${min}`)) return { graph: structuredClone(graph) }
    return { error: 'Bảng lý do đã có dòng cùng nội dung với điều kiện khác' }
  }
  const inputs = [...old.inputs]
  const index = (v: string, type: CanvasTableType): number => {
    let i = inputs.findIndex((c) => c.var === v)
    if (i < 0) { inputs.push({ var: v, type, label: labels[v] || v }); i = inputs.length - 1 }
    return i
  }
  const a = index(categoryField, 'string')
  const b = index(amountField, 'number')
  if (inputs.length > MAX_INPUTS) return { error: `Bảng lý do đã đủ ${MAX_INPUTS} cột điều kiện, không thêm được` }
  if (old.rows.length >= MAX_ROWS) return { error: `Bảng lý do đã đủ ${MAX_ROWS} dòng, không thêm được` }
  const used = new Set(old.rows.map((r) => r.id))
  let n = 1
  while (used.has(`r${n}`)) n++
  const cells = inputs.map(() => '-')
  cells[a] = `== "${category}"`
  cells[b] = `>= ${min}`
  const rows = [...old.rows.map((r) => ({ ...r, cells: [...r.cells, ...inputs.slice(old.inputs.length).map(() => '-')] })), { id: `r${n}`, cells, out: [out], note: NOTE }]
  if (!ROW_ID.test(rows.at(-1)!.id)) return { error: 'Không đặt được mã dòng mới' }
  const next = structuredClone(graph)
  next.tables![at] = { ...structuredClone(old), inputs, rows }
  return { graph: next }
}
