// SPDX-License-Identifier: Apache-2.0
// Process administration: who may administer, the health of a process, and refusing an upload over another group's process.
import { HttpError } from '../errors.ts'
import { parseXml, byTag, NS } from './bpmn.ts'
import { ADMIN_ROLE, NOT_ADMIN, uploadRefusal } from './ownership.ts'
import { managersOf } from './definitions.ts'
import { definitionsInUse, managersFrom } from '../studio/generic-active.ts'
import { formatTechnicalError } from './workers.ts'
import type { DeadLetterJob, FlowableJob, FlowablePage, FlowableProcessDefinition, FlowableVariable, GwCall, LogFn, ProcessHealth, RoleRow, UploadedFile } from './types.ts'

const enc = encodeURIComponent
// Each administrator sees and changes only the processes their groups manage (quanLyNhom, spec §5.7).
export const requireAdmin = (user: { roles: readonly string[] }): void => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, NOT_ADMIN) }
const DAY_MS = 864e5

// Maps both new and legacy Flowable exceptionMessage strings to the fixed operational message (with HTTP status when present).
export function sanitizeJobError(msg: unknown): string | null {
  if (!String(msg ?? '').trim()) return null
  return formatTechnicalError(msg)
}

export function processAdmin(ctx: { gw: GwCall; definitionXml: (svc: string, definitionId: string) => Promise<Document> }) {
const { gw, definitionXml } = ctx

// Nothing else tells anyone that a process has left requests where nobody sees them. Dead letters count every version,
// since running instances stay on older ones. unassigned leaves out the requester's supplement tasks, so a slow requester
// does not mark a process stuck. A failed read says "not known" on its row, not a failed list.
async function processHealth(svc: string, log: { warn: LogFn }, key: string): Promise<ProcessHealth | null> {
  try {
    const definitions = await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100`) as FlowablePage<FlowableProcessDefinition>
    const counts = await Promise.all(definitions.data.map((d) => gw(svc, `/workflow/management/deadletter-jobs?processDefinitionId=${enc(d.id)}&size=1`) as Promise<{ total: number }>))
    const oldest = await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, unassigned: true, sort: 'createTime', order: 'asc', size: 1 } }) as FlowablePage<{ createTime?: string }>
    const at = oldest.data?.[0]?.createTime
    // Rounded up, so a task older than 3 days reads as more than 3.
    return { deadLetters: counts.reduce((n, c) => n + c.total, 0), oldestReviewDays: at ? Math.ceil((Date.now() - Date.parse(at)) / DAY_MS) : null }
  } catch (err) {
    log.warn({ err, detail: (err as { detail?: unknown }).detail, key }, 'process health unavailable')
    return null
  }
}

// Who may upload this package: the managers of the version deployed under its key, or for a new key the managers the
// file declares. Read from the same <process> the validator takes the key from; a package without one fails validation.
async function ownershipRefusal(svc: string, user: { roles: readonly string[] }, files: readonly UploadedFile[]): Promise<string | null> {
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return null
  const doc = parseXml(bpmn[0].content)
  const key = byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('id')
  if (!key) return null
  const [deployed, roles] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`) as Promise<FlowablePage<FlowableProcessDefinition>>,
    gw(svc, '/data/vai_tro?select=ma,ten,phong_ban&order=ma') as Promise<RoleRow[]>,
  ])
  const [current] = await definitionsInUse(gw, svc, deployed.data ?? [])
  const names = new Map(roles.map((r) => [r.ma, r.ten]))
  return uploadRefusal({ roles: user.roles, key, deployedManagers: current ? managersOf(await definitionXml(svc, managersFrom(current))) : null,
    uploadedManagers: managersOf(doc), label: (g) => names.get(g) ?? g })
}

// Lists Flowable dead-letter jobs across every version of one process, enriched with the request's title when readable.
async function listDeadLetters(svc: string, key: string): Promise<DeadLetterJob[]> {
  const definitions = await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100`) as FlowablePage<FlowableProcessDefinition>
  const pages = await Promise.all(definitions.data.map((d) => gw(svc, `/workflow/management/deadletter-jobs?processDefinitionId=${enc(d.id)}&size=100`) as Promise<FlowablePage<FlowableJob>>))
  const jobs = pages.flatMap((p) => p.data ?? [])
  const titles = new Map<string, string>()
  await Promise.all([...new Set(jobs.map((j) => j.processInstanceId).filter(Boolean))].map(async (pid) => {
    try {
      const vars = await gw(svc, `/workflow/runtime/process-instances/${enc(pid)}/variables`) as FlowableVariable[] | null
      const title = vars?.find((v) => v.name === 'title')?.value
      if (title != null) titles.set(pid, String(title))
    } catch { /* title lookup must never hide a stuck job */ }
  }))
  return jobs
    .map((j) => ({
      id: j.id,
      processKey: key,
      processInstanceId: j.processInstanceId ?? null,
      title: titles.get(j.processInstanceId) ?? null,
      elementId: j.elementId ?? null,
      elementName: j.elementName ?? null,
      handlerType: j.handlerType ?? null,
      createTime: j.createTime ?? null,
      error: sanitizeJobError(j.exceptionMessage),
    }))
    .sort((a, b) => Date.parse(a.createTime ?? 0 as unknown as string) - Date.parse(b.createTime ?? 0 as unknown as string))
}

return { processHealth, ownershipRefusal, listDeadLetters }
}
