// SPDX-License-Identifier: Apache-2.0
// Graph ops (spec 10.1, plan Decision 1): applyOps never mutates its input; the helpers build op lists for the editor.
import { nextId, usedIds, ISSUE } from './contract.ts'
import { chainOf, autoKey } from './groups.ts'
import type { CanvasEdge, CanvasGraph, CanvasNode, CanvasNodeTimer, CanvasPoint, CanvasTable, GraphOp, RuleNode } from './types.ts'

const bad: (reason: string) => never = (reason) => { throw new Error(`op: ${reason}`) }
const PROCESS_ROOTS = ['process', 'lookups', 'screening', 'document', 'layout', 'notes', 'groups', 'ungrouped']
const NODE_ROOTS = ['position', 'size', 'name', 'doc', 'timer', 'parts', 'props']
const NOTE_ROOTS = ['text', 'position', 'size', 'attachedTo', 'linkId']
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype'])

function setPath(target: unknown, path: string, value: unknown, roots?: string[]): void {
  const keys = path.split('.')
  if (keys.some((k) => k === '' || UNSAFE.has(k)) || (roots && !roots.includes(keys[0]))) bad(`path ${path}`)
  let at: unknown = target
  for (const k of keys.slice(0, -1)) {
    if (at === null || typeof at !== 'object' || !Object.hasOwn(at, k)) bad(`path ${path}`)
    at = (at as Record<string, unknown>)[k]
  }
  const last = keys.at(-1)!
  // Arrays take indexes only; an inherited name (length, toString) is never a target.
  if (at === null || typeof at !== 'object' || (Array.isArray(at) ? !/^\d+$/.test(last) : last in at && !Object.hasOwn(at, last))) bad(`path ${path}`)
  ;(at as Record<string, unknown>)[last] = value
}

function dropEdge(g: CanvasGraph, id: string): void {
  const i = g.edges.findIndex((e) => e.id === id)
  if (i < 0) bad(`no edge ${id}`)
  const [e] = g.edges.splice(i, 1)
  const src = g.nodes.find((n) => n.id === e.source)
  if (src?.timer?.edge === id) src.timer.edge = null
}

const STEP = {
  addNode(g: CanvasGraph, { node }: { node: CanvasNode }): void {
    if (usedIds(g).has(node?.id)) bad(`duplicate id ${node?.id}`)
    g.nodes.push(node)
  },
  removeNode(g: CanvasGraph, { id }: { id: string }): void {
    const i = g.nodes.findIndex((n) => n.id === id)
    if (i < 0) bad(`no node ${id}`)
    for (const e of g.edges.filter((x) => x.source === id || x.target === id)) dropEdge(g, e.id)
    g.nodes.splice(i, 1)
    for (const note of g.notes) if (note.attachedTo === id) { note.attachedTo = null; note.linkId = null }
    // A removed block's group dissolves unless the rest is still a manual chain (an auto group is derived again on rebuild);
    // an ungrouped key it started goes too.
    if (g.groups?.some((x) => x.nodes.includes(id))) {
      g.groups = g.groups.flatMap((x) => {
        if (!x.nodes.includes(id)) return [x]
        const order = !x.auto && chainOf(g, x.nodes.filter((m) => m !== id)).order
        return order ? [{ ...x, nodes: order }] : []
      })
    }
    if (g.ungrouped?.includes(autoKey(id))) g.ungrouped = g.ungrouped.filter((k) => k !== autoKey(id))
  },
  addEdge(g: CanvasGraph, { edge }: { edge: CanvasEdge }): void {
    if (usedIds(g).has(edge?.id)) bad(`duplicate id ${edge?.id}`)
    const src = g.nodes.find((n) => n.id === edge.source)
    if (!src || !g.nodes.some((n) => n.id === edge.target)) bad('edge ends at a missing node')
    if (edge.port === 'timer') {
      if (!src.timer) bad(`${src.id} has no timer`)
      src.timer.edge = edge.id
    }
    g.edges.push(edge)
  },
  removeEdge: (g: CanvasGraph, { id }: { id: string }): void => dropEdge(g, id),
  setProps(g: CanvasGraph, { id, path, value }: { id: string; path: string; value: unknown }): void {
    const node = g.nodes.find((n) => n.id === id)
    const target = node ?? g.notes.find((n) => n.id === id)
    if (!target) bad(`no node or note ${id}`)
    if (node && path === 'timer' && value === null) {
      const e = g.edges.find((x) => x.source === id && x.port === 'timer')
      if (e) dropEdge(g, e.id)
    }
    setPath(target, path, value, node ? NODE_ROOTS : NOTE_ROOTS)
  },
  setProcess: (g: CanvasGraph, { path, value }: { path: string; value: unknown }): void => setPath(g, path, value, PROCESS_ROOTS),
  setTable(g: CanvasGraph, { key, path, value }: { key: string; path: string; value: unknown }): void {
    if (value === undefined || (path === '' && value !== null && typeof value !== 'object')) bad('table value')
    const i = g.tables.findIndex((t) => t.key === key)
    if (path !== '') {
      if (i < 0) bad(`no table ${key}`)
      return setPath(g.tables[i], path, value)
    }
    if (value === null) {
      if (i < 0) bad(`no table ${key}`)
      g.tables.splice(i, 1)
    } else if ((value as CanvasTable).key !== key) bad('table key')
    else if (i < 0) g.tables.push(value as CanvasTable)
    else g.tables[i] = value as CanvasTable
  },
}

export function applyOps(graph: CanvasGraph, ops: GraphOp[]): CanvasGraph {
  const g = structuredClone(graph)
  for (const o of ops) {
    if (!Object.hasOwn(STEP, o?.op)) bad(`unknown op ${o?.op}`)
    ;(STEP[o.op] as (g: CanvasGraph, o: GraphOp) => void)(g, o)
  }
  return g
}

export const moveOps = (positions: Record<string, CanvasPoint>): GraphOp[] => Object.entries(positions).map(([id, p]) => ({ op: 'setProps', id, path: 'position', value: { x: p.x, y: p.y } }))

export function connectOps(graph: CanvasGraph, { source, port, target }: { source: string; port: string; target: string }): GraphOp[] {
  const old = graph.edges.find((e) => e.source === source && e.port === port)
  const edge: CanvasEdge = { id: nextId(usedIds(graph), 'f'), source, port, target, label: '' }
  return [...(old ? [{ op: 'removeEdge' as const, id: old.id }] : []), { op: 'addEdge' as const, edge }]
}

const endIds = (graph: CanvasGraph): string[] => graph.nodes.filter((n) => n.kind === 'end').map((n) => n.id)

export function cannotRemove(graph: CanvasGraph, ids: string[]): string | null {
  if (ids.some((id) => graph.nodes.find((n) => n.id === id)?.kind === 'start')) return 'Không xóa được bước Người gửi nộp hồ sơ'
  const ends = endIds(graph)
  return ends.length > 0 && ends.every((id) => ids.includes(id)) ? 'Quy trình cần ít nhất một kết quả' : null
}

export function removeOps(graph: CanvasGraph, ids: string[]): GraphOp[] {
  const gone = new Set(ids)
  const ends = endIds(graph)
  // Keep the first end (graph order) when the request would remove them all.
  if (ends.every((id) => gone.has(id))) gone.delete(ends[0])
  const nodes = graph.nodes.filter((n) => gone.has(n.id) && n.kind !== 'start')
  const out: GraphOp[] = nodes.map((n) => ({ op: 'removeNode', id: n.id }))
  const dying = new Set(nodes.map((n) => n.id))
  for (const e of graph.edges) if (gone.has(e.id) && !dying.has(e.source) && !dying.has(e.target)) out.push({ op: 'removeEdge', id: e.id })
  // A document left without an Issue block is a template-missing error nobody can fix.
  const tables = nodes.filter((n): n is RuleNode => n.kind === 'rule' && graph.tables.some((t) => t.key === n.props.table)).map((n) => n.props.table)
  for (const key of new Set(tables)) {
    if (!graph.nodes.some((n) => ((n.props as { table?: string }).table === key || n.parts?.dmn?.table === key) && !dying.has(n.id))) out.push({ op: 'setTable', key, path: '', value: null })
  }
  const emptied = (test: (n: CanvasNode) => boolean): boolean => nodes.some(test) && !graph.nodes.some((n) => test(n) && !dying.has(n.id))
  if (graph.document !== null && emptied((n) => ISSUE.has(n.kind))) out.push({ op: 'setProcess', path: 'document', value: null })
  if (graph.screening !== null && emptied((n) => n.kind === 'screening')) out.push({ op: 'setProcess', path: 'screening', value: null })
  return out
}

export const setTimerOps = (node: CanvasNode, timer: CanvasNodeTimer | null): GraphOp[] => [{ op: 'setProps', id: node.id, path: 'timer', value: timer }]
