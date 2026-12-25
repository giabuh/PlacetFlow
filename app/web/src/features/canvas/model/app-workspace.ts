// SPDX-License-Identifier: Apache-2.0
// The application side of the open graph: settings, generated pages and their findings. Everything is derived from the graph
// or returned as ops for it, so the Canvas keeps one draft and one undo history.
import { flowOf, reachOf, repair, resolveApp, type App, type AppFinding } from '../../../../../server/studio/app.ts'
import type { ApplicationTemplate } from '../../../../../server/studio/templates.ts'
import { defaultWorkspace, isWorkspace, type Workspace } from '../../../../../server/studio/workspace.ts'
import { cleanText } from './text.ts'
import { headGaps, headOps } from './head.ts'
import { applyOps } from './ops.ts'
import type { CanvasCatalog, CanvasFinding, CanvasFixOp, CanvasGraph } from './types.ts'

// link: the register link of the application, which is set in the settings and not on a page.
export type PageRef = { page: string; block?: string; link?: boolean }
export type AppCanvasFinding = CanvasFinding & { at: PageRef }

export const workspaceIn = (graph: CanvasGraph): Workspace => graph.process.workspace ?? defaultWorkspace()
export const appOf = (graph: CanvasGraph): App => resolveApp(flowOf(graph), graph.process.workspace)

// A new process follows its name, as a bundled template does: a second application from one template must not take over the first.
// starters null: everyone. A step null: the head of the sender's unit.
export function graphFromTemplate(template: ApplicationTemplate, manager: string, starters: string | string[] | null, steps: (string | null)[], catalog: CanvasCatalog = {}): CanvasGraph {
  const made = template.create({ manager, starter: manager, steps: steps.map((s) => s || manager) })
  const graph: CanvasGraph = { ...made, process: { ...made.process, starters: starters === null ? null : [starters].flat(), key: '', keySource: 'name' } }
  return template.steps.reduce<CanvasGraph>((g, s, i) => {
    if (steps[i] === '') return applyOps(g, [{ op: 'setProps', id: s.id, path: 'props.groups', value: null }]) // chosen later: the step asks for it
    if (steps[i] !== null) return g
    const ops = headOps(g, catalog, s.id)
    if (!ops) throw new Error(headGaps(catalog)[0]?.text ?? `Chọn nhóm cho bước “${s.name}”.`)
    return applyOps(g, ops)
  }, graph)
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const replaceOps = (graph: CanvasGraph, next: Workspace): CanvasFixOp[] =>
  same(next, workspaceIn(graph)) ? [] : [{ op: 'setProcess', path: 'process.workspace', value: next }]

// [] when nothing changes; null when the contract refuses the result, which must never reach the draft.
export function workspaceOps(graph: CanvasGraph, patch: Partial<Workspace>): CanvasFixOp[] | null {
  // Through JSON: a value from a component can hold a reactive proxy, which the store cannot clone.
  const next = JSON.parse(JSON.stringify({ ...workspaceIn(graph), ...patch })) as Workspace
  next.subject = cleanText(next.subject).trim()
  next.create = cleanText(next.create).trim()
  return isWorkspace(next) ? replaceOps(graph, next) : null
}

export const repairOps = (graph: CanvasGraph): CanvasFixOp[] => replaceOps(graph, repair(flowOf(graph), workspaceIn(graph)))

const idOf = (f: AppFinding): string => [f.code, f.page, f.block ?? '', f.field ?? ''].join('|')

// The same shape as the server's findings, so the list, the counter and the deploy button treat them alike.
export function appFindings(graph: CanvasGraph): AppCanvasFinding[] {
  const flow = flowOf(graph), reach = reachOf(graph)
  const { findings } = resolveApp(flow, graph.process.workspace, reach)
  if (!findings.length) return []
  const ops = repairOps(graph)
  const left = new Set(ops.length ? resolveApp(flow, repair(flow, workspaceIn(graph)), reach).findings.map(idOf) : findings.map(idOf))
  return findings.map((f) => ({
    severity: f.level === 'block' ? 'error' : 'warning', code: `app-${f.code}`, message: f.message, node: null,
    jsonPath: ['pages', f.page, f.block].filter(Boolean).join('.'),
    ...(f.field && { field: f.field }), ...(!left.has(idOf(f)) && { fix: { id: 'app-repair', label: 'Sửa giúp', ops } }),
    at: { page: f.page, ...(f.block && { block: f.block }) },
  }))
}
