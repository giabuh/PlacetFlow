// SPDX-License-Identifier: Apache-2.0
// What one viewer may see of an application and of one of its cases. Pure: the routes read the engine and pass facts in.
// Rules add up over the roles a viewer really has on a case. The presentation (giaoDien) is never consulted for a right.
import { contextOf, resolveApp, slot, type App, type FlowField, type ResolvedBlock, type ResolvedPage } from '../studio/app.ts'
import { KEY as STORED } from '../infra/pdftext.ts'
import { hasApprover, parseTrail } from '../requests/instances.ts'
import { shownValue } from '../workflow/forms.ts'
import { defaultWorkspace } from '../studio/workspace.ts'
import { outcomeOf } from '../workflow/progress.ts'
import { fieldAccess } from '../workflow/task-fields.ts'
import type { Definition } from './definition.ts'
import type { RecordValue } from './types.ts'

// past: one entry per step the viewer completed. An entry with several ids is a step the trail names ambiguously, and grants
// only what all of them allow; an empty one proves the viewer took part and grants no field.
// told: a group of theirs is told of the result ("Báo cho", D62).
export type Grants = { manager: boolean; starter: boolean; current: string[]; past: string[][]; told?: true }

// The page of one case in its application, for a link that the server gives out.
export const caseAddress = (key: string, id: string): string => `#/ung-dung/${encodeURIComponent(key)}/ho-so/${encodeURIComponent(id)}`

export const fieldsOf = (def: Definition): Map<string, FlowField> => {
  const out = new Map<string, FlowField>()
  for (const f of [...def.flow.start.fields, ...def.flow.steps.flatMap((s) => s.fields)]) if (!def.internal(f.id) && !out.has(f.id)) out.set(f.id, f)
  return out
}

// live: the step is open now, so it may also hold what a later step entered before the case came back.
function readableAt(def: Definition, id: string, live: boolean): Set<string> {
  const step = def.flow.steps.find((s) => s.id === id)
  if (!step) return new Set()
  const { canRead } = fieldAccess(def.policy, id)
  // A supplement belongs to the sender. As on the task screen, it never shows what staff entered.
  const before = step.kind === 'revise' ? def.flow.start.fields : live ? [...fieldsOf(def).values()] : contextOf(def.flow, id)
  return new Set([...before, ...step.fields].map((f) => f.id).filter(canRead))
}

// What the sender filled in and every step may see. A field that one step is not shown, or that is personal, is not for people who
// have no work on the case.
function openToAll(def: Definition): string[] {
  const steps = ['', ...Object.keys(def.policy?.rules ?? {}), ...(def.policy?.hidden.keys() ?? [])].map((step) => fieldAccess(def.policy, step))
  return def.flow.start.fields.map((f) => f.id).filter((id) => !def.personal.has(id) && steps.every((s) => s.canRead(id)))
}

export function readable(def: Definition, g: Grants): Set<string> {
  const all = [...fieldsOf(def).keys()]
  const sets = [
    ...(g.manager ? [new Set(all.filter((id) => !def.personal.has(id)))] : []),
    ...(g.starter ? [new Set(def.flow.start.fields.map((f) => f.id))] : []),
    ...(g.told ? [new Set(openToAll(def))] : []),
    ...g.current.map((id) => readableAt(def, id, true)),
  ]
  const past = g.past.map((ids) => ids.map((id) => readableAt(def, id, false)))
  return new Set(all.filter((id) => sets.some((s) => s.has(id)) || past.some((any) => any.length > 0 && any.every((s) => s.has(id)))))
}

// What the variables of a case say about a person: they sent it, or completed one of its steps. A step repeated by someone else
// overwrites <step>_by; an approval is also kept in approvers and the trail.
// did: the steps the engine's finished tasks say they completed.
// ended: how the case ended, for a reader who may only be told of it. Left out, nobody is told: the lists and figures of an application
// hold no case that somebody is merely told of.
export function rolesOn(def: Definition, vars: Record<string, unknown>, username: string, did: string[] = [], ended?: Ended): Pick<Grants, 'starter' | 'past' | 'told'> {
  if (!username) return { starter: false, past: [] }
  // A form field called like a completion mark holds what someone typed, not who completed the step.
  const typed = new Set([def.flow.start, ...def.flow.steps].flatMap((s) => s.fields.map((f) => f.id)))
  const past = def.flow.steps.filter((s) => vars[s.id + '_by'] === username && !typed.has(s.id + '_by')).map((s) => [s.id])
  past.push(...did.filter((id) => !past.some(([known]) => known === id)).map((id) => [id]))
  if (hasApprover(vars.approvers, username)) {
    const names = new Set(parseTrail(vars.approvalTrail).filter((r) => r.by === username).map((r) => r.step))
    past.push([], ...[...names].map((name) => def.flow.steps.filter((s) => s.kind === 'review' && s.name === name).map((s) => s.id)))
  }
  return { starter: vars.initiator === username, past, ...(ended && toldOf(def, ended) && { told: true as const }) }
}

// latest: the version in use now. A group learns of a result when the version the case ran on and the one in use both say so, so taking a
// group out ends its right to earlier cases, and adding one opens none. Refused for everything else: a running case, one without a
// decision or taken back, one that ended longer ago than the list on the home page goes back.
export const TOLD_DAYS = 30
export type Ended = { end: string | null; endId: string | null; why?: string | null; roles: readonly string[]; latest: Definition | null | undefined; now?: number }
export const toldEnds = (def: Definition, roles: readonly string[]): string[] => [...def.told].filter(([, groups]) => groups.some((g) => roles.includes(g))).map(([id]) => id)
function toldOf(def: Definition, { end, endId, why, roles, latest, now = Date.now() }: Ended): boolean {
  if (!end || !endId || why || !latest || outcomeOf(endId) === 'cancelled' || !(now - Date.parse(end) <= TOLD_DAYS * 86_400_000)) return false
  return roles.some((r) => def.told.get(endId)?.includes(r) && latest.told.get(endId)?.includes(r))
}

// A sender never decides on their own case, and a supplement belongs to its sender (requests/access.ts completeTask).
export const canAct = (def: Definition, step: string, initiator: unknown, username: string): boolean => {
  const kind = def.flow.steps.find((s) => s.id === step)?.kind
  return kind === 'review' ? initiator !== username : kind === 'revise' ? initiator === username : kind === 'staff'
}

export const isNumeric = (type: string | undefined): boolean => type === 'long' || type === 'integer' || type === 'double'
const EMPTY = new Set<unknown>([undefined, null, ''])
const photosOf = (raw: unknown): unknown[] | null => { try { const keys: unknown = JSON.parse(String(raw)); return Array.isArray(keys) ? keys : null } catch { return null } }
function valueOf(def: Definition, f: FlowField, raw: unknown): RecordValue {
  if (EMPTY.has(raw)) return null
  // A storage key never leaves here. The file itself is opened by its field (fileOf).
  if (f.type === 'file') return typeof raw === 'string' && raw.includes('/') ? raw.slice(raw.lastIndexOf('/') + 1) : 1
  if (f.type === 'signature') return 1
  if (f.type === 'photo') return photosOf(raw)?.length ?? 1
  if (isNumeric(f.type)) { const n = Number(raw); return Number.isFinite(n) ? n : String(raw) }
  if (f.type === 'date') return String(raw) // sorted, grouped and put on a calendar as it is; the page writes dd/mm/yyyy
  const shown = shownValue({ type: f.type, enumValues: def.choices.get(f.id) }, raw)
  return typeof shown === 'string' || typeof shown === 'number' || typeof shown === 'boolean' ? shown : null
}
// Every readable field is present, null while nothing was entered, so an absent one means "not yours to see".
export const project = (def: Definition, may: Set<string>, vars: Record<string, unknown>): Record<string, RecordValue> =>
  Object.fromEntries([...fieldsOf(def).values()].filter((f) => may.has(f.id)).map((f) => [f.id, valueOf(def, f, Object.hasOwn(vars, f.id) ? vars[f.id] : null)]))

// Where the file of one readable field is stored; at counts the photos of a field, the others hold one file. null for anything else: a
// field that is not this viewer's, one of another kind whatever its value looks like, no value, a value that is not an upload.
export function fileOf(def: Definition, may: Set<string>, vars: Record<string, unknown>, id: string, at: number): string | null {
  const type = may.has(id) && Object.hasOwn(vars, id) ? fieldsOf(def).get(id)?.type : undefined
  const key = type === 'photo' ? photosOf(vars[id])?.[at] : (type === 'file' || type === 'signature') && at === 0 ? vars[id] : null
  return typeof key === 'string' && STORED.test(key) ? key : null
}

// registers: those the viewer may open on the register screen; its own rule decides, a page only shows one.
export type Viewer = Grants & { roles: readonly string[]; canStart: boolean; registers: ReadonlySet<string> }

const holdsForm = (b: ResolvedBlock): boolean => b.type === 'form' || !!b.children?.some(holdsForm)

// The audience of a page decides who gets it as it was arranged. Whoever may do its work and is outside gets the generated page in its
// place, under the same id so that every link still leads to it. A page of the administrator's own has no such work and stays hidden.
function openPages(app: App, def: Definition, viewer: Viewer): ResolvedPage[] {
  const steps = new Set(app.steps.map((s) => s.id))
  const may = (p: ResolvedPage) => (p.kind === 'create' ? viewer.manager || viewer.canStart : p.kind !== 'step' || (steps.has(p.step!) && (viewer.manager || viewer.current.includes(p.step!))))
  const invited = (p: ResolvedPage) => viewer.manager || !p.audience.length || p.audience.some((r) => viewer.roles.includes(r))
  let plain: Map<string, ResolvedPage> | undefined
  return app.pages.filter(may).flatMap((p) => {
    if (invited(p)) return [p]
    plain ??= new Map(resolveApp(def.flow, { ...(def.workspace ?? defaultWorkspace()), pages: [] }).pages.map((x) => [slot(x), x]))
    const instead = plain.get(slot(p))
    return instead ? [{ ...instead, id: p.id }] : []
  })
}

// The pages a viewer may open, with every field they may not read taken out of every block. A block that depends on such a field
// (a condition, a figure) goes too: the client could not evaluate it, and its settings would tell what the field holds.
export function pagesFor(app: App, def: Definition, viewer: Viewer): ResolvedPage[] {
  const acts = new Set(viewer.current)
  const open = openPages(app, def, viewer)
  const ids = new Set(open.map((p) => p.id))
  const general = readable(def, viewer)
  return open.map((page) => {
    const may = page.kind === 'create' ? new Set(def.flow.start.fields.map((f) => f.id))
      : page.kind === 'step' ? readable(def, { manager: viewer.manager, starter: false, current: acts.has(page.step!) ? [page.step!] : [], past: [] }) : general
    const access = fieldAccess(def.policy, page.step ?? '')
    const asks = (f: FlowField) => page.kind !== 'step' || access.editable([{ ...f, writable: true }]).length > 0
    const walk = (b: ResolvedBlock): ResolvedBlock[] => {
      const { when, fields, children, ...rest } = b
      const form = holdsForm(b)
      const known = when?.filter((c) => may.has(c.field))
      // Without its form a page cannot finish the work, so only the condition is dropped there.
      if (!form && known?.length !== when?.length) return []
      if ([b.measure?.sum, b.measure?.field].some((id) => id !== undefined && !may.has(id))) return []
      if (b.type === 'register' && !viewer.registers.has(b.register ?? '')) return []
      if (b.action?.kind === 'create' && !viewer.canStart) return []
      if (b.action?.kind === 'page' && !ids.has(b.action.page)) return []
      const kept = children?.flatMap(walk)
      if (children?.length && !kept!.length) return []
      return [{ ...rest,
        ...(b.action?.kind === 'start' && { action: { ...b.action, map: Object.fromEntries(Object.entries(b.action.map).filter(([, from]) => may.has(from))) } }),
        ...(known?.length && { when: known }),
        ...(fields && { fields: fields.filter((f) => b.type === 'form' ? asks(f) : may.has(f.id)) }),
        ...(kept && { children: kept }) }]
    }
    return { ...page, blocks: page.blocks.flatMap(walk) }
  })
}
