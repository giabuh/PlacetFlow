// SPDX-License-Identifier: Apache-2.0
// The impact of a task for the person looking at it (spec B6, B7). The graph slice around a request is read once per graph
// version (any sync that changes something bumps it); the factors are computed on every call because some depend on the
// viewer (self-review, a shared contact with them) and on today's date.
import { expenseConfig, requestFacts } from './expense.ts'
import { impactOf, type Held } from './impact.ts'
import { vnToday } from './dates.ts'
import { varsOf } from '../requests/instances.ts'
import { keyOf } from '../workflow/system.ts'
import { createHash } from 'node:crypto'
import { readyNow, templateSummary } from './narrate.ts'
import { goiYOf } from '../tro-ly/goi-y.ts'
import { nguonCu } from './nguon-cu.ts'
import type {
  BffTokenFn,
  EkgLog,
  ErrorWithDetail,
  FlowableTask,
  GoiYResult,
  GwFn,
  HienThi,
  ImpactComputed,
  ImpactLevelResult,
  ImpactSummaryResponse,
  ImpactSlice,
  NarratorFn,
  NguonCuItem,
  NguonNgoaiStaleRow,
  RequestFacts,
  TaskImpactResponse,
} from './types.ts'
// The suggestion as the reviewer saw it, kept with the decision (Hộp đen counts how often it was followed).
const sealedGoiY = ({ muc, ketLuan, chips }: GoiYResult) => ({ muc, ketLuan, chips: chips.map(({ ma, muc: m, nhan }) => ({ ma, muc: m, nhan })) })

// The impact as the case page shows it: what is sealed, and what `dau` names.
const shownImpact = (impact: ImpactComputed, goiY: GoiYResult) => ({ level: impact.level, budget: impact.budget,
  factors: impact.factors.map(({ code, dimension, level, text, facts }) => ({ code, dimension, level, text, facts })), goiY: sealedGoiY(goiY) })
type Shown = { impact: ReturnType<typeof shownImpact>; graph: Record<string, unknown> }
const dauOf = (impact: Shown['impact']): string => createHash('sha256').update(JSON.stringify(impact)).digest('hex').slice(0, 16)

const enc = encodeURIComponent
const CACHE = 500
// How long an approval may be missing from the graph and still be told as "just now": a sync takes a minute at most, but a case whose paper is
// being issued counts as spent only once it has ended. After that it waits for somebody else, which the graph tells.
const JUST = 60 * 60_000

type EkgState = { version?: number | null; syncedAt?: string | null; error?: string | null }
type ImpactUser = { username: string; name?: string }
// The two warnings that name requests which wait beside this one.
const WAITING = ['budget.crowded', 'knockon.pendingShortfall']
const HELD = 60_000 // who has them is read again after a minute, so the page, its summary and the seal of a decision say the same

export function createImpactService({ gw, bffToken, narrate, log, today = vnToday, canCu, heldBy }: {
  gw: GwFn
  bffToken: BffTokenFn
  narrate: NarratorFn
  log: EkgLog
  today?: () => string
  canCu?: (svc: string, task: FlowableTask) => Promise<unknown>
  heldBy?: (svc: string, user: ImpactUser, cases: string[]) => Promise<Held>
}) {
  const held = new Map<string, { at: number; found: Held }>()
  const starts = new Map<string, string>()
  const slices = new Map<string, ImpactSlice>()
  // The figures this server showed, so a decision seals those and not the ones of a later moment. Lost on a restart: then only equal figures count.
  const showed = new Map<string, Shown>()
  const showedKey = (user: ImpactUser, task: FlowableTask, dau: string): string => JSON.stringify([user.username, task.id, dau])
  const sentTo = (user: ImpactUser, task: FlowableTask): boolean => {
    const start = JSON.stringify([user.username, task.id]).slice(0, -1) + ','
    return [...showed.keys()].some((key) => key.startsWith(start))
  }
  // What the seal says when the page did not name figures of this server. daGui: it had sent some to this person for this task, so
  // "not on the page" cannot be vouched for. Without daGui nothing is known: a restart forgets.
  const notShown = (user: ImpactUser, task: FlowableTask, seen?: string | null): { hienThi: HienThi; daGui?: true } => {
    const sent = sentTo(user, task)
    return { hienThi: seen === undefined ? 'khong-ro' : seen === null && !sent ? 'chua-hien' : 'khong-khop', ...(sent && { daGui: true as const }) }
  }
  const approvals = new Map<string, { by: string; unit: string; year: number; amount: number; at: number }>()
  let version: number | null = null
  let nguonRows: [NguonNgoaiStaleRow[], Array<{ view: string }>] | null = null
  const remember = <V>(map: Map<string, V>, key: string, value: V): V => {
    if (map.size >= CACHE) map.delete(map.keys().next().value!)
    map.set(key, value)
    return value
  }

  // When the request was sent: its instance's start, which never changes.
  async function startOf(svc: string, pid: string): Promise<string> {
    if (starts.has(pid)) return starts.get(pid)!
    const h = await gw(svc, `/workflow/history/historic-process-instances/${enc(pid)}`) as { startTime?: string } | null
    if (!h?.startTime) throw new Error(`process instance ${pid} has no start time`)
    return remember(starts, pid, h.startTime)
  }

  async function stateOf(svc: string): Promise<EkgState | null> {
    const state = await gw(svc, '/data/rpc/ekg_state', { method: 'POST', body: {} }) as EkgState | null
    if ((state?.version ?? null) !== version) {
      version = state?.version ?? null
      slices.clear()
      nguonRows = null
    }
    return state
  }

  async function sliceOf(svc: string, r: RequestFacts): Promise<ImpactSlice> {
    const p = { exclude: r.key, unit: r.unit, year: r.year, vendorTaxCode: r.vendorTaxCode, category: r.category, process: r.process, submitter: r.submitter }
    const key = JSON.stringify(p)
    if (slices.has(key)) return slices.get(key)!
    const slice = await gw(svc, '/data/rpc/ekg_slice', { method: 'POST', body: { p } }) as ImpactSlice
    // A sync may have committed between the state read and this one: a slice of another version is used once, never kept.
    return slice?.state?.version === version ? remember(slices, key, slice) : slice
  }

  // shortcut: rows cached per graph version, so a read failure that changes no data shows after the next sync that does.
  async function nguonCuFor(svc: string): Promise<NguonCuItem[]> {
    try {
      nguonRows ??= await Promise.all([gw(svc, '/data/nguon_ngoai?select=slug,ten,phong_ban,doc_luc,loi,loi_luc') as Promise<NguonNgoaiStaleRow[]>,
        gw(svc, '/data/ekg_nguon?view=like.ngoai_*&trang_thai=eq.hoat-dong&select=view') as Promise<Array<{ view: string }>>])
      return nguonCu({ nguon: nguonRows[0], dangKy: nguonRows[1].map((r) => r.view), today: today() })
    } catch (e) {
      log.warn({ err: e, detail: (e as ErrorWithDetail).detail }, 'stale sources unreadable')
      return []
    }
  }

  async function factsOf(svc: string, task: FlowableTask, vars: Record<string, unknown>): Promise<RequestFacts | null> {
    return requestFacts({ pid: task.processInstanceId, processKey: keyOf(task.processDefinitionId)!, vars,
      startedAt: await startOf(svc, task.processInstanceId) }) as RequestFacts | null
  }

  // Who has the requests these warnings name. Not knowing leaves the warnings as they were.
  async function holdersOf(svc: string, user: ImpactUser, impact: ImpactComputed): Promise<Held | undefined> {
    const cases = [...new Set(impact.factors.filter((f) => WAITING.includes(f.code)).flatMap((f) => f.related))].flatMap((key) => (key.startsWith('Request:pi:') ? key.slice('Request:pi:'.length) : []))
    if (!heldBy || !cases.length) return undefined
    const key = JSON.stringify([user.username, ...cases]), known = held.get(key)
    if (known && Date.now() - known.at < HELD) return known.found
    try {
      return remember(held, key, { at: Date.now(), found: await heldBy(svc, user, cases) }).found
    } catch (e) {
      log.warn({ err: e, detail: (e as ErrorWithDetail).detail }, 'holders of the waiting requests unavailable')
      return undefined
    }
  }

  // told: for the case page, which says who has the requests that wait beside this one; a list only needs the level.
  async function compute(svc: string, user: ImpactUser, task: FlowableTask, vars: Record<string, unknown>, state: EkgState | null, facts?: RequestFacts | null, told = false): Promise<ImpactComputed | null> {
    const request = facts ?? await factsOf(svc, task, vars)
    if (!request) return null
    const slice = await sliceOf(svc, request)
    const work = (who?: Held) => impactOf({ request, slice, viewer: { username: user.username }, today: today(), held: who })
    const plain = work(), who = told ? await holdersOf(svc, user, plain) : undefined
    const impact = who ? work(who) : plain
    if (!impact.budget) return impact
    const counted = new Set((slice.peers ?? []).filter((p) => p.props.status !== 'pending').map((p) => p.key))
    const missing = [...approvals].filter(([key, a]) => a.by === user.username && a.unit === request.unit && a.year === request.year && key !== request.key && Date.now() - a.at < JUST && !counted.has(key))
    if (!missing.length) return impact
    return { ...impact, budget: { ...impact.budget, justApproved: { count: missing.length, amount: missing.reduce((sum, [, a]) => sum + a.amount, 0) } } }
  }

  // The graph hears of an approval seconds to minutes later. Until then the next request of the same unit says what its budget leaves out.
  // shortcut: kept by this server alone; with several, or after a restart, the figures are only as new as "đọc lúc" says.
  async function noteApproval(user: ImpactUser, task: FlowableTask, vars: Record<string, unknown>): Promise<void> {
    if (!expenseConfig(vars)) return
    const r = await factsOf(await bffToken(), task, vars)
    if (r) remember(approvals, r.key, { by: user.username, unit: r.unit, year: r.year, amount: r.amount, at: Date.now() })
  }

  // tomTat false: the figures only, without the model's summary (the assistant reads many at once).
  async function impactFor(user: ImpactUser, task: FlowableTask, vars: Record<string, unknown>, { tomTat = true }: { tomTat?: boolean } = {}): Promise<TaskImpactResponse | null> {
    if (!expenseConfig(vars)) return null
    const svc = await bffToken()
    const state = await stateOf(svc)
    const impact = await compute(svc, user, task, vars, state, null, tomTat)
    if (!impact) return null
    const cu = await nguonCuFor(svc)
    const goiY = goiYOf(impact, cu) as GoiYResult
    const shown = shownImpact(impact, goiY)
    const dau = dauOf(shown)
    // The short form is read by an assistant, which is not the case page.
    if (tomTat) remember(showed, showedKey(user, task, dau), { impact: shown, graph: graphOf(state, cu) })
    const summary = tomTat ? await readyNow(narrate(impact)) : null
    return { dau, level: impact.level, summary: tomTat ? summary ?? { text: templateSummary(impact), by: 'template' } : null, ...(tomTat && !summary && { dangViet: true as const }),
      budget: impact.budget, factors: impact.factors, graph: impact.graph, goiY, syncedAt: state?.syncedAt ?? null, syncError: Boolean(state?.error) }
  }

  // The model's sentence for the same figures, once it is written.
  async function summaryFor(user: ImpactUser, task: FlowableTask, vars: Record<string, unknown>): Promise<ImpactSummaryResponse | null> {
    if (!expenseConfig(vars)) return null
    const svc = await bffToken()
    const impact = await compute(svc, user, task, vars, await stateOf(svc), null, true)
    return impact && { dau: dauOf(shownImpact(impact, goiYOf(impact, await nguonCuFor(svc)) as GoiYResult)), summary: await narrate(impact) }
  }

  const graphOf = (state: EkgState | null, cu: NguonCuItem[]): Record<string, unknown> =>
    ({ version: state?.version ?? null, syncedAt: state?.syncedAt ?? null, syncError: Boolean(state?.error), ...(cu.length && { nguonCu: cu }) })

  // What the reviewer was shown, for the decision black box (spec 3): the same facts and factors as impactFor, without the
  // narration. Never throws: a graph that cannot be read is recorded as such.
  // seen: the `dau` the case page had on the screen, null when it had none yet, undefined when no case page was open. It only picks
  // among this server's own figures; `impact` holds what was shown, `tinhToan` what the server found and nobody is known to have seen.
  // extra: the device evidence of the decision ({ xacThuc, thietBi }), merged into the body as is.
  async function sealFor(user: ImpactUser, task: FlowableTask, vars: Record<string, unknown>, extra: Record<string, unknown> = {}, seen?: string | null): Promise<Record<string, unknown> | null> {
    if (!expenseConfig(vars)) return null
    const decider = { username: user.username, name: user.name ?? user.username }
    // Its own read, independent of the impact: a failure here only marks the clauses as unreadable.
    let clauses: Record<string, unknown> = {}
    if (canCu) {
      try {
        clauses = { quyChe: await canCu(await bffToken(), task) }
      } catch (e) {
        log.warn({ err: e, task: task.id }, 'decision seal: regulation clauses unreadable')
        clauses = { quyChe: null, quyCheLoi: true }
      }
    }
    try {
      const svc = await bffToken()
      const state = await stateOf(svc)
      const request = await factsOf(svc, task, vars)
      const impact = request && await compute(svc, user, task, vars, state, request, true)
      if (!impact) throw new Error('request facts unreadable')
      const cu = await nguonCuFor(svc)
      const now: Shown = { impact: shownImpact(impact, goiYOf(impact, cu) as GoiYResult), graph: graphOf(state, cu) }
      const shown = !seen ? undefined : dauOf(now.impact) === seen ? now : showed.get(showedKey(user, task, seen))
      return { v: 1, request: { pid: task.processInstanceId, key: request.key, title: request.label, amount: request.amount, unit: request.unit, category: request.category },
        decider, step: task.name, graph: (shown ?? now).graph, ...(shown ? { hienThi: 'da-hien', impact: shown.impact } : { ...notShown(user, task, seen), impact: null, tinhToan: now.impact }),
        ...clauses, ...extra }
    } catch (e) {
      log.warn({ err: e, task: task.id }, 'decision seal: impact unreadable')
      const shown = seen ? showed.get(showedKey(user, task, seen)) : undefined
      return { v: 1, request: { pid: task.processInstanceId }, decider, step: task.name, graph: shown?.graph ?? null, impact: shown?.impact ?? null, ...(shown ? { hienThi: 'da-hien' } : seen !== undefined && notShown(user, task, seen)), loi: 'Không đọc được số liệu tác động lúc quyết định', ...clauses, ...extra }
    }
  }

  async function levelOf(user: ImpactUser, task: FlowableTask, vars: Record<string, unknown>): Promise<ImpactLevelResult | null> {
    if (!expenseConfig(vars)) return null
    try {
      const svc = await bffToken()
      const request = await factsOf(svc, task, vars)
      const impact = request && await compute(svc, user, task, vars, await stateOf(svc), request)
      // Facts that cannot be read (no amount, no unit) are not "no data": batch approval must not pass them unchecked.
      if (!impact) return { level: null, failed: true }
      const b = impact.budget
      return { level: impact.level, failed: false, ...(b && { budget: { key: `${request.unit}:${request.year}`, limit: b.limit, remaining: b.remaining, amount: b.amount } }) }
    } catch (e) {
      log.warn({ err: e, detail: (e as ErrorWithDetail).detail, task: task.id }, 'impact level unavailable')
      return { level: null, failed: true }
    }
  }

  // The inbox: Flowable tasks with their process variables. The requester's own supplement step never shows a level.
  async function levelsFor(user: ImpactUser, tasks: FlowableTask[]): Promise<Map<string, ImpactLevelResult>> {
    const levels = new Map<string, ImpactLevelResult>()
    const wanted = tasks.map((t) => ({ t, vars: varsOf(t.variables) as Record<string, unknown> }))
      .filter(({ t, vars }) => expenseConfig(vars) && !(t.assignee && t.assignee === vars.initiator))
    if (!wanted.length) return levels
    let svc: string
    let state: EkgState | null
    try {
      svc = await bffToken()
      state = await stateOf(svc)
    } catch (e) {
      log.warn({ err: e }, 'impact levels unavailable')
      for (const { t } of wanted) levels.set(t.id, { level: null, failed: true })
      return levels
    }
    // shortcut: one slice read per task on the first load after a sync (cached after); batch them into one RPC if inboxes grow past ~200.
    await Promise.all(wanted.map(async ({ t, vars }) => {
      try {
        const impact = await compute(svc, user, t, vars, state)
        const high = impact?.level === 'cao' || impact?.level === 'nghiem-trong'
        levels.set(t.id, impact ? { level: impact.level, failed: false, ...(high && { why: goiYOf(impact).chips[0]?.nhan }) } : { level: null, failed: true })
      } catch (e) {
        log.warn({ err: e, detail: (e as ErrorWithDetail).detail, task: t.id }, 'impact level unavailable')
        levels.set(t.id, { level: null, failed: true })
      }
    }))
    return new Map(wanted.filter(({ t }) => levels.has(t.id)).map(({ t }) => [t.id, levels.get(t.id)!]))
  }

  return { impactFor, summaryFor, sealFor, levelOf, levelsFor, noteApproval }
}
