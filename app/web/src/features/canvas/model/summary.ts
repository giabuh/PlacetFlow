// SPDX-License-Identifier: Apache-2.0
// What each block card shows (up to 4 summary lines) and the card size (the body size of the block).
import { DECISION_ORDER } from './contract.ts'
import { sentenceOf, rulesOf } from './sentences.ts'
import { roleNamer } from './managers.ts'
import { valueOfCell } from './output-values.ts'
import { ALWAYS } from '../forms/table-vars.ts'
import { labelCtx } from './label-ctx.ts'
import { MISSING_TEMPLATE, columnLabel, labelsOf, sourceLabel, valueNamer } from './labels.ts'
import { t } from '../../../core/terms.ts'
import { bodySize } from './geometry.ts'
import { readsText } from './reads.ts'
import { byOrder } from '../forms/lookup-columns.ts'
import { manifestOf } from '../forms/plugin-options.ts'
import type { ApprovalNode, ApprovalTaskNode, BlockSummary, BranchNode, CanvasApprovalProps, CanvasCatalog, CanvasDecision, CanvasField, CanvasGraph, CanvasLookup, CanvasNode, CanvasPluginProps, CanvasSize, CanvasStaffProps, CanvasTable, CanvasWriteProps, CatalogPlugin, GraphOp, RuleNode, RuleThenValue, StartNode, SummaryLine } from './types.ts'

const MAX = 4
const ICON: Record<string, string> = { string: 'Aa', long: '#', date: '📅', enum: '◉', file: '📎' }
const line = (text: string, icon = ''): SummaryLine => ({ icon, text, muted: false })
const prompt = (text: string): SummaryLine => ({ icon: '', text, muted: true })
const UNIT: Record<string, string> = { D: 'ngày', H: 'giờ', M: 'phút' }
// shortcut: only P<n>D, PT<n>H and PT<n>M read as words, anything else reads "Hạn tùy chỉnh" (never the ISO text).
export const hanOf = (d: string | null | undefined): string => {
  const m = /^P(?:(\d+)D|T(\d+)([HM]))$/.exec(d ?? '')
  return m ? `Hạn ${m[1] ?? m[2]} ${UNIT[m[1] ? 'D' : m[3]]}` : 'Hạn tùy chỉnh'
}
const DECISION: Record<CanvasDecision, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const fieldLines = (fields: CanvasField[]): SummaryLine[] => (fields.length ? fields.map((f) => line(f.name + (f.required ? ' *' : ''), ICON[f.type] ?? 'Aa')) : [prompt('Chưa có mục nào')])

export function linesOf(node: CanvasNode, graph: CanvasGraph, catalog: CanvasCatalog): SummaryLine[] {
  const { props } = node
  const ctx = labelCtx(catalog)
  const labelOf = labelsOf(graph, ctx)
  const roleOf = roleNamer(catalog.roles)
  const valueOf = valueNamer(graph, ctx)
  switch (node.kind) {
    case 'start': case 'revise':
      return fieldLines((props as StartNode['props']).fields)
    case 'lookup':
      if (!graph.lookups.length) return [prompt('Chưa chọn nguồn dữ liệu')]
      return (byOrder(graph.lookups) as CanvasLookup[]).map((l) => line(`${sourceLabel(ctx, l.view)}, theo ${l.from === 'initiator' ? t('nguoiGui') : labelOf(l.from)}`))
    case 'rule': {
      const table = graph.tables.find((t) => t.key === (props as RuleNode['props']).table)
      if (!table?.rows.length) return [prompt('Chưa có quy tắc')]
      // A value-table result reads by name; a raw cell naming a data value reads by that data's label.
      const thenOf = (t: CanvasTable, k: string, v: RuleThenValue): string => {
        if (typeof v === 'string') return valueOf(k, v)
        const d = valueOfCell(t.outputs.find((o) => o.name === k) ?? {}, v?.raw)
        return d?.from === 'data' ? labelOf(d.var) : (v?.raw ?? v as unknown as string)
      }
      return rulesOf(table).map((r) => line(`${r.when.length ? `Nếu ${r.when.map((c) => (c.raw ? `${labelOf(c.var)} ${c.raw}` : sentenceOf(c, labelOf, valueOf))).join(' và ')}` : ALWAYS} → ${Object.entries(r.then).map(([k, v]) => `${labelOf(k)} = ${thenOf(table, k, v)}`).join(', ')}`))
    }
    case 'branch':
      if (!(props as BranchNode['props']).rows.length) return [prompt('Chưa có điều kiện')]
      return (props as BranchNode['props']).rows.map((r) => line(r.when.map((c) => sentenceOf(c, labelOf, valueOf)).join(' và ') || 'Không điều kiện'))
    case 'approval': case 'approvalTask': case 'staff': {
      const out: SummaryLine[] = []
      if (node.timer) out.push(line(hanOf(node.timer.duration))) // first, so "+ N mục nữa" never hides it
      if ((props as CanvasApprovalProps | CanvasStaffProps).groupFrom) out.push(line(`Theo ${labelOf((props as CanvasApprovalProps | CanvasStaffProps).groupFrom!)}`))
      else if ((props as CanvasApprovalProps | CanvasStaffProps).groups?.length) out.push(...(props as CanvasApprovalProps | CanvasStaffProps).groups!.map((g) => line(roleOf(g))))
      else if (node.kind !== 'staff') out.push(prompt('Chưa chọn nhóm duyệt'))
      if (readsText(node)) out.push(line(readsText(node)))
      if (node.kind === 'staff') out.push(...fieldLines((props as CanvasStaffProps).fields))
      return out
    }
    case 'screening':
      return graph.screening?.criteria.length ? graph.screening.criteria.map((c) => line(c)) : [prompt('Chưa có tiêu chí')]
    case 'issue': case 'issueTask': {
      const code = graph.document?.template
      return [code ? line(catalog.templates!.find((x) => x.code === code)?.label ?? MISSING_TEMPLATE) : prompt(`Chưa chọn mẫu ${t('vanBan')}`)]
    }
    case 'write': {
      if (!(props as CanvasWriteProps).view) return [prompt('Chưa chọn nguồn')]
      const col = (c: string): string => (c ? columnLabel(ctx, (props as CanvasWriteProps).view, c) : '…')
      return [line(`${(props as CanvasWriteProps).op === 'sua' ? 'Sửa dòng trong' : 'Thêm dòng vào'} ${sourceLabel(ctx, (props as CanvasWriteProps).view)}`),
        line(`Khóa: ${col((props as CanvasWriteProps).key.column)} = ${(props as CanvasWriteProps).key.from ? labelOf((props as CanvasWriteProps).key.from) : '…'}`),
        ...(props as CanvasWriteProps).fields.map((f) => line(`${col(f.column)} ← ${f.from ? labelOf(f.from) : `"${f.value ?? ''}"`}`))]
    }
    case 'plugin': {
      const m = manifestOf(catalog, node) as CatalogPlugin | null
      if (!m) return [line(`${(props as CanvasPluginProps).plugin}@${(props as CanvasPluginProps).major}`), prompt('Tiện ích chưa cài hoặc đang tắt')]
      return [line(m.title), ...m.reads.filter((r) => !(props as CanvasPluginProps).inputs[r.id]).map((r) => prompt(`Chưa chọn mục cho ${r.label}`))]
    }
    case 'end': // the outcome shows as the card's fill and header, so no line
      return []
    default:
      return []
  }
}

export function summaryOf(node: CanvasNode, graph: CanvasGraph, catalog: CanvasCatalog): BlockSummary {
  const all = linesOf(node, graph, catalog)
  return { lines: all.slice(0, MAX), more: Math.max(0, all.length - MAX) }
}

// Size ops for every block whose stored size differs from its card size, so layout and export use real sizes.
export function sizeOps(graph: CanvasGraph, catalog?: CanvasCatalog): GraphOp[] {
  return graph.nodes.flatMap((n) => {
    const s = cardSize(n, graph, catalog)
    return n.size.w === s.w && n.size.h === s.h ? [] : [{ op: 'setProps', id: n.id, path: 'size', value: s }]
  })
}

export const cardSize: (node: CanvasNode, graph?: CanvasGraph, catalog?: CanvasCatalog) => CanvasSize = (node) => bodySize(node)

// Who approves, as one phrase ('' when nobody is chosen).
export const whoOf = ({ props }: { props: { groupFrom?: string | null; groups?: string[] | null } }, graph: CanvasGraph, catalog: CanvasCatalog): string => (props.groupFrom ? `Người theo ${labelsOf(graph, labelCtx(catalog))(props.groupFrom)}`
  : (props.groups ?? []).map(roleNamer(catalog.roles)).join(', '))

// §13.5: who approves, by when, and which decisions they may take, in one sentence.
export function approvalSentence(node: ApprovalNode | ApprovalTaskNode, graph: CanvasGraph, catalog: CanvasCatalog): string {
  const { props } = node
  const who = whoOf(node, graph, catalog)
  const han = node.timer ? `, ${hanOf(node.timer.duration).replace(/^Hạn/, 'hạn')}` : ''
  const chosen = DECISION_ORDER.filter((d) => (props.decisions ?? ['duyet']).includes(d)).map((d) => DECISION[d]).join(', ')
  return `${who ? `${who} duyệt${han}` : `Chưa chọn ai duyệt${han}`}. Được chọn: ${chosen}.${readsText(node) && ` ${readsText(node)}.`}`
}

export type DetailMode = 'auto' | 'compact' | 'detail'
export const detailMode = (stored: unknown): DetailMode => stored === 'compact' || stored === 'detail' ? stored : 'auto'
export const showDetail = (mode: DetailMode, zoom: number) => mode === 'detail' || (mode === 'auto' && zoom >= 1.15)
