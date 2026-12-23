// SPDX-License-Identifier: Apache-2.0
// Pages and register link at deployment, for a canvas graph; the link alone for a BPMN package. The Studio has its own release path (studio/generic.ts).
import type { gw as platformGw } from '../infra/platform.ts'
import type { Workspace } from '../studio/workspace.ts'
import { flowOf, reachOf, resolveApp } from '../studio/app.ts'
import { workspaceOf } from '../studio/workspace.ts'
import type { CanvasFinding, CanvasGraph } from '../canvas/types.ts'
import { HttpError } from '../errors.ts'
import { byTag, dataObjects, fieldKindsOf, NS, parseXml, startForm } from '../workflow/bpmn.ts'
import { personalOf } from '../workflow/cong-khai.ts'
import { allowRecordLink, checkRecordLink, covers, type Grant, type LinkProblem, type StartField } from './link.ts'
import type { Book } from './model.ts'

type Gw = (token: string, path: string, opts?: Parameters<typeof platformGw>[2]) => Promise<unknown>
// id: absent only in tests that deploy without a register.
type Publisher = { id?: string }

async function problemsOf(gw: Gw, svc: string, user: Publisher, key: string, workspace: Workspace | undefined, start: StartField[], personal: string[]): Promise<LinkProblem[]> {
  const link = workspace?.record
  if (!link) return []
  const [books, grants] = await Promise.all([
    gw(svc, '/data/register_book?id=eq.' + link.register) as Promise<Book[]>,
    gw(svc, '/data/register_workflow?select=owner,columns&book=eq.' + link.register + '&process_key=eq.' + encodeURIComponent(key)) as Promise<Grant[]>,
  ])
  // Someone else's register looks the same as a missing one, unless its owner already opened these columns to this process.
  const book = books.find((b) => b.owner === user.id || covers(b, grants, link))
  return checkRecordLink(workspace, start, book, personal)
}

// What stops the application of a graph: its pages first, then the register link unless a page finding already names the cause.
// Codes and jsonPath match the web's own list (features/canvas/model/app-workspace.ts).
export async function applicationFindings(gw: Gw, svc: string, user: Publisher, graph: CanvasGraph): Promise<CanvasFinding[]> {
  const start = graph.nodes.find((n) => n.kind === 'start')
  const fields = start?.props.fields ?? []
  const pages = graph.process.workspace ? resolveApp(flowOf(graph), graph.process.workspace, reachOf(graph)).findings : []
  const named = new Set(pages.filter((f) => f.page === 'create' && !f.block).map((f) => f.field ?? f.code))
  const problems = await problemsOf(gw, svc, user, graph.process.key, graph.process.workspace, fields, fields.filter((f) => f.personal).map((f) => f.id))
  return [
    ...pages.map((f): CanvasFinding => ({ severity: f.level === 'block' ? 'error' : 'warning', code: 'app-' + f.code, message: f.message, node: null,
      jsonPath: ['pages', f.page, f.block].filter(Boolean).join('.'), ...(f.field && { field: f.field }) })),
    ...problems.filter((p) => !named.has(p.field ?? p.code)).map(({ code, message, field }): CanvasFinding =>
      ({ severity: 'error', code: 'record-' + code, message, ...(start && { node: start.id }), ...(field && { field }) })),
  ]
}

// Refuses a package whose link cannot work; opens nothing.
export async function checkPackageLink(gw: Gw, svc: string, user: Publisher, bpmn: string): Promise<{ key: string; workspace: Workspace } | null> {
  const doc = parseXml(bpmn)
  const objects = dataObjects(doc)
  const workspace = workspaceOf(objects)
  if (!workspace?.record) return null
  const key = byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('id') ?? ''
  const names = new Map(byTag(doc, NS.flowable, 'formProperty').map((p) => [p.getAttribute('id'), p.getAttribute('name')]))
  const kinds = fieldKindsOf(doc)
  const start = startForm(doc).map((f) => ({ ...f, name: names.get(f.id) ?? f.id, type: kinds[f.id] ?? (f.id === 'attachment' ? 'file' : f.type) }))
  const problems = await problemsOf(gw, svc, user, key, workspace, start, Object.keys(personalOf(objects)))
  if (problems.length) throw new HttpError(400, problems.map((p) => p.message).join('; '))
  return { key, workspace }
}

// Right before a package goes live.
export async function allowPackageLink(gw: Gw, svc: string, user: Publisher, bpmn: string): Promise<void> {
  const linked = await checkPackageLink(gw, svc, user, bpmn)
  if (linked) await allowRecordLink(gw as typeof platformGw, svc, { id: user.id ?? '' }, linked.workspace, linked.key)
}
