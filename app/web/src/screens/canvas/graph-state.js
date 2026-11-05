// SPDX-License-Identifier: Apache-2.0
// The canvas screen's store: the graph with undo and redo, the selection and the server's last answer. Plain JS, no Vue.
import { applyOps } from './ops.js'

const CAP = 100

export function createGraphState({ graph, viewOnly = null, diagram = null }) {
  let s
  let past = []
  let future = []
  let snap
  const listeners = new Set()

  const reset = (g, v, d) => {
    s = { graph: g, selection: null, viewOnly: v, diagram: d, findings: [], dataMap: null }
    past = []
    future = []
  }
  const exists = (id) => id !== null && [...s.graph.nodes, ...s.graph.edges, ...s.graph.notes].some((x) => x.id === id)
  const keepSelection = () => { if (!exists(s.selection)) s.selection = null }
  const build = () => {
    snap = Object.freeze({ ...s, canUndo: past.length > 0, canRedo: future.length > 0 })
  }
  const emit = (committed) => {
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
      let next
      try {
        next = applyOps(s.graph, ops)
      } catch (err) {
        console.warn('canvas: op refused', err.message)
        return false
      }
      past.push(s.graph)
      if (past.length > CAP) past.shift()
      future = []
      s.graph = next
      keepSelection()
      return emit(true)
    },
    undo() {
      if (!past.length) return false
      future.push(s.graph)
      s.graph = past.pop()
      keepSelection()
      return emit(true)
    },
    redo() {
      if (!future.length) return false
      past.push(s.graph)
      s.graph = future.pop()
      keepSelection()
      return emit(true)
    },
    // A wholesale new graph as one committed undo entry (Decision 7): the assistant's hand-off and a "?" chip remap.
    swap(g) {
      if (s.viewOnly !== null) return false
      past.push(s.graph)
      if (past.length > CAP) past.shift()
      future = []
      s.graph = g
      keepSelection()
      return emit(true)
    },
    select(id) {
      s.selection = id ?? null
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
