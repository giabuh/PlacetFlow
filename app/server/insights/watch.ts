// SPDX-License-Identifier: Apache-2.0
// Which processes a person follows as a whole: as a fixed review group, a process manager, or the leadership.
import { byTag, NS } from '../workflow/bpmn.ts'
import { processName } from '../workflow/forms.ts'
import { manages } from '../workflow/ownership.ts'
import { managersOf } from '../workflow/definitions.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { definitionsInUse, managersFrom } from '../studio/generic-active.ts'
import type { FlowableProcessDefinition } from '../workflow/types.ts'
import type { AuthUser, gw as platformGw } from '../infra/platform.ts'
import type { AnalyzableProcess, WatchableProcess } from './types.ts'
import type { RoleStep } from '../org/types.ts'

// Fixed candidate groups of a process's review steps (from its deployed BPMN). Groups taken from data
// (${...}) are not known in advance and do not grant access to the aggregate view.
export const fixedReviewGroups = (doc: Document | Element): string[] => byTag(doc, NS.bpmn, 'userTask')
  .filter((t) => byTag(t, NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'decision'))
  .flatMap((t) => (t.getAttributeNS(NS.flowable, 'candidateGroups') || '').split(','))
  .filter((g) => /^[a-z0-9-]+$/.test(g))

type WatchCtx = {
  gw: typeof platformGw
  definitionXml: (svc: string, definitionId: string) => Promise<Document>
}

export function watching(ctx: WatchCtx) {
const { gw, definitionXml } = ctx

// Nobody but its managers follows a process the release in use calls no more: its review groups belong to an earlier release.
const reviewers = (d: { managedBy?: string }, doc: Document): string[] => (d.managedBy ? [] : fixedReviewGroups(doc))
const reviewGroups = async (svc: string, definitionId: string): Promise<string[]> => fixedReviewGroups(await definitionXml(svc, definitionId))
const current = async (svc: string): Promise<(FlowableProcessDefinition & { managedBy?: string })[]> => (await definitionsInUse(gw, svc, await newestDefinitions(gw, svc))).filter((d) => !isSystemProcess(d.key))
async function analyzable(svc: string, user: Pick<AuthUser, 'roles'>): Promise<AnalyzableProcess[]> {
  const rows = await Promise.all((await current(svc)).map(async (d) => (reviewers(d, await definitionXml(svc, d.id)).some((g) => user.roles.includes(g)) ? { key: d.key, name: processName(d) } : null)))
  return rows.filter(Boolean) as AnalyzableProcess[]
}

// Operations board (K15): the processes a viewer may watch as a whole, as the overview scopes them: the leadership
// sees every process, a process administrator the ones they manage, a reviewer those whose fixed review group they hold.
async function watchable(svc: string, roles: string[]): Promise<WatchableProcess[]> {
  const rows = await Promise.all((await current(svc)).map(async (d) => {
    const doc = await definitionXml(svc, d.id)
    const managers = managersOf(await definitionXml(svc, managersFrom(d)))
    const sees = roles.includes('ban-giam-doc') || manages(roles, managers) || reviewers(d, doc).some((g) => roles.includes(g))
    return sees ? { key: d.key, name: processName(d), doc, managers } : null
  }))
  return rows.filter(Boolean) as WatchableProcess[]
}

// Which steps a role is named in, by the processes in use: said beside the role ("Vai trò"). Groups taken from data are not known here.
async function stepsByRole(svc: string): Promise<Map<string, RoleStep[]>> {
  const out = new Map<string, RoleStep[]>()
  const inUse = (await current(svc)).filter((d) => !d.managedBy)
  const docs = await Promise.all(inUse.map((d) => definitionXml(svc, d.id)))
  for (const [i, d] of inUse.entries()) {
    for (const t of byTag(docs[i]!, NS.bpmn, 'userTask')) {
      for (const role of new Set((t.getAttributeNS(NS.flowable, 'candidateGroups') || '').split(',').map((g) => g.trim()).filter((g) => g && !g.includes('${')))) {
        out.set(role, [...out.get(role) ?? [], { process: processName(d)!, step: t.getAttribute('name') || t.getAttribute('id')! }])
      }
    }
  }
  return out
}

return { reviewGroups, analyzable, watchable, stepsByRole }
}
