// SPDX-License-Identifier: Apache-2.0
// Allowed values of a rule-table output (spec 2026-11-09-output-values). Byte-identical copy at web/src/features/canvas/model/output-values.ts; no imports.
export const CODE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export type OutputValue =
  | { from: 'custom'; code: string | number | boolean; label?: string }
  | { from: 'group'; code: string; label?: string }
  | { from: 'choice'; code: string; field: string; label?: string }
  | { from: 'data'; var: string; label?: string; code?: undefined }

export type OutputLike = {
  name: string
  type: string
  label?: string
  values?: OutputValue[]
}

export type RoleLike = {
  ma: string
  ten?: string
}

type TableRowCells = { cells: string[] }
type TableRowOut = { out: string[] }
type TableRowFull = { cells: string[]; out: string[] }
type BranchNodeLike = { kind: 'branch'; props: { rows: { when: { op: string; var: string; value?: string | number | boolean }[] }[] } }
type UsageGraphLike = { nodes: (BranchNodeLike | { kind: string; props?: Record<string, unknown> })[] }

const fold = (s: unknown): string => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export function slugCode(label: string, taken: Iterable<string>): string {
  const base = fold(label).slice(0, 64).replace(/-+$/, '') || 'gia-tri'
  const used = new Set(taken)
  let code = base
  for (let n = 2; used.has(code); n++) code = `${base.slice(0, 64 - String(n).length - 1)}-${n}`
  return code
}

export const isChoiceOutput = <T extends OutputLike>(o: T): o is T & { type: 'string'; values: OutputValue[] } => o.type === 'string' && Array.isArray(o.values)
// The groups a variable can name, when a value table sets it from a list of groups: the lines of a called step that takes its group from that variable.
export const groupsNamedBy = (tables: { role: string; outputs: OutputLike[] }[], name: string): string[] =>
  [...new Set(tables.filter((t) => t.role === 'value').flatMap((t) => t.outputs).filter((o) => o.name === name && isChoiceOutput(o)).flatMap((o) => o.values!).filter((v) => v.from === 'group').map((v) => String(v.code)))].sort()
export const valueKey = (v: OutputValue): string => (v.from === 'data' ? `data:${v.var}` : String(v.code))
export const cellOf = (v: OutputValue): string => (v.from === 'data' ? v.var : typeof v.code === 'string' ? JSON.stringify(v.code) : String(v.code))
export const valueOfCell = (o: { values?: OutputValue[] }, cell: string): OutputValue | null => (Array.isArray(o.values) ? o.values.find((v) => cellOf(v) === cell) ?? null : null)

export function valueLabel(v: OutputValue, roles?: RoleLike[] | null): string {
  if (v.from === 'group') return roles?.find((r) => r.ma === v.code)?.ten || v.label || v.code
  if (typeof v.code === 'boolean') return v.label || (v.code ? 'Có' : 'Không')
  return v.label || String(v.code)
}

export const sameName = (a: string, b: string): boolean => fold(a) === fold(b)

const isCatchAll = (r: TableRowCells): boolean => r.cells.every((c) => c.trim() === '-')
export const hasCatchAll = (table: { rows: TableRowCells[] }): boolean => table.rows.some(isCatchAll)

export function approverEligible(table: { role: string; hit: string; outputs: OutputLike[]; rows: TableRowFull[] }, o: OutputLike): boolean {
  if (!isChoiceOutput(o) || o.values.length === 0 || !o.values.every((v) => v.from === 'group' || v.from === 'data')) return false
  if (table.role !== 'value' || !(table.hit === 'FIRST' || table.rows.length === 1)) return false
  const i = table.outputs.indexOf(o)
  if (table.rows.some((r) => valueOfCell(o, r.out[i]) === null)) return false // an empty or unlisted cell leaves no group to ask
  return table.rows.some((r) => isCatchAll(r) && valueOfCell(o, r.out[i]) !== null)
}

export const branchChoices = (o: { values: OutputValue[] }, roles?: RoleLike[] | null): { value: string | number | boolean; label: string }[] =>
  o.values.filter((v): v is Exclude<OutputValue, { from: 'data' }> => v.from !== 'data').map((v) => ({ value: v.code, label: valueLabel(v, roles) }))

export function usage(graph: UsageGraphLike, table: { outputs: OutputLike[]; rows: TableRowOut[] }, o: OutputLike & { values: OutputValue[] }): Map<string, number> {
  const out = new Map(o.values.map((v) => [valueKey(v), 0]))
  const bump = (k: string): void => { if (out.has(k)) out.set(k, out.get(k)! + 1) }
  const i = table.outputs.indexOf(o)
  for (const r of table.rows) {
    const v = valueOfCell(o, r.out[i])
    if (v) bump(valueKey(v))
  }
  for (const n of graph.nodes) {
    if (n.kind !== 'branch') continue
    for (const row of (n as BranchNodeLike).props.rows) {
      for (const c of row.when) if ((c.op === '==' || c.op === '!=') && c.var === o.name) bump(String(c.value))
    }
  }
  return out
}

// The list a text column already implies, and old cell text -> the cell that matches its value.
export function choicesFromCells(table: { rows: TableRowOut[] }, outputIndex: number, roles: RoleLike[]): { values: ({ from: 'group'; code: string; label: string } | { from: 'custom'; code: string; label: string })[]; cellMap: Map<string, string> } {
  const cellMap = new Map<string, string>()
  const values: ({ from: 'group'; code: string; label: string } | { from: 'custom'; code: string; label: string })[] = []
  for (const r of table.rows) {
    const m = /^"(.+)"$/.exec(r.out[outputIndex] ?? '')
    if (!m || cellMap.has(r.out[outputIndex])) continue
    const role = roles.find((x) => x.ma === m[1] || sameName(x.ten ?? '', m[1]))
    const taken = values.map((v) => v.code)
    let code: string
    if (role) {
      code = role.ma
      if (!taken.includes(code)) values.push({ from: 'group', code, label: '' })
    } else {
      code = CODE.test(m[1]) && !taken.includes(m[1]) ? m[1] : slugCode(m[1], [...taken, ...roles.map((x) => x.ma)])
      values.push({ from: 'custom', code, label: m[1] })
    }
    cellMap.set(r.out[outputIndex], JSON.stringify(code))
  }
  return { values, cellMap }
}
