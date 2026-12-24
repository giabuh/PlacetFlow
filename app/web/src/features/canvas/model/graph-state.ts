// SPDX-License-Identifier: Apache-2.0
// The canvas screen's store: the graph with undo and redo, the selection and the server's last answer. Plain JS, no Vue.
import { applyOps } from './ops.ts'
import { groupNodeId, groupsOf, isGroupNode } from './groups.ts'
import type { CanvasDataMap, CanvasDiagram, CanvasFinding, CanvasGraph, CanvasViewOnly, GraphOp } from './types.ts'

export type GraphStateInit = {
  graph: CanvasGraph
  viewOnly?: CanvasViewOnly | null
  diagram?: CanvasDiagram | null
}

export type GraphStateSnapshot = Readonly<{
  graph: CanvasGraph
  selection: string[]
  viewOnly: CanvasViewOnly | null
  diagram: CanvasDiagram | null
  findings: CanvasFinding[]
  dataMap: CanvasDataMap | null
  canUndo: boolean
  canRedo: boolean
}>

export type GraphStateListener = (snap: GraphStateSnapshot, meta: { committed: boolean }) => void

export type GraphState = {
  get: () => GraphStateSnapshot
  onChange: (fn: GraphStateListener) => () => boolean
  dispatch: (ops: GraphOp[] | null | undefined) => boolean
  undo: () => boolean
  redo: () => boolean
  swap: (g: CanvasGraph) => boolean
  select: (id: string | null | undefined) => boolean
  toggle: (id: string) => boolean
  selectMany: (ids: string[] | null | undefined) => boolean
  clear: () => boolean
  adopt: (g: CanvasGraph) => boolean
  setAnswer: (ans: { findings: CanvasFinding[]; dataMap: CanvasDataMap | null }) => boolean
  replace: (init: GraphStateInit) => boolean
}

const CAP = 100

export function createGraphState({ graph, viewOnly = null, diagram = null }: GraphStateInit): GraphState {
  let s!: {
    graph: CanvasGraph
    selection: string[]
    viewOnly: CanvasViewOnly | null
    diagram: CanvasDiagram | null
    findings: CanvasFinding[]
    dataMap: CanvasDataMap | null
  }
  let past: CanvasGraph[] = []
  let future: CanvasGraph[] = []
  let snap!: GraphStateSnapshot
  const listeners = new Set<GraphStateListener>()

  const reset = (g: CanvasGraph, v: CanvasViewOnly | null, d: CanvasDiagram | null): void => {
    s = { graph: g, selection: [], viewOnly: v, diagram: d, findings: [], dataMap: null }
    past = []
    future = []
  }
  // A collapsed group is a node of the board (`group:<id>`), so it can be selected; an expanded one has no such node.
  const known = (want: string[] = []): Set<string> => {
    const all = new Set([...s.graph.nodes, ...s.graph.edges, ...s.graph.notes].map((x) => x.id))
    if (want.some(isGroupNode)) for (const g of groupsOf(s.graph)) if (g.collapsed) all.add(groupNodeId(g.id))
    return all
  }
  // The selection is a list of ids; an id the graph no longer has drops out.
  const keepSelection = (): void => {
    const all = known(s.selection)
    if (s.selection.some((id) => !all.has(id))) s.selection = s.selection.filter((id) => all.has(id))
  }
  // What was found about a step or a line speaks of nothing once an edit took it out; the next answer comes a moment later.
  const change = (next: CanvasGraph): void => {
    const now = new Set([...next.nodes, ...next.edges].map((x) => x.id)), gone = new Set([...s.graph.nodes, ...s.graph.edges].map((x) => x.id).filter((id) => !now.has(id)))
    if (gone.size) s.findings = s.findings.filter((f) => !gone.has(f.node!) && !gone.has(f.edge!))
    s.graph = next
    keepSelection()
  }
  const build = (): void => {
    snap = Object.freeze({ ...s, canUndo: past.length > 0, canRedo: future.length > 0 })
  }
  const emit = (committed: boolean): boolean => {
    build()
    for (const fn of [...listeners]) fn(snap, { committed })
    return true
  }

  reset(graph, viewOnly, diagram)
  build()

  return {
    get: () => snap,
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    dispatch(ops) {
      // An empty list is no edit: no undo step, no committed change, no draft.
      if (s.viewOnly !== null || !ops?.length) return false
      let next: CanvasGraph
      try {
        next = applyOps(s.graph, ops)
      } catch (err) {
        console.warn('canvas: op refused', (err as Error).message)
        return false
      }
      past.push(s.graph)
      if (past.length > CAP) past.shift()
      future = []
      change(next)
      return emit(true)
    },
    undo() {
      if (!past.length) return false
      future.push(s.graph)
      change(past.pop()!)
      return emit(true)
    },
    redo() {
      if (!future.length) return false
      past.push(s.graph)
      change(future.pop()!)
      return emit(true)
    },
    // A wholesale new graph as one committed undo entry (Decision 7): the assistant's hand-off and a "?" chip remap.
    swap(g) {
      if (s.viewOnly !== null) return false
      past.push(s.graph)
      if (past.length > CAP) past.shift()
      future = []
      change(g)
      return emit(true)
    },
    select(id) {
      s.selection = id ? [id] : []
      return emit(false)
    },
    toggle(id) {
      s.selection = s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id]
      return emit(false)
    },
    selectMany(ids) {
      const all = known(ids ?? [])
      s.selection = [...new Set(ids ?? [])].filter((id) => all.has(id))
      return emit(false)
    },
    clear() {
      s.selection = []
      return emit(false)
    },
    adopt(g) {
      s.graph = g
      keepSelection()
      return emit(false)
    },
    setAnswer({ findings, dataMap }) {
      s.findings = findings
      s.dataMap = dataMap
      return emit(false)
    },
    replace({ graph: g, viewOnly: v = null, diagram: d = null }) {
      reset(g, v, d)
      return emit(false)
    },
  }
}
