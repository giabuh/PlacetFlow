// SPDX-License-Identifier: Apache-2.0
// Who holds the open steps of a list (D59). The group comes from the process, or from the value of the case the process names; a review
// that went up a level says so (level-up.ts), and one a leader handed over names the stand-in (api.giao_tam). Nothing is guessed from the
// name of a step: what cannot be read is left out, and the step is named instead.
import type { gw as platformGw } from '../infra/platform.ts'
import { byTag, formRights, isReview, NS } from '../workflow/bpmn.ts'
import type { Holder } from './holder.ts'
import { levelUpOf } from './level-up.ts'
import { staffNames } from './people.ts'
import type { IdentityLink } from './types.ts'

const enc = encodeURIComponent
const CHUNK = 100
// The steps of a process as Held asks for them: the groups each is offered to, as the process writes them, and whether it decides. asks: it
// can send the case back for more.
type StepIn = { offered: string; review: boolean; asks: boolean }
const steps = new WeakMap<Document, Map<string, StepIn>>()
export function stepIn(doc: Document, step: string): StepIn {
  if (!steps.has(doc)) steps.set(doc, new Map(byTag(doc, NS.bpmn, 'userTask').map((x) => [x.getAttribute('id') ?? '', { offered: x.getAttributeNS(NS.flowable, 'candidateGroups') ?? '', review: isReview(formRights(x)), asks: byTag(x, NS.flowable, 'value').some((v) => v.getAttribute('id') === 'bo-sung') }])))
  return steps.get(doc)!.get(step) ?? { offered: '', review: false, asks: false }
}
// A group that a value of the case names counts only for who may read that value.
const FROM_CASE = /^\$\{\s*(\w+)\s*\}$/
const groupsOf = (offered: string, vars: Record<string, unknown>, canRead: (id: string) => boolean): string[] =>
  offered.split(',').flatMap((g) => { const from = FROM_CASE.exec(g.trim())?.[1]; return from ? canRead(from) ? String(vars[from] ?? '').split(',') : [] : [g] }).map((g) => g.trim()).filter(Boolean)

// Who will be asked at a step, for somebody about to send: the groups by name, or the head of their own unit when the step takes its group
// from their row of the staff list (ownHead reads it). Undefined when it depends on something else they fill in, or a name is missing.
type Lookup = { name: string; from: string; view: string; column: string }
export type OwnHead = (lookup: Lookup, field: string) => Promise<{ who: string; when?: string }>
export async function willAsk(doc: Document, step: string, lookups: Lookup[], roles: Map<string, string | null>, ownHead: OwnHead): Promise<{ who?: string; when?: string; review: boolean }> {
  const { offered, review } = stepIn(doc, step)
  const asked = await Promise.all(offered.split(',').map((g) => g.trim()).filter(Boolean).map(async (g) => {
    const from = FROM_CASE.exec(g)?.[1], lookup = from && lookups.find((l) => l.from === 'initiator' && from.startsWith(`${l.name}_`))
    return lookup ? await ownHead(lookup, from.slice(lookup.name.length + 1)) : { who: from ? undefined : roles.get(g), when: undefined }
  }))
  const when = asked.find((a) => a.when)?.when
  return { ...(asked.length && asked.every((a) => a.who) && { who: asked.map((a) => a.who).join(' hoặc '), ...(when && { when }) }), review }
}

// at: null when the time of this hand-over is not known (the log keeps the first time a person got a task).
export type StandIn = { username: string; name: string; at: string | null }
// The person a leader handed each of these tasks to, as long as the engine still offers it to them.
export async function standIns(gw: typeof platformGw, svc: string, tasks: string[]): Promise<Map<string, StandIn>> {
  const ids = [...new Set(tasks)], rows: { task_id: string; nguoi_nhan: string; at: string }[] = []
  for (let i = 0; i < ids.length; i += CHUNK) {
    const found = await gw<typeof rows>(svc, `/data/giao_tam?select=task_id,nguoi_nhan,at&order=at.desc,id.desc&task_id=in.(${ids.slice(i, i + CHUNK).map((id) => enc(`"${id}"`)).join(',')})`)
    if (Array.isArray(found)) rows.push(...found)
  }
  const names = await staffNames(gw, svc, rows.map((r) => r.nguoi_nhan))
  return new Map((await Promise.all([...Map.groupBy(rows, (r) => r.task_id)].map(async ([id, list]): Promise<[string, StandIn][]> => {
    const links = await gw<IdentityLink[]>(svc, `/workflow/runtime/tasks/${enc(id)}/identitylinks`).catch(() => [])
    const now = list.find((r) => links.some((l) => l.type === 'candidate' && l.user === r.nguoi_nhan))
    return now ? [[id, { username: now.nguoi_nhan, name: names.get(now.nguoi_nhan) ?? now.nguoi_nhan, at: now === list[0] ? now.at : null }]] : []
  }))).flat())
}

// named: this reader learns who has a step that left its group: the sender, a manager of the process and the leadership (D59, D65).
export type Held = { task: { id: string }; offered: string; vars: Record<string, unknown>; review: boolean; named: boolean; canRead?: (id: string) => boolean }
// Read once for a list. What fails costs only the names.
export async function readHolders(gw: typeof platformGw, svc: string, tasks: { id: string }[], log: { warn: (o: object, msg: string) => void }): Promise<(h: Held) => Holder | null> {
  const failed = (what: string) => (err: unknown) => { log.warn({ err }, what); return null }
  const [roles, stands] = !tasks.length ? [null, null] : await Promise.all([
    gw<{ ma: string; ten: string | null }[]>(svc, '/data/vai_tro?select=ma,ten').catch(failed('names of the groups unavailable')),
    standIns(gw, svc, tasks.map((x) => x.id)).catch(failed('hand-overs unavailable')),
  ])
  const nameOf = new Map((Array.isArray(roles) ? roles : []).map((r) => [r.ma, r.ten]))
  return ({ task, offered, vars, review, named, canRead = () => true }) => {
    const groups = groupsOf(offered, vars, named ? () => true : canRead).flatMap((g) => nameOf.get(g) || []).join(' hoặc ')
    const up = levelUpOf(vars, task), stand = named ? stands?.get(task.id) : undefined
    // Nobody of the group can decide what went up, so whoever may not know where it is reads the step only.
    if (up && (!named || !up.to)) return null
    const name = stand?.name ?? up?.name ?? groups
    return name ? { name, ...((stand || up) && groups && groups !== name && { instead: groups }), ...(!review && { work: true as const }) } : null
  }
}
