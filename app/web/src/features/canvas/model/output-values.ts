// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Allowed values of a rule-table output (spec 2026-11-09-output-values). Byte-identical copy at web/src/features/canvas/model/output-values.ts; no imports.
export const CODE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')

export function slugCode(label, taken) {
  const base = fold(label).slice(0, 64).replace(/-+$/, '') || 'gia-tri'
  const used = new Set(taken)
  let code = base
  for (let n = 2; used.has(code); n++) code = `${base.slice(0, 64 - String(n).length - 1)}-${n}`
  return code
}

export const isChoiceOutput = (o) => o.type === 'string' && Array.isArray(o.values)
export const valueKey = (v) => (v.from === 'data' ? `data:${v.var}` : String(v.code))
export const cellOf = (v) => (v.from === 'data' ? v.var : typeof v.code === 'string' ? JSON.stringify(v.code) : String(v.code))
export const valueOfCell = (o, cell) => (Array.isArray(o.values) ? o.values.find((v) => cellOf(v) === cell) ?? null : null)

export function valueLabel(v, roles) {
  if (v.from === 'group') return roles?.find((r) => r.ma === v.code)?.ten || v.label || v.code
  if (typeof v.code === 'boolean') return v.label || (v.code ? 'Có' : 'Không')
  return v.label || String(v.code)
}

export const sameName = (a, b) => fold(a) === fold(b)

const isCatchAll = (r) => r.cells.every((c) => c.trim() === '-')
export const hasCatchAll = (table) => table.rows.some(isCatchAll)

export function approverEligible(table, o) {
  if (!isChoiceOutput(o) || o.values.length === 0 || !o.values.every((v) => v.from === 'group' || v.from === 'data')) return false
  if (table.role !== 'value' || !(table.hit === 'FIRST' || table.rows.length === 1)) return false
  const i = table.outputs.indexOf(o)
  if (table.rows.some((r) => valueOfCell(o, r.out[i]) === null)) return false // an empty or unlisted cell leaves no group to ask
  return table.rows.some((r) => isCatchAll(r) && valueOfCell(o, r.out[i]) !== null)
}

export const branchChoices = (o, roles) => o.values.filter((v) => v.from !== 'data').map((v) => ({ value: v.code, label: valueLabel(v, roles) }))

export function usage(graph, table, o) {
  const out = new Map(o.values.map((v) => [valueKey(v), 0]))
  const bump = (k) => { if (out.has(k)) out.set(k, out.get(k) + 1) }
  const i = table.outputs.indexOf(o)
  for (const r of table.rows) {
    const v = valueOfCell(o, r.out[i])
    if (v) bump(valueKey(v))
  }
  for (const n of graph.nodes) {
    if (n.kind !== 'branch') continue
    for (const row of n.props.rows) {
      for (const c of row.when) if ((c.op === '==' || c.op === '!=') && c.var === o.name) bump(String(c.value))
    }
  }
  return out
}

// The list a text column already implies, and old cell text -> the cell that matches its value.
export function choicesFromCells(table, outputIndex, roles) {
  const cellMap = new Map()
  const values = []
  for (const r of table.rows) {
    const m = /^"(.+)"$/.exec(r.out[outputIndex] ?? '')
    if (!m || cellMap.has(r.out[outputIndex])) continue
    const role = roles.find((x) => x.ma === m[1] || sameName(x.ten ?? '', m[1]))
    const taken = values.map((v) => v.code)
    let code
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
