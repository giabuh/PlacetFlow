// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What a lookup may be keyed by ("Tra theo") and its key column; shared by the lookup editor and the read-only summary.
import { T } from '../../../core/terms.ts'
import { byOrder, columnsIn } from './lookup-columns.ts'
import { KEY_MEANING, columnFitsKey, fieldFitsKey } from '../model/lookup-key.ts'
import { STALE, UNNAMED_FIELD, sourceColumnLabel } from '../model/labels.ts'
import { labelCtx, labelsFor } from '../model/label-ctx.ts'

export const sourceIn = (catalog, view) => catalog.sources.find((s) => s.view === view)
// A source with no thu_tu 1 column falls back to its first; the lookup-key-column finding then reports it.
export function keyOf(catalog, view) {
  const cols = columnsIn(sourceIn(catalog, view))
  return cols.find((c) => c.thu_tu === 1) ?? cols[0]
}
const startFieldsOf = (graph) => graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? []

// A personal source is read only for the sender, or by a column that came from the sender.
// Only values that can match the source's key column are offered (the column's kind, the field's kind and meaning).
function candidates(graph, catalog, i) {
  const sorted = byOrder(graph.lookups)
  const ctx = labelCtx(catalog)
  const key = keyOf(catalog, sorted[i].view)
  const personal = sourceIn(catalog, sorted[i].view)?.ca_nhan !== false
  const options = [{ value: 'initiator', label: T('nguoiGui') }]
  if (!personal) for (const f of startFieldsOf(graph)) if (f.required && f.type !== 'file' && fieldFitsKey(f, key)) options.push({ value: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD })
  const fromSender = new Set(['initiator'])
  for (const l of sorted.slice(0, i)) {
    const source = sourceIn(catalog, l.view)
    const sameSource = l.view === sorted[i].view // its key column read back is the same row, so it is not offered
    const traced = fromSender.has(l.from)
    for (const c of columnsIn(source)) {
      const value = `${l.name}_${c.id}`
      if (traced) fromSender.add(value)
      if ((traced || !personal) && !sameSource && columnFitsKey(c, key)) options.push({ value, label: sourceColumnLabel(ctx, l.view, c.id) })
    }
  }
  return options
}
// What the earlier lookups of the same source already read by: tracing it again by the same value adds nothing.
const usedBefore = (graph, i) => {
  const sorted = byOrder(graph.lookups)
  return new Set(sorted.slice(0, i).filter((l) => l.view === sorted[i].view).map((l) => l.from))
}
export function fromOptions(graph, catalog, i) {
  const used = usedBefore(graph, i)
  return candidates(graph, catalog, i).filter((o) => !used.has(o.value))
}
// The options a new lookup of `view` appended at the end would have.
export function newFromOptions(graph, catalog, view) {
  const order = Math.max(0, ...graph.lookups.map((l) => l.order)) + 1
  const g = { ...graph, lookups: [...graph.lookups, { order, name: '', view, column: '', from: 'initiator' }] }
  return fromOptions(g, catalog, graph.lookups.length)
}
// A "Tra theo" value that is no longer offered reads by its label if that still resolves, else as old data.
export function fromChoices(graph, catalog, i, cur) {
  const o = fromOptions(graph, catalog, i)
  if (o.some((x) => x.value === cur)) return o
  const dup = usedBefore(graph, i).has(cur) && candidates(graph, catalog, i).find((x) => x.value === cur)
  if (dup) return [...o, { value: cur, label: `${dup.label} (trùng với lần tra ở trên)` }]
  const known = labelsFor(graph, catalog)(cur)
  return [...o, { value: cur, label: known === STALE ? STALE : `${known} (không còn dùng được)` }]
}
// A shared source keyed by a column the sender fills in (the start field with that meaning) reads by that field; otherwise by the sender.
export function defaultFrom(graph, catalog, view) {
  const key = keyOf(catalog, view)
  const field = sourceIn(catalog, view)?.ca_nhan === false && startFieldsOf(graph).find((f) => f.meaning && f.meaning === KEY_MEANING[key?.id] && f.required && f.type !== 'file')
  const preferred = field ? field.id : 'initiator'
  const opts = newFromOptions(graph, catalog, view)
  return opts.length === 0 || opts.some((o) => o.value === preferred) ? preferred : opts[0].value
}
