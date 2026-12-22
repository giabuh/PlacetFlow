// SPDX-License-Identifier: Apache-2.0
// The register link at deployment, for a canvas graph and for a BPMN package. The Studio has its own release path (studio/generic.ts).
import type { gw as platformGw } from '../infra/platform.ts'
import type { Workspace } from '../studio/workspace.ts'
import { workspaceOf } from '../studio/workspace.ts'
import type { CanvasFinding, CanvasGraph } from '../canvas/types.ts'
import { HttpError } from '../errors.ts'
import { byTag, dataObjects, deviceFieldsOf, NS, parseXml, startForm } from '../workflow/bpmn.ts'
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

export async function graphLinkFindings(gw: Gw, svc: string, user: Publisher, graph: CanvasGraph): Promise<CanvasFinding[]> {
  const start = graph.nodes.find((n) => n.kind === 'start')
  const fields = start?.props.fields ?? []
  const problems = await problemsOf(gw, svc, user, graph.process.key, graph.process.workspace, fields, fields.filter((f) => f.personal).map((f) => f.id))
  return problems.map(({ code, message, field }) => ({ severity: 'error', code: 'record-' + code, message, ...(start && { node: start.id }), ...(field && { field }) }))
}

// Refuses a package whose link cannot work; opens nothing.
export async function checkPackageLink(gw: Gw, svc: string, user: Publisher, bpmn: string): Promise<{ key: string; workspace: Workspace } | null> {
  const doc = parseXml(bpmn)
  const objects = dataObjects(doc)
  const workspace = workspaceOf(objects)
  if (!workspace?.record) return null
  const key = byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('id') ?? ''
  const names = new Map(byTag(doc, NS.flowable, 'formProperty').map((p) => [p.getAttribute('id'), p.getAttribute('name')]))
  const devices = deviceFieldsOf(doc)
  const start = startForm(doc).map((f) => ({ ...f, name: names.get(f.id) ?? f.id, type: devices[f.id] ?? (f.id === 'attachment' ? 'file' : f.type) }))
  const problems = await problemsOf(gw, svc, user, key, workspace, start, Object.keys(personalOf(objects)))
  if (problems.length) throw new HttpError(400, problems.map((p) => p.message).join('; '))
  return { key, workspace }
}

// Right before a package goes live.
export async function allowPackageLink(gw: Gw, svc: string, user: Publisher, bpmn: string): Promise<void> {
  const linked = await checkPackageLink(gw, svc, user, bpmn)
  if (linked) await allowRecordLink(gw as typeof platformGw, svc, { id: user.id ?? '' }, linked.workspace, linked.key)
}
