// SPDX-License-Identifier: Apache-2.0
// Variables a table column or a branch condition can name, with their kind, and the small pure edits the two forms share.
export const NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/
export const KIND_LABEL = { string: 'Chữ', number: 'Số', boolean: 'Đúng / Sai' }
export const TYPES = Object.keys(KIND_LABEL)
const FIELD_KIND = { long: 'number' }

// Start fields, lookup results and the outputs of value tables other than `skipTable`. Kinds follow the graph contract.
export function variablesOf(graph, catalog, skipTable = '') {
  const out = [{ id: 'initiator', label: 'Người gửi', kind: 'string' }]
  const start = graph.nodes.find((n) => n.kind === 'start')
  for (const f of start?.props.fields ?? []) if (f.type !== 'file') out.push({ id: f.id, label: f.name || f.id, kind: FIELD_KIND[f.type] ?? 'string' })
  for (const l of graph.lookups) {
    out.push({ id: `${l.name}_found`, label: `${l.name}: có dữ liệu`, kind: 'boolean' })
    const cols = catalog.sources.find((s) => s.view === l.view)?.cot ?? {}
    for (const [c, def] of Object.entries(cols)) out.push({ id: `${l.name}_${c}`, label: `${l.name}: ${def.nhan ?? c}`, kind: def.kieu === 'number' ? 'number' : 'string' })
  }
  for (const t of graph.tables) {
    if (t.key === skipTable || t.role !== 'value') continue
    for (const o of t.outputs) if (o.name) out.push({ id: o.name, label: `${t.name}: ${o.name}`, kind: o.type })
  }
  return out
}

// Table rows are r1..rn by position (graph contract), so every add or remove renumbers.
export const renumber = (rows) => rows.map((r, i) => ({ ...r, id: `r${i + 1}` }))
