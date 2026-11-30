// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Which processes a person follows as a whole: as a fixed review group, a process manager, or the leadership.
import { byTag, NS } from '../workflow/bpmn.ts'
import { processName } from '../workflow/forms.ts'
import { manages } from '../workflow/ownership.ts'
import { managersOf } from '../workflow/definitions.ts'
import { isSystemProcess } from '../workflow/system.ts'

// Fixed candidate groups of a process's review steps (from its deployed BPMN). Groups taken from data
// (${...}) are not known in advance and do not grant access to the aggregate view.
export const fixedReviewGroups = (doc) => byTag(doc, NS.bpmn, 'userTask')
  .filter((t) => byTag(t, NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'decision'))
  .flatMap((t) => (t.getAttributeNS(NS.flowable, 'candidateGroups') || '').split(','))
  .filter((g) => /^[a-z0-9-]+$/.test(g))

export function watching(ctx) {
const { gw, definitionXml } = ctx

const reviewGroups = async (svc, definitionId) => fixedReviewGroups(await definitionXml(svc, definitionId))
async function analyzable(svc, user) {
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
  const rows = await Promise.all(defs.data.filter((d) => !isSystemProcess(d.key)).map(async (d) => ((await reviewGroups(svc, d.id)).some((g) => user.roles.includes(g)) ? { key: d.key, name: processName(d) } : null)))
  return rows.filter(Boolean)
}

// Operations board (K15): the processes a viewer may watch as a whole, as the overview scopes them: the leadership
// sees every process, a process administrator the ones they manage, a reviewer those whose fixed review group they hold.
async function watchable(svc, roles) {
  const defs = (await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')).data.filter((d) => !isSystemProcess(d.key))
  const rows = await Promise.all(defs.map(async (d) => {
    const doc = await definitionXml(svc, d.id)
    const sees = roles.includes('ban-giam-doc') || manages(roles, managersOf(doc)) || fixedReviewGroups(doc).some((g) => roles.includes(g))
    return sees ? { key: d.key, name: processName(d), doc } : null
  }))
  return rows.filter(Boolean)
}

return { reviewGroups, analyzable, watchable }
}
