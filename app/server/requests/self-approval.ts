// SPDX-License-Identifier: Apache-2.0
// Nobody waits for themself (D55). The engine offers a review to the groups its process names, and access.ts refuses the sender. When
// the sender is the only person in those groups, the task is also offered to the next level, Ban Giám đốc.
// Done on the open task, not in the process: it covers every process, those deployed before and the requests already waiting. Who holds
// a role is asked of Keycloak each time, so a head who leaves or arrives counts too.
import { FALLBACK_ROLE } from '../org/units.ts'
import { NS, byTag, dataObjects, parseLookups } from '../workflow/bpmn.ts'
import { flowGraph, outcomeOf } from '../workflow/progress.ts'
import { executeDecision } from '../workflow/rules.ts'
import { loadSources, runLookups } from '../sources/lookup.ts'
import { LEVEL_VAR, levelUpOf, levelUps } from './level-up.ts'
import type { gw as platformGw, idp as platformIdp } from '../infra/platform.ts'
import type { KeycloakUser } from '../org/types.ts'
import type { FlowableVariable, LogFn } from '../workflow/types.ts'
import type { FlowableTask, IdentityLink } from './types.ts'

const NEXT_LEVEL = FALLBACK_ROLE
const TICK_MS = 5_000
// Every open task is looked at again this often: a head may have left or arrived. In between only the new ones.
const FULL_MS = 5 * 60_000
// The engine's clock is not ours, and a slow read must not lose a task.
const OVERLAP_MS = 60_000
const HOLDERS_MS = 30_000
const SOON_MS = 60_000
const IDP_MS = 3_000
const PAGE = 200
const enc = encodeURIComponent

type Known = Map<string, unknown>
const EXPRESSION = /^\$\{\s*([A-Za-z_]\w*)\s*(==|!=|<=|>=|<|>)\s*('[^']*'|"[^"]*"|-?\d+(?:\.\d+)?|true|false)\s*\}$/
// true, false, or undefined when what is known does not settle it.
function holds(expression: string, known: Known): boolean | undefined {
  const m = EXPRESSION.exec(expression.trim())
  if (!m || !known.has(m[1]!)) return undefined
  const left = known.get(m[1]!), raw = m[3]!
  const right = /^['"]/.test(raw) ? raw.slice(1, -1) : raw === 'true' ? true : raw === 'false' ? false : Number(raw)
  if (m[2] === '==') return left === right
  if (m[2] === '!=') return left !== right
  if (typeof left !== 'number' || typeof right !== 'number') return undefined
  return m[2] === '<' ? left < right : m[2] === '>' ? left > right : m[2] === '<=' ? left <= right : left >= right
}

const REF = /^\$\{\s*(\w+)\s*\}$/
// The groups each review step is offered to; undefined where a value is not known yet.
function reviewGroups(doc: Document, known: Known): Map<string, string[] | undefined> {
  const reviews = flowGraph(doc).nodes
  return new Map(byTag(doc, NS.bpmn, 'userTask').filter((el) => reviews.get(el.getAttribute('id')!)?.review).map((el) => {
    const raw = el.getAttributeNS(NS.flowable, 'candidateGroups') ?? '', ref = REF.exec(raw)
    const value = ref ? known.get(ref[1]!) : raw
    return [el.getAttribute('id')!, typeof value === 'string' && value ? value.split(',').map((g) => g.trim()).filter(Boolean) : undefined]
  }))
}

type Deps = {
  gw: typeof platformGw
  bffToken: () => Promise<string>
  idp: typeof platformIdp
  definitionXml: (svc: string, definitionId: string) => Promise<Document>
  log: { info: LogFn; warn: LogFn }
  now?: () => number
}

export function createSelfApproval({ gw, bffToken, idp, definitionXml, log, now = Date.now }: Deps) {
  const held = new Map<string, { at: number; people: Promise<string[]> }>()
  // The people who can act for a role: disabled accounts cannot. Only roles given to a person directly are seen, as everywhere else.
  function holders(role: string): Promise<string[]> {
    const hit = held.get(role)
    if (hit && now() - hit.at < HOLDERS_MS) return hit.people
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`holders of ${role}: no answer`)), IDP_MS) })
    const people = Promise.race([idp<KeycloakUser[]>(`/roles/${enc(role)}/users?briefRepresentation=true&first=0&max=1000`), late]).then((res) => {
      if (res.status === 404) return []
      if (res.status !== 200) throw new Error(`holders of ${role}: HTTP ${res.status}`)
      return res.body.filter((u) => u.enabled !== false && !u.username?.startsWith('service-account-')).map((u) => u.username)
    }).finally(() => clearTimeout(timer))
    people.catch(() => held.delete(role))
    held.set(role, { at: now(), people })
    return people
  }

  // Where a review goes that only its sender could decide: the next level, or null when there is none. undefined: somebody else can decide.
  // A role that Keycloak does not list the sender under says nothing about the sender, so it changes nothing.
  async function instead(groups: string[], users: string[], sender: string): Promise<string | null | undefined> {
    if (users.some((u) => u !== sender)) return undefined
    const people = (await Promise.all(groups.map(holders))).flat()
    if (!people.includes(sender) || people.some((u) => u !== sender)) return undefined
    return !groups.includes(NEXT_LEVEL) && (await holders(NEXT_LEVEL)).some((u) => u !== sender) ? NEXT_LEVEL : null
  }
  const levelName = async (svc: string): Promise<string> =>
    (await gw<{ ten: string }[]>(svc, `/data/vai_tro?ma=eq.${NEXT_LEVEL}&select=ten`).catch(() => []))[0]?.ten || 'Ban Giám đốc'

  // Who decides instead of a sender who alone holds these groups, by name; null when somebody of the groups can.
  const above = async (svc: string, groups: string[], sender: string): Promise<string | null> => (await instead(groups, [], sender)) ? levelName(svc) : null

  // What the case is about to say of a review that has just opened: the next look writes it within seconds, and until then its sender would
  // read that they look at their own request. Only for that moment: later the note itself counts.
  async function soon(svc: string, doc: Document, task: FlowableTask, vars: Record<string, unknown>, sender: { username: string; roles: string[] }): Promise<Record<string, unknown>> {
    if (task.assignee || levelUpOf(vars, task) || !(now() - Date.parse(task.createTime ?? '') < SOON_MS)) return vars
    const groups = reviewGroups(doc, new Map(Object.entries(vars))).get(task.taskDefinitionKey)
    if (!groups?.some((g) => sender.roles.includes(g))) return vars
    try {
      const to = await instead(groups, [], sender.username)
      return to ? { ...vars, [LEVEL_VAR]: JSON.stringify([...levelUps(vars), { task: task.id, step: task.name, at: task.createTime, to, name: await levelName(svc) }]) } : vars
    } catch (err) {
      log.warn({ err, task: task.id }, 'not known whether the sender is the only approver')
      return vars
    }
  }

  // Returns what the case now says about its tasks, for the next open task of the same case.
  async function offer(svc: string, task: FlowableTask, vars: Record<string, unknown>): Promise<string | undefined> {
    const path = `/workflow/runtime/tasks/${enc(task.id)}/identitylinks`
    const links = (await gw<IdentityLink[]>(svc, path)).filter((l) => l.type === 'candidate')
    const groups = links.flatMap((l) => l.group ?? []), to = await instead(groups, links.flatMap((l) => l.user ?? []), String(vars.initiator))
    const all = levelUps(vars), told = all.find((l) => l.task === task.id)
    let note: string | undefined
    if (to === undefined ? told?.to === null : told?.to !== to) {
      const rest = all.filter((l) => l.task !== task.id)
      const list = to === undefined ? rest : [...rest, { task: task.id, step: task.name, at: new Date(now()).toISOString(), to, name: await levelName(svc) }].slice(-20)
      note = JSON.stringify(list)
      await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`, { method: 'PUT', body: [{ name: LEVEL_VAR, type: 'string', value: note }] })
    }
    // After the note: a note without the offer is put right by the next look, an offer without the note would never be explained.
    if (to) {
      await gw(svc, path, { method: 'POST', body: { group: to, type: 'candidate' } })
      log.info({ task: task.id, step: task.taskDefinitionKey, to }, 'review offered to the next level: its sender was the only approver')
    }
    return note
  }

  // Said by the dry run of a step that one person alone decides: what happens when that person is the sender. '' when it cannot be known.
  async function whenAlone(svc: string, groups: string[]): Promise<string> {
    try {
      const people = [...new Set((await Promise.all(groups.map(holders))).flat())]
      if (people.length !== 1) return ''
      const to = await instead(groups, [], people[0]!), level = await levelName(svc)
      return to ? `Chỉ có một người duyệt được bước này; khi chính người đó gửi, ${level} duyệt thay`
        : `Chỉ có một người duyệt được bước này; khi chính người đó gửi thì không gửi được, trừ khi thêm một người vào ${level}`
    } catch (err) {
      log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'dry run: holders of a step unknown')
      return ''
    }
  }

  let since: number | null = null, full = 0
  async function look(): Promise<void> {
    const svc = await bffToken(), started = now(), everything = since === null || started - full >= FULL_MS
    const docs = new Map<string, Promise<Document>>()
    const notes = new Map<string, string>()
    const docOf = (id: string) => docs.get(id) ?? docs.set(id, definitionXml(svc, id)).get(id)!
    let failed = false
    for (let start = 0; ; start += PAGE) {
      const { data } = await gw<{ data: FlowableTask[] }>(svc, '/workflow/query/tasks', { method: 'POST', body: { withoutCategory: true, includeProcessVariables: true,
        ...(!everything && { createdAfter: new Date(since! - OVERLAP_MS).toISOString() }), start, size: PAGE, sort: 'createTime', order: 'asc' } })
      for (const task of data) {
        const vars: Record<string, unknown> = Object.fromEntries((task.variables ?? []).map((v) => [v.name, v.value]))
        if (notes.has(task.processInstanceId)) vars[LEVEL_VAR] = notes.get(task.processInstanceId)
        if (task.assignee || typeof vars.initiator !== 'string' || !vars.initiator) continue
        try {
          const groups = reviewGroups(await docOf(task.processDefinitionId), new Map(Object.entries(vars))).get(task.taskDefinitionKey)
          if (groups && (levelUpOf(vars, task) || await instead(groups, [], vars.initiator) !== undefined)) {
            const note = await offer(svc, task, vars)
            if (note !== undefined) notes.set(task.processInstanceId, note)
          }
        } catch (err) {
          // Decided or withdrawn meanwhile, or one definition that cannot be read: the others still get their turn.
          if ((err as { status?: number }).status === 404) continue
          failed = true
          log.warn({ err, detail: (err as { detail?: unknown }).detail, task: task.id }, 'review not checked for its sender being the only approver')
        }
      }
      if (data.length < PAGE) break
    }
    if (everything) full = started
    // What failed is read again until the next look at everything.
    since = failed ? Math.max(since ?? 0, started - FULL_MS) : started
  }
  let running: Promise<void> | null = null
  // One look at a time; whoever asks meanwhile waits for the one under way.
  const sweep = (): Promise<void> => running ??= look().finally(() => { running = null })
  function start(): void {
    const tick = async () => {
      await sweep().catch((err: unknown) => log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'open reviews not checked'))
      setTimeout(tick, TICK_MS).unref()
    }
    void tick()
  }

  // The name of a step that this sender's request must pass and that nobody could then decide, or null. vars: what the request would start with.
  // Only somebody with nobody above them can be stopped, so everyone else costs one cached answer. An outage stops nobody: null.
  type DeadEnd = { step: string; level: string } | null
  async function deadEnd(...of: Parameters<typeof findDeadEnd>): Promise<DeadEnd> {
    const began = now(), found = await findDeadEnd(...of)
    // The refusal asks for one more person: whoever has just been added counts, so nobody is stopped by a remembered answer.
    if (!found || [...held.values()].every((h) => h.at >= began)) return found
    held.clear()
    return findDeadEnd(...of)
  }
  async function findDeadEnd(svc: string, definitionId: string, sender: string, vars: FlowableVariable[], config: Record<string, unknown>): Promise<DeadEnd> {
    try {
      if ((await holders(NEXT_LEVEL)).some((u) => u !== sender)) return null
      const doc = await definitionXml(svc, definitionId)
      const graph = flowGraph(doc)
      const known: Known = new Map(Object.entries({ ...config, ...Object.fromEntries(vars.map((v) => [v.name, v.value])) }))
      const typed = [...vars]
      if (parseLookups(dataObjects(doc)).length) {
        const read = gw as Parameters<typeof runLookups>[0]
        for (const v of await runLookups(read, svc, Object.fromEntries(known), await loadSources(read, svc))) { typed.push(v); known.set(v.name, v.value) }
      }
      // The steps that would stop, and whether the groups of every step are known.
      const stops = async () => {
        const groups = reviewGroups(doc, known), stuck = new Set<string>()
        for (const [id, of] of groups) {
          // A step with a time limit goes on by itself.
          const timed = [...graph.nodes.values()].some((n) => n.kind === 'boundaryEvent' && n.attachedTo === id)
          if (of && !timed && await instead(of, [], sender) === null) stuck.add(id)
        }
        return { stuck, settled: ![...groups.values()].includes(undefined) }
      }
      const first = await stops()
      if (first.settled && !first.stuck.size) return null
      await decide(svc, doc, graph, known, typed)
      const { stuck } = await stops()
      const met: string[] = [], seen = new Set<string>(), queue = graph.start ? [graph.start] : []
      while (queue.length) {
        const id = queue.shift()!
        if (seen.has(id)) continue
        seen.add(id)
        if (stuck.has(id)) { met.push(id); continue }
        const node = graph.nodes.get(id)!
        if (node.kind === 'endEvent' && outcomeOf(id) !== 'rejected') return null
        if (!node.supplement) queue.push(...waysOut(doc, graph, id, known))
      }
      return met.length ? { step: graph.nodes.get(met[0]!)!.name || met[0]!, level: await levelName(svc) } : null
    } catch (err) {
      log.warn({ err, detail: (err as { detail?: unknown }).detail, definition: definitionId }, 'not known whether somebody can approve this request')
      return null
    }
  }

  // Asks the rule tables before the first person, as the engine will: their answers choose the way and may name the approver.
  async function decide(svc: string, doc: Document, graph: ReturnType<typeof flowGraph>, known: Known, typed: FlowableVariable[]): Promise<void> {
    const el = new Map(byTag(doc, NS.bpmn, 'serviceTask').map((e) => [e.getAttribute('id'), e])), seen = new Set<string>()
    for (let at = graph.start; at && !seen.has(at);) {
      seen.add(at)
      const task = el.get(at)
      if (graph.nodes.get(at)?.kind === 'userTask' || task?.getAttributeNS(NS.flowable, 'topic')?.startsWith('plugin.')) return
      const key = task?.getAttributeNS(NS.flowable, 'type') === 'dmn' && byTag(task, NS.flowable, 'string')[0]?.textContent?.trim()
      const rows = key ? await executeDecision(gw, svc, key, typed) : []
      // Several rows are a list of reasons, which no route reads.
      if (rows.length === 1) for (const [name, value] of Object.entries(rows[0]!)) { typed.push({ name, type: typeof value === 'number' ? 'long' : typeof value === 'boolean' ? 'boolean' : 'string', value }); known.set(name, value) }
      const next = waysOut(doc, graph, at, known).filter((id) => graph.nodes.get(id)?.kind !== 'boundaryEvent')
      at = next.length === 1 ? next[0]! : null
    }
  }

  return { sweep, start, deadEnd, whenAlone, above, soon }
}

// The steps after one, without those its conditions rule out.
function waysOut(doc: Document, graph: ReturnType<typeof flowGraph>, id: string, known: Known): string[] {
  const flows = byTag(doc, NS.bpmn, 'sequenceFlow').filter((f) => f.getAttribute('sourceRef') === id)
  const byDefault = byTag(doc, NS.bpmn, 'exclusiveGateway').find((g) => g.getAttribute('id') === id)?.getAttribute('default')
  const judged = flows.map((f) => ({ id: f.getAttribute('id'), to: f.getAttribute('targetRef')!, holds: ((c) => c ? holds(c.textContent ?? '', known) : true)(byTag(f, NS.bpmn, 'conditionExpression')[0]) }))
  const sure = byDefault && judged.find((f) => f.id !== byDefault && f.holds)
  if (sure) return [sure.to]
  const boundary = graph.next.get(id)!.filter((to) => graph.nodes.get(to)?.attachedTo === id)
  return [...judged.filter((f) => f.holds !== false).map((f) => f.to), ...boundary]
}
