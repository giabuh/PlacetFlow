// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_LABELS } from '../builder/build.ts'
import { resolveOperation } from '../plugins/operations.ts'
import type { CanvasGraph, CanvasNode, CanvasTryRunInput, CanvasTypedVar, TryDatum, TryFrame } from './types.ts'

// Only project the values relevant to this visit. Never serialize the engine variable bag,
// plugin configuration, personal intake derivatives or connection material to the browser.
export function inspectStep(graph: CanvasGraph, node: CanvasNode, run: CanvasTryRunInput, visit: number,
  vars: Map<string, CanvasTypedVar>, label: (id: string) => string) {
  const frame: TryFrame = { node: node.id, visit, input: [], output: [], why: '', port: null }
  const privateFields = new Set(graph.nodes.flatMap(n => n.kind === 'start' || n.kind === 'staff'
    ? n.props.fields.filter(f => f.personal).map(f => f.id) : []))
  const hidden = (name: string) => name === 'initiator' || privateFields.has(name) ||
    [...privateFields].some(id => name.startsWith(id + '_'))
  const datum = (name: string, value: CanvasTypedVar['value'], title?: string): TryDatum => ({
    label: title || label(name) || name,
    value: hidden(name) ? 'Đã ẩn' : value,
  })
  const read = (name: string, title?: string) => {
    const v = vars.get(name)
    if (v) frame.input.push(datum(name, v.value, title))
  }
  const operation = node.kind === 'plugin'
    ? resolveOperation(run.plugins?.get(`plugin.${node.props.plugin}.v${node.props.major}`), node.props) : undefined
  if (node.kind === 'start') {
    for (const f of node.props.fields) read(f.id, f.name)
    frame.output = [...frame.input]
  } else if (node.kind === 'lookup') {
    for (const l of graph.lookups) {
      read(l.from)
      for (const v of vars.values()) if (v.name.startsWith(l.name + '_')) frame.output.push(datum(v.name, v.value))
    }
  } else if (node.kind === 'branch') {
    const names = new Set(node.props.rows.flatMap(row => row.when.flatMap(c => c.ref ? [c.var, c.ref] : [c.var])))
    for (const name of names) read(name)
  } else if (node.kind === 'rule') {
    for (const f of graph.tables.find(t => t.key === node.props.table)?.inputs ?? []) read(f.var, f.label)
  } else if (node.kind === 'plugin' && operation) {
    for (const f of operation.reads) read(node.props.inputs[f.id], f.label)
    frame.options = operation.ports
  } else if (node.kind === 'approval' || node.kind === 'approvalTask') {
    frame.options = node.props.decisions.map(id => ({ id, label: DEFAULT_LABELS[id] }))
    read('title')
  } else if (node.kind === 'staff') {
    for (const f of node.props.fields) {
      const value = run.staffValues?.[node.id]?.[f.id]
      if (typeof value === 'string' || typeof value === 'number') frame.input.push(datum(f.id, value, f.name))
    }
  } else if (node.kind === 'write') {
    for (const f of node.props.fields) if (f.from) read(f.from, f.column)
  } else if (node.kind === 'end') {
    frame.output.push({ label: 'Kết quả', value: node.props.outcome === 'approved' ? 'Chấp nhận' : 'Từ chối' })
  }
  const writes: CanvasTypedVar[] = []
  function record(v: CanvasTypedVar) {
    writes.push(v)
    const field = operation?.writes.find(f => v.name === `pl_${node.id}_${f.id}`)
    if (operation && !field) return // the port is shown separately
    frame.output.push(datum(v.name, v.value, field?.label))
  }
  return { frame, writes, record }
}
