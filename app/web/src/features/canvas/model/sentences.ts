// SPDX-License-Identifier: Apache-2.0
// A decision table as plain-language rules (and back), and the variables available upstream of a block.
import { variablesOf } from '../forms/table-vars.ts'
import { labelCtx } from './label-ctx.ts'
import { columnLabel, sourceLabel } from './labels.ts'
import { branchChoices, isChoiceOutput } from './output-values.ts'
import type { AvailableVar, AvailableVarChoice, CanvasCatalog, CanvasCondition, CanvasDataMap, CanvasField, CanvasGraph, CanvasOp, CanvasTable, CanvasTableType, PlainRule, RuleCondition, RuleThenValue } from './types.ts'

export const OP_WORDS: Record<CanvasOp, string> = { '==': 'bằng', '!=': 'khác', '>': 'lớn hơn', '<': 'nhỏ hơn', '>=': 'từ … trở lên', '<=': 'từ … trở xuống' }

const CELL = /^(==|!=|<=|>=|<|>)\s*(.+)$/
const LIT = /^(".*"|-?\d+(\.\d+)?|true|false)$/
const lit = (s: string): string | number | boolean => (s[0] === '"' ? s.slice(1, -1) : s === 'true' ? true : s === 'false' ? false : Number(s))
// shortcut: a string value holding a double quote is not escaped, upgrade when the cell grammar allows it.
const enc = (v: unknown): string => (typeof v === 'string' ? `"${v}"` : String(v))
const show = (v: unknown): unknown => (typeof v === 'number' ? v.toLocaleString('vi-VN') : v === true ? 'đúng' : v === false ? 'sai' : v)

export function sentenceOf(c: CanvasCondition | RuleCondition, labelOf: (name: string) => string, valueOf: (v: string, x: unknown) => string = (v, x) => x as string): string {
  const label = labelOf(c.var)
  // A lookup's found flag: its label is "<source>: có dữ liệu", so the sentence names the source and says whether data exists.
  if (c.var.endsWith('_found') && typeof c.value === 'boolean' && (c.op === '==' || c.op === '!=')) {
    return `${(c.op === '==') === c.value ? 'Có' : 'Không có'} dữ liệu ${label.replace(/: có dữ liệu$/, '')}`
  }
  const v = c.ref ? labelOf(c.ref) : show(typeof c.value === 'string' ? valueOf(c.var, c.value) : c.value)
  if (!c.ref && c.op === '==' && typeof c.value === 'boolean') return `${label} là ${v}`
  const [head, tail] = OP_WORDS[c.op!].split('…')
  return tail === undefined ? `${label} ${head} ${v}` : `${label} ${head.trim()} ${v}${tail}`
}

function condOf(variable: string, cell: string): RuleCondition {
  const m = CELL.exec(cell.trim())
  if (!m) return { var: variable, raw: cell } // a cell outside the simple grammar stays as typed
  return LIT.test(m[2]) ? { var: variable, op: m[1] as CanvasOp, value: lit(m[2]) } : { var: variable, op: m[1] as CanvasOp, ref: m[2] }
}
const cellOf = (c: RuleCondition): string => c.raw ?? `${c.op} ${c.ref ?? enc(c.value)}`
const quoted = /^"(.+)"$/

export function rulesOf(table: CanvasTable): PlainRule[] {
  return table.rows.map((r) => ({
    id: r.id,
    when: r.cells.flatMap((c, i) => (c.trim() === '-' ? [] : [condOf(table.inputs[i].var, c)])),
    // An unquoted cell in a text column (a number or true/false literal) stays as typed, as { raw }, so a rewrite cannot quote it.
    then: Object.fromEntries(table.outputs.map((o, i): [string, RuleThenValue] => {
      const cell = r.out[i]
      return [o.name, quoted.exec(cell)?.[1] ?? (o.type === 'string' && cell !== '' && cell !== '""' ? { raw: cell } : cell)]
    })),
  }))
}

const kindOf = (c: RuleCondition, kinds?: Record<string, CanvasTableType | string>): CanvasTableType => (c.ref ? kinds?.[c.ref] as CanvasTableType | undefined : undefined) ?? (typeof c.value === 'number' ? 'number' : typeof c.value === 'boolean' ? 'boolean' : 'string')

// shortcut: a table input holds one cell, so a rule may compare each variable once; upgrade when a cell can hold "and" ranges.
export function tableFromRules(table: CanvasTable, rules: PlainRule[], kinds?: Record<string, CanvasTableType | string>): CanvasTable {
  for (const r of rules) if (new Set(r.when.map((c) => c.var)).size !== r.when.length) throw new Error('Một quy tắc chỉ so sánh mỗi dữ liệu một lần')
  const used = new Set(rules.flatMap((r) => r.when.map((c) => c.var)))
  // An input named by a data value of an output stays even when no condition uses it.
  const dataVars = new Set(table.outputs.flatMap((o) => (o.values ?? []).filter((v) => v.from === 'data').map((v) => v.var)))
  const inputs = table.inputs.filter((i) => used.has(i.var) || dataVars.has(i.var))
  for (const c of rules.flatMap((r) => r.when)) if (!inputs.some((i) => i.var === c.var)) inputs.push({ var: c.var, type: kindOf(c, kinds), label: '' })
  const rows = rules.map((r) => ({
    id: r.id,
    cells: inputs.map((i) => { const c = r.when.find((x) => x.var === i.var); return c ? cellOf(c) : '-' }),
    out: table.outputs.map((o) => { const v = r.then[o.name] ?? ''; if ((v as { raw?: string }).raw !== undefined) return (v as { raw: string }).raw; return o.type === 'string' && v !== '' && v !== '""' ? `"${v}"` : String(v) }),
    note: table.rows.find((x) => x.id === r.id)?.note ?? '',
  }))
  return { ...table, inputs, rows }
}

// A variable is available at a block when the block cannot be reached from the start once every block that writes it is removed.
// `withDataOnly` keeps outputs whose values all come from data (no set to compare with): only the approver lookup wants them.
export function availableVars(graph: CanvasGraph, catalog: CanvasCatalog, dataMap: CanvasDataMap, nodeId: string, { withDataOnly = false }: { withDataOnly?: boolean } = {}): AvailableVar[] {
  const start = graph.nodes.find((n) => n.kind === 'start')
  const reach = (skip: Set<string | undefined>): Set<string> => {
    const seen = new Set<string>()
    const stack = skip.has(start!.id) ? [] : [start!.id]
    while (stack.length) {
      const at = stack.pop()!
      if (seen.has(at)) continue
      seen.add(at)
      for (const e of graph.edges) if (e.source === at && !skip.has(e.target)) stack.push(e.target)
    }
    return seen
  }
  if (!start || nodeId === start.id || !graph.edges.some((e) => e.target === nodeId) || !reach(new Set()).has(nodeId)) return []
  const at = (id: string, fallback: string | undefined): boolean => {
    const producers = new Set<string | undefined>(dataMap[id]?.producers?.length ? dataMap[id].producers : [fallback])
    return !producers.has(nodeId) && !reach(producers).has(nodeId)
  }
  const out: AvailableVar[] = []
  // `choices` is set only when the values are a known set: [{ value, label }].
  const add = (id: string, label: string, kind: string, group: string, fallback: string | undefined, choices?: AvailableVarChoice[]): void => { if (at(id, fallback)) out.push({ id, label, kind, group, ...(choices?.length ? { choices } : {}) }) }
  const enumChoices = (f: CanvasField): AvailableVarChoice[] | undefined => (f.type === 'enum' ? (f.values ?? []).map((x) => ({ value: x.id, label: x.name })) : undefined)
  // The distinct quoted results a string output of a value table produces.
  const resultChoices = (t: CanvasTable, name: string): AvailableVarChoice[] | undefined => {
    const i = t.outputs.findIndex((o) => o.name === name)
    if (t.outputs[i]?.type !== 'string') return undefined
    return [...new Set(t.rows.map((r) => quoted.exec(r.out[i] ?? '')?.[1]).filter(Boolean as unknown as (x: string | undefined) => x is string))].map((value) => ({ value, label: value }))
  }
  const unnamed = new Set((start.props.fields ?? []).filter((f) => !f.name).map((f) => f.id))
  const startIds = new Set((start.props.fields ?? []).map((f) => f.id))
  const startField = (id: string): CanvasField | undefined => (start.props.fields ?? []).find((f) => f.id === id)
  const ctx = labelCtx(catalog)
  const lookups = [...graph.lookups].sort((a, b) => b.name.length - a.name.length)
  for (const v of variablesOf(graph, catalog) as { id: string; label: string; kind: string }[]) {
    if (v.id === 'initiator') { out.push({ id: v.id, label: v.label, kind: v.kind, group: 'Từ biểu mẫu' }); continue }
    const l = lookups.find((x) => v.id.startsWith(`${x.name}_`))
    if (l) {
      const c = v.id.slice(l.name.length + 1)
      const lookupNode = graph.nodes.find((n) => n.kind === 'lookup')
      // The found flag reads "<source>: có dữ liệu" (its own label), a column reads by its column name.
      add(v.id, c === 'found' ? v.label : columnLabel(ctx, l.view, c), v.kind, `Từ Tra dữ liệu: ${sourceLabel(ctx, l.view)}`, lookupNode?.id)
      continue
    }
    const t = graph.tables.find((x) => x.role === 'value' && x.outputs.some((o) => o.name === v.id))
    if (t) {
      const o = t.outputs.find((x) => x.name === v.id)!
      const named = isChoiceOutput(o) ? branchChoices(o, catalog.roles) : null
      if (named && o.values!.length && !named.length && !withDataOnly) continue // only values read from data: no known set to compare with
      add(v.id, v.label, v.kind, `Từ Quy tắc tính: ${t.name}`, graph.nodes.find((n) => n.kind === 'rule' && n.props.table === t.key)?.id, named ?? resultChoices(t, v.id))
      continue
    }
    // Staff fields follow below; approval results are not offered here.
    if (startIds.has(v.id) && !unnamed.has(v.id)) add(v.id, v.label, v.kind, 'Từ biểu mẫu', start.id, enumChoices(startField(v.id)!))
  }
  for (const n of graph.nodes) {
    if (n.kind !== 'staff') continue
    for (const f of n.props.fields ?? []) if (f.type !== 'file' && f.name) add(f.id, f.name, f.type === 'long' ? 'number' : 'string', 'Từ người duyệt', n.id, enumChoices(f))
  }
  return out
}

// Data a condition may compare: not the sender, and not free text typed into a form (it almost never matches exactly).
export const comparable = (v: AvailableVar): boolean => v.id !== 'initiator' && !(v.kind === 'string' && !v.choices && ['Từ biểu mẫu', 'Từ người duyệt'].includes(v.group))
