// SPDX-License-Identifier: Apache-2.0
// Pure translation of Vue Flow change events and key presses into canvas graph ops. Never returns an empty op list.
import { PALETTE, blockToken, livePlugins, newBlockOps } from './blocks.ts'
import { NODE_SIZE } from './contract.ts'
import { insertOnEdgeOps, insertOnPortOps, nearestEdge, nearestFreePort, type FreePort } from './insert.ts'
import { connectOps, moveOps, removeOps } from './ops.ts'
import { baseOf, deleteTarget, edgeOfCopy, isCopy, notePlaces, shownBoxes } from './copies.ts'
import { splitEnds } from './layout.ts'
import { expandGroups, groupNodeId, groupsOf, isGroupNode } from './groups.ts'
import type { CanvasGraph, CanvasPoint, GraphOp, Rect, Viewport, ViewportSize } from './types.ts'

export type NodeChangeLike = {
  id: string
  type: string
  dragging?: boolean
  position?: CanvasPoint
}

export type EdgeChangeLike = {
  id: string
  type: string
}

export type KeyboardEventLike = {
  key?: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  defaultPrevented?: boolean
  target?: { closest?: (sel: string) => unknown } | EventTarget | null
}

export type DropTarget = {
  edge?: string | null
  port?: FreePort | null
  at?: CanvasPoint
}

export type DropOpsOptions = {
  edgePaths?: Record<string, CanvasPoint[]>
  portPoints?: Record<string, CanvasPoint>
  target?: DropTarget | null
}

const STEP = 20
const ARROW: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }
const orNull = (ops: GraphOp[]): GraphOp[] | null => (ops.length ? ops : null)

// Notes have no remove op: the list is written back without them (Decision 6). It goes before any block removal, which
// clears the links of the notes still in the list; written after, it would put a removed block's link back.
const noteRemoveOps = (graph: CanvasGraph, ids: string[]): GraphOp[] => {
  const gone = new Set(ids)
  return graph.notes.some((n) => gone.has(n.id)) ? [{ op: 'setProcess', path: 'notes', value: graph.notes.filter((n) => !gone.has(n.id)) }] : []
}

// A drag-end change carries no position in Vue Flow 1.48, so the final one comes from `nodes`, the Vue Flow store's
// getNodes (already updated by the in-flight changes of the same drag). Notes move and go like blocks.
export function opsFromNodeChanges(graph: CanvasGraph, changes: NodeChangeLike[], nodes: { id: string; position?: CanvasPoint }[] = []): GraphOp[] | null {
  const moved: Record<string, CanvasPoint> = {}
  const gone: string[] = []
  const groups = changes.some((c) => isGroupNode(c.id)) ? groupsOf(graph) : []
  for (const c of changes) {
    // A collapsed group is one board node: removing it removes its members, dragging it moves them all by the same step.
    if (isGroupNode(c.id)) {
      const g = groups.find((x) => groupNodeId(x.id) === c.id)
      const first = g && graph.nodes.find((n) => n.id === g.nodes[0])
      if (!first) continue
      if (c.type === 'remove') gone.push(...g.nodes)
      else if (c.type === 'position' && c.dragging === false) {
        const at = c.position ?? nodes.find((n) => n.id === c.id)?.position
        if (!at) continue
        const dx = Math.round(at.x) - first.position.x
        const dy = Math.round(at.y) - first.position.y
        if (dx || dy) for (const id of g.nodes) { const m = graph.nodes.find((n) => n.id === id)!; moved[id] = { x: m.position.x + dx, y: m.position.y + dy } }
      }
      continue
    }
    // A copy never moves; removing it removes the one edge it stands for, never its end.
    if (isCopy(c.id)) { if (c.type === 'remove') gone.push(edgeOfCopy(c.id)!); continue }
    const node = graph.nodes.find((n) => n.id === c.id) ?? graph.notes.find((n) => n.id === c.id)
    if (!node) continue
    if (c.type === 'remove') gone.push(c.id)
    else if (c.type === 'position' && c.dragging === false) {
      const at = c.position ?? nodes.find((n) => n.id === c.id)?.position
      if (!at) continue
      const p = { x: Math.round(at.x), y: Math.round(at.y) }
      if (p.x !== node.position.x || p.y !== node.position.y) moved[c.id] = p
    }
  }
  return orNull([...noteRemoveOps(graph, gone), ...removeOps(graph, gone), ...moveOps(moved)])
}

export function opsFromEdgeChanges(graph: CanvasGraph, changes: EdgeChangeLike[]): GraphOp[] | null {
  return orNull(removeOps(graph, changes.filter((c) => c.type === 'remove').map((c) => c.id)))
}

export function opsFromConnect(graph: CanvasGraph, { source, sourceHandle, target }: { source: string | null; sourceHandle?: string | null; target: string | null }): GraphOp[] | null {
  // From a group's port: its last member; onto a group: its first.
  if (isGroupNode(source) || isGroupNode(target)) {
    const groups = groupsOf(graph)
    const end = (id: string | null, at: number): string | null => (isGroupNode(id) ? groups.find((g) => groupNodeId(g.id) === id)?.nodes.at(at) ?? null : id)
    source = end(source, -1)
    target = end(target, 0)
  }
  target = baseOf(target)
  const from = graph.nodes.find((n) => n.id === source)
  if (!from || source === target || !graph.nodes.some((n) => n.id === target)) return null
  if (!sourceHandle) return null
  return connectOps(graph, { source, port: sourceHandle, target } as { source: string; port: string; target: string })
}

export const asList = (selection: string | string[] | null | undefined): string[] => (Array.isArray(selection) ? selection : selection ? [selection] : [])

// Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo.
const historyKey = (event: KeyboardEventLike): 'undo' | 'redo' | null => {
  if (!(event.ctrlKey || event.metaKey)) return null
  const k = event.key?.toLowerCase()
  return k === 'z' ? (event.shiftKey ? 'redo' : 'undo') : k === 'y' ? 'redo' : null
}

// `selection` is the store's list (one id also works). `copy` is the outcome copy last clicked: Delete on it removes only its edge.
export function opsFromKey(graph: CanvasGraph, selection: string | string[] | null | undefined, event: KeyboardEventLike, copy: string | null = null): GraphOp[] | 'undo' | 'redo' | null {
  const mod = event.ctrlKey || event.metaKey
  const h = historyKey(event)
  if (h) return h
  const ids = expandGroups(graph, asList(selection))
  if (mod || !ids.length) return null
  if (event.key === 'Delete' || event.key === 'Backspace') {
    const gone = ids.length === 1 ? [deleteTarget(graph, ids[0], copy)!] : ids
    return orNull([...noteRemoveOps(graph, gone), ...removeOps(graph, gone)])
  }
  const d = ARROW[event.key!]
  if (!d) return null
  // A split end is not drawn and a note on one is drawn at a derived place, so an arrow would move them unseen.
  const hidden = splitEnds(graph)
  const places = notePlaces(graph)
  const moved = ids.filter((id) => !hidden.has(id) && !places[id]).map((id) => graph.nodes.find((n) => n.id === id) ?? graph.notes.find((n) => n.id === id)).filter(Boolean as unknown as <T>(x: T | undefined) => x is T)
  return moved.length ? moveOps(Object.fromEntries(moved.map((n) => [n.id, { x: n.position.x + d[0], y: n.position.y + d[1] }]))) : null
}

// Ctrl/Cmd+C, +V and +D (spec 2026-11-11 §3). Nothing while typing in a field or while a dialog is open.
const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'
const DIALOG = '[role="dialog"], [aria-modal="true"], dialog[open]'
const CLIP: Record<string, 'copy' | 'paste' | 'duplicate'> = { c: 'copy', v: 'paste', d: 'duplicate' }
// A text the person has selected is theirs to copy: Ctrl+C then stays the browser's.
export function clipboardKey(event: KeyboardEventLike, doc: { querySelector?: (sel: string) => unknown } | undefined = globalThis.document, picked: string = globalThis.getSelection?.()?.toString() ?? ''): 'copy' | 'paste' | 'duplicate' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return null
  const action = CLIP[event.key?.toLowerCase()!]
  if (!action || (action === 'copy' && picked !== '') || (event.target as { closest?: (sel: string) => unknown } | null)?.closest?.(FIELD) || doc?.querySelector?.(DIALOG)) return null
  return action
}

// The undo/redo shortcut anywhere on the page (the board has its own handler and marks the event handled): not while typing in a
// field (native undo there), with a dialog open, or after another handler took the key.
export function historyShortcut(event: KeyboardEventLike, doc: { querySelector?: (sel: string) => unknown } | undefined = globalThis.document): 'undo' | 'redo' | null {
  if (event.defaultPrevented || (event.target as { closest?: (sel: string) => unknown } | null)?.closest?.(FIELD) || doc?.querySelector?.(DIALOG)) return null
  return historyKey(event)
}

// Removals are left to the ops, so the graph stays the one source of truth; the rest goes to the Vue Flow store.
export const withoutRemovals = <T extends { type: string }>(changes: T[]): T[] => changes.filter((c) => c.type !== 'remove')

export function opsFromLayout(graph: CanvasGraph, at: Record<string, CanvasPoint>): GraphOp[] | null {
  const moved = [...graph.nodes, ...graph.notes].filter((n) => at[n.id] && (at[n.id].x !== n.position.x || at[n.id].y !== n.position.y))
  return orNull(moveOps(Object.fromEntries(moved.map((n) => [n.id, at[n.id]]))))
}

// Ops for a block dropped at a flow point: on an edge it splits it, near a free port it connects from it, else it is just placed.
// edgePaths: edge id -> sampled points; portPoints: "node:port" -> point. `target` (from dropTarget, null for none) skips
// those tests, so the drop makes exactly the insert its preview showed.
export function dropOps(graph: CanvasGraph, kind: string, point: CanvasPoint, { edgePaths = {}, portPoints = {}, target }: DropOpsOptions = {}): GraphOp[] {
  const edge = target === undefined ? nearestEdge(graph, point, edgePaths) : target?.edge
  const port = target === undefined ? (edge ? null : nearestFreePort(graph, point, portPoints)) : target?.port
  try {
    if (edge) return insertOnEdgeOps(graph, edge, kind).ops
    if (port) return insertOnPortOps(graph, port, kind).ops
  } catch { /* a block with no output cannot split an edge: it is just placed */ }
  return newBlockOps(graph, kind, { x: Math.round(point.x - NODE_SIZE.w / 2), y: Math.round(point.y - NODE_SIZE.h / 2) }).ops
}

export const isBlockKind = (kind: string): boolean => PALETTE(undefined, livePlugins.value).some((g) => !g.disabled && g.blocks.some((b) => blockToken(b) === kind))

// The flow coordinates of the middle of the visible board, rounded.
export const viewCentre = (v: Viewport, size: ViewportSize): CanvasPoint => ({ x: Math.round((size.width / 2 - v.x) / v.zoom), y: Math.round((size.height / 2 - v.y) / v.zoom) })

export const READABLE_ZOOM = 0.9 // 13px labels stay about 12px

// Initial viewport when a process opens: fits the whole graph when it stays readable (>= minZoom), else clamps to minZoom
// and frames from the Start block on the left so block labels stay >= 11px on screen. Bounds are the drawn boxes: outcome
// copies in, split ends out.
export function startViewport(graph: CanvasGraph | null | undefined, size: ViewportSize | null | undefined, { minZoom = READABLE_ZOOM, maxZoom = 1, pad = 64 } = {}): Viewport | null {
  const items = graph ? shownBoxes(graph) : []
  if (!items.length || !size?.width || !size?.height) return null
  const minX = Math.min(...items.map((n) => n.x))
  const minY = Math.min(...items.map((n) => n.y))
  const maxX = Math.max(...items.map((n) => n.x + n.w))
  const maxY = Math.max(...items.map((n) => n.y + n.h))
  const boxW = Math.max(1, maxX - minX)
  const boxH = Math.max(1, maxY - minY)
  const availW = Math.max(1, size.width - 2 * pad)
  const availH = Math.max(1, size.height - 2 * pad)
  const fitZoom = Math.min(availW / boxW, availH / boxH, maxZoom)
  if (fitZoom >= minZoom) {
    const zoom = Math.max(minZoom, Math.floor(fitZoom * 100) / 100)
    return {
      x: Math.round((size.width - boxW * zoom) / 2 - minX * zoom),
      y: Math.round((size.height - boxH * zoom) / 2 - minY * zoom),
      zoom,
    }
  }
  const zoom = minZoom
  const start = items.find((n) => n.kind === 'start') ?? items[0]
  const startCy = start.y + start.h / 2
  return {
    x: Math.round(pad - start.x * zoom),
    y: Math.round(size.height / 2 - startCy * zoom),
    zoom,
  }
}

// How far to pan so a block is fully in view with room for the inspector on the right; null when it already is.
// node is { x, y, w, h } in flow coordinates, viewport { x, y, zoom }, size the board's pixel size.
export function revealShift({ node, viewport: v, size, inspector = 360, pad = 16 }: { node: Rect; viewport: Viewport; size: ViewportSize; inspector?: number; pad?: number }): { dx: number; dy: number } | null {
  const left = node.x * v.zoom + v.x
  const top = node.y * v.zoom + v.y
  const right = left + node.w * v.zoom
  const bottom = top + node.h * v.zoom
  const room = size.width - inspector - pad
  const fit = (lo: number, hi: number, max: number): number => (lo < pad ? pad - lo : hi > max ? Math.max(max - hi, pad - lo) : 0)
  const dx = fit(left, right, room)
  const dy = fit(top, bottom, size.height - pad)
  return dx || dy ? { dx: Math.round(dx), dy: Math.round(dy) } : null
}

// → and Space step a run, but only from the board itself: never from a button, a link or a field that has the focus.
const CONTROL = 'button, a, input, textarea, select, [role="button"], [contenteditable="true"]'
export const isStepKey = (e: KeyboardEventLike, root: unknown): boolean => (e.key === 'ArrowRight' || e.key === ' ') && !(e.target as { closest?: (sel: string) => unknown } | null)?.closest?.(CONTROL) && (e.target === root || !!(e.target as { closest?: (sel: string) => unknown } | null)?.closest?.('.vue-flow'))
// A pan or a zoom, not a click: the pointer moved more than 4px while down, or a press on the zoom buttons.
export const isPan = (down: CanvasPoint | null | undefined, e: { clientX: number; clientY: number }): boolean => !!down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4
