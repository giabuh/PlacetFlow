// SPDX-License-Identifier: Apache-2.0
// Browser copy of the canvas graph contract (app/server/canvas/model.ts, app/server/workflow/deploy.ts). contract.test.ts asserts equality.
import type { CanvasDecision, CanvasFormat, CanvasGraph, CanvasNode, CanvasSize, NodeKind } from './types.ts'

export const FORMAT: CanvasFormat = 'placetflow-canvas/1'
export const KINDS: NodeKind[] = ['start', 'lookup', 'rule', 'branch', 'approval', 'approvalTask', 'staff', 'revise', 'screening', 'issue', 'issueTask', 'write', 'plugin', 'end']
export const HUMAN: Set<string> = new Set(['approval', 'approvalTask', 'staff', 'revise'])
export const AUTOMATIC: Set<string> = new Set(['lookup', 'rule', 'branch', 'screening', 'write', 'plugin'])
export const ISSUE: Set<string> = new Set(['issue', 'issueTask'])
export const TIMER_KINDS: Set<string> = new Set(['approval', 'approvalTask', 'staff', 'revise', 'screening'])
export const DECISION_ORDER: CanvasDecision[] = ['duyet', 'tu-choi', 'bo-sung']
export const NEW_ID = /^[a-z][a-zA-Z0-9]{0,39}$/
export const ROW_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
export const FILE_NAME = /^[\w.-]+\.(bpmn20\.xml|dmn)$/
export const PREFIX: Record<NodeKind | 'edge' | 'note' | 'row', string> = {
  start: 'start', lookup: 'lookup', rule: 'rule', branch: 'gw', approval: 'approval', approvalTask: 'approval', staff: 'staff',
  revise: 'revise', screening: 'screen', issue: 'issue', issueTask: 'issue', write: 'write', plugin: 'plugin', end: 'end', edge: 'f', note: 'note', row: 'r',
}
export const NODE_SIZE: CanvasSize = { w: 96, h: 96 }
export const NOTE_SIZE: CanvasSize = { w: 200, h: 90 }
export const LOOKUP_LIMIT = 20
// What a start field can mean to the knowledge graph; equal to server/workflow/meanings.ts (contract.test.ts).
export const MEANINGS = ['amount', 'unit', 'category', 'vendor', 'deadline', 'wording', 'vendorName'] as const
export const MEANING_LABEL: Record<string, string> = { amount: 'Số tiền', unit: 'Đơn vị chịu chi', category: 'Loại chi', vendor: 'Nhà cung cấp (mã số thuế)', deadline: 'Hạn: từ hôm nay trở đi', wording: 'Lời văn: được sửa khi cấp lại', vendorName: 'Tên nhà cung cấp chưa có trong danh sách' }

const FIXED_OBJECTS = ['giaoDien', 'moTa', 'phongBan', 'quanLyNhom', 'screeningRule', 'screeningCriteria', 'screeningNormal', 'screeningFields',
  'screeningContext', 'screeningAttachment', 'documentTemplate', 'ledgerAmount', 'ledgerUnit', 'fieldMeanings', 'goiYMuc', 'taskFields', 'deviceFields', 'dateFields', 'countedFields', 'toldGroups', 'passkeySteps']
const MAX_BASE = 55
const blank = (v: unknown): boolean => v === undefined || v === null || v === ''
const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : '')
const camel = (key: string): string => key.split('-').map((p, i) => (i ? cap(p) : p)).join('')

export function portsOf(node: CanvasNode): string[] {
  const { kind, props } = node
  let ports: string[]
  if (kind === 'end') ports = []
  else if (kind === 'branch') ports = [...props.rows.map((r) => r.id), ...(props.otherwise ? ['otherwise'] : [])]
  else if (kind === 'approval') ports = DECISION_ORDER.filter((d) => props.decisions.includes(d))
  else if (kind === 'issue') ports = ['issued', 'failed']
  else if (kind === 'plugin') ports = [...(node.parts.ports ?? [])]
  else ports = ['out']
  return node.timer ? [...ports, 'timer'] : ports
}

export function usedIds(graph: CanvasGraph): Set<string> {
  const used = new Set([graph.process.key, ...FIXED_OBJECTS])
  const add = (id: string | null | undefined): void => { if (!blank(id)) used.add(id!) }
  // the writer numbers data objects by rank in order, not by the stored order
  ;[...graph.lookups].sort((a, b) => a.order - b.order).forEach((l, i) => used.add(`lookup_${i + 1}_${l.name}`))
  for (const n of graph.nodes) {
    add(n.id)
    for (const k of ['gateway', 'doneFlow', 'toFlow'] as const) add(n.parts[k])
    add(n.parts.dmn?.task)
    add(n.parts.dmn?.flow)
    add(n.timer?.id)
  }
  for (const e of graph.edges) add(e.id)
  for (const note of graph.notes) { add(note.id); add(note.linkId) }
  return used
}

export function nextId(used: Iterable<string>, prefix: string): string {
  const re = new RegExp(`^${prefix}(\\d+)$`)
  let max = 0
  for (const id of used) {
    const m = re.exec(id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${prefix}${max + 1}`
}

export function partId(base: string, suffix: string, used: Set<string>): string {
  let id = `${base}${suffix}`
  for (let n = 2; used.has(id); n++) id = `${base}${suffix}${n}`
  used.add(id)
  return id
}

export function baseOf(key: string): string {
  let base = camel(key)
  if (base.toLowerCase() === 'nhap') base += 'X'
  return base.slice(0, MAX_BASE).replace(/[^a-zA-Z0-9]+$/, '')
}
