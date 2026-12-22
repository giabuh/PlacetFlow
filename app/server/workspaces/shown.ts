// SPDX-License-Identifier: Apache-2.0
// What a case may show outside its task screen: chat, webhook, reminders, lists, figures. The read rules of the definition the
// case runs on decide, never the newest one, and a definition that cannot be read shows nothing. This is also the one place
// that words a case whose title is hidden.
import { DEFAULT_TERMS, T } from '../org/terms.ts'
import type { Terms, WarnLogger } from '../org/types.ts'
import { fieldAccess, taskFieldsOf, type TaskFields } from '../workflow/task-fields.ts'
import { rolesOn } from './access.ts'
import { readDefinition, type Definition } from './definition.ts'

type Access = Pick<ReturnType<typeof fieldAccess>, 'canRead' | 'restricted'>
// restricted: the AI verdict, the impact level and other diagnostics stay out too, as on the task screen.
// title: the value itself when it may be read (a caller's own fallback for an empty one still applies), else the label.
export type Shown = Access & { title: (value: unknown, caseId: string) => unknown }
export type Person = { username: string; vars: Record<string, unknown>; current?: string[]; roles?: readonly string[] }
export type ShownReader = {
  atStep: (definitionId: string, step: string) => Promise<Shown>
  // For a reader who stands at no step: only what every step may read.
  atEveryStep: (definitionId: string) => Promise<Shown>
  // The steps this person completed or holds (current). With roles, also the steps their groups are named for.
  forPerson: (definitionId: string, person: Person) => Promise<Shown>
}

const caseLabel = (subject: string, caseId: string): string => `${subject}, mã ${caseId.slice(0, 8)}`
const shownAs = (access: Access, subject: string): Shown =>
  ({ canRead: access.canRead, restricted: access.restricted, title: (value, caseId) => (access.canRead('title') ? value : caseLabel(subject, caseId)) })
// The variables of a case for a reader that takes them as a list.
export const shownVariables = <V extends { name: string; value?: unknown }>(shown: Shown, caseId: string, list: V[] = []): V[] =>
  list.filter((v) => v.name !== 'aiVerdict' || !shown.restricted).map((v) => (v.name === 'title' ? { ...v, value: shown.title(v.value, caseId) } : v))
export const EVERYTHING: Shown = shownAs({ canRead: () => true, restricted: false }, '')

const any = (list: Access[]): Access => ({ canRead: (id) => list.some((a) => a.canRead(id)), restricted: list.every((a) => a.restricted) })
const all = (list: Access[]): Access => ({ canRead: (id) => list.every((a) => a.canRead(id)), restricted: list.some((a) => a.restricted) })
const everyStep = (policy: TaskFields): Access => all([...new Set(['', ...Object.keys(policy.rules), ...policy.hidden.keys()])].map((s) => fieldAccess(policy, s)))

function personal(def: Definition, policy: TaskFields, { username, vars, current = [], roles = [] }: Person): Access {
  const at = (step: string): Access => fieldAccess(policy, step)
  const { starter, past } = rolesOn(def, vars, username)
  const named = [...def.groups].filter(([, groups]) => groups.some((g) => roles.includes(g))).map(([step]) => step)
  const sent = new Set(def.flow.start.fields.map((f) => f.id))
  const list = [...[...current, ...named].map(at), ...past.filter((ids) => ids.length).map((ids) => all(ids.map(at))),
    ...(starter ? [{ canRead: (id: string) => sent.has(id), restricted: true }] : [])]
  return list.length ? any(list) : everyStep(policy)
}

export function createShown({ definitionXml, bffToken, words, log }: {
  definitionXml: (svc: string, definitionId: string) => Promise<Document>
  bffToken: () => Promise<string>
  words: () => Promise<Partial<Terms>>
  log: WarnLogger
}): ShownReader {
  // The XML of a definition never changes, so it is read once per id. A failure is not kept. A definition without read rules hides
  // nothing, whatever else in it cannot be read.
  type Ruled = { policy: TaskFields; def: Definition } | null
  const kept = new Map<string, Promise<Ruled>>()
  function rulesOf(id: string): Promise<Ruled> {
    let found = kept.get(id)
    if (!found) {
      found = bffToken().then((svc) => definitionXml(svc, id)).then((doc) => { const policy = taskFieldsOf(doc); return policy ? { policy, def: readDefinition(doc) } : null })
      kept.set(id, found)
      found.catch(() => kept.delete(id))
    }
    return found
  }
  async function read(id: string, pick: (policy: TaskFields, def: Definition) => Access): Promise<Shown> {
    try {
      const ruled = await rulesOf(id)
      if (!ruled) return EVERYTHING
      const { policy, def } = ruled
      return shownAs(pick(policy, def), def.workspace?.subject || def.flow.name || def.flow.key)
    } catch (err) {
      log.warn({ err, definition: id }, 'read rules unavailable, case details hidden')
      return shownAs({ canRead: () => false, restricted: true }, T(await words().catch(() => DEFAULT_TERMS), 'hoSo'))
    }
  }
  return {
    atStep: (id, step) => read(id, (policy) => fieldAccess(policy, step)),
    atEveryStep: (id) => read(id, everyStep),
    forPerson: (id, person) => read(id, (policy, def) => personal(def, policy, person)),
  }
}
