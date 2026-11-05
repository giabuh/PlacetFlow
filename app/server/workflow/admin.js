// SPDX-License-Identifier: Apache-2.0
// Process administration: who may administer, the health of a process, and refusing an upload over another group's process.
import { HttpError } from '../forms.js'
import { parseXml, byTag, NS } from '../definition.js'
import { ADMIN_ROLE, NOT_ADMIN, uploadRefusal } from '../ownership.js'
import { managersOf } from './definitions.js'

const enc = encodeURIComponent
// Each administrator sees and changes only the processes their groups manage (quanLyNhom, spec §5.7).
export const requireAdmin = (user) => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, NOT_ADMIN) }
const DAY_MS = 864e5

export function processAdmin(ctx) {
const { gw, definitionXml } = ctx

// Nothing else tells anyone that a process has left requests where nobody sees them. Dead letters count every version,
// since running instances stay on older ones. unassigned leaves out the requester's supplement tasks, so a slow requester
// does not mark a process stuck. A failed read says "not known" on its row, not a failed list.
async function processHealth(svc, log, key) {
  try {
    const definitions = await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100`)
    const counts = await Promise.all(definitions.data.map((d) => gw(svc, `/workflow/management/deadletter-jobs?processDefinitionId=${enc(d.id)}&size=1`)))
    const oldest = await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, unassigned: true, sort: 'createTime', order: 'asc', size: 1 } })
    const at = oldest.data?.[0]?.createTime
    // Rounded up, so a task older than 3 days reads as more than 3.
    return { deadLetters: counts.reduce((n, c) => n + c.total, 0), oldestReviewDays: at ? Math.ceil((Date.now() - Date.parse(at)) / DAY_MS) : null }
  } catch (err) {
    log.warn({ err, detail: err.detail, key }, 'process health unavailable')
    return null
  }
}

// Who may upload this package: the managers of the version deployed under its key, or for a new key the managers the
// file declares. Read from the same <process> the validator takes the key from; a package without one fails validation.
async function ownershipRefusal(svc, user, files) {
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return null
  const doc = parseXml(bpmn[0].content)
  const key = byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('id')
  if (!key) return null
  const [deployed, roles] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`),
    gw(svc, '/data/vai_tro?select=ma,ten,phong_ban&order=ma'),
  ])
  const current = deployed.data?.[0]
  const names = new Map(roles.map((r) => [r.ma, r.ten]))
  return uploadRefusal({ roles: user.roles, key, deployedManagers: current ? managersOf(await definitionXml(svc, current.id)) : null,
    uploadedManagers: managersOf(doc), label: (g) => names.get(g) ?? g })
}

return { processHealth, ownershipRefusal }
}
