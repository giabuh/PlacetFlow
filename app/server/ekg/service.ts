// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The impact of a task for the person looking at it (spec B6, B7). The graph slice around a request is read once per graph
// version (any sync that changes something bumps it); the factors are computed on every call because some depend on the
// viewer (self-review, a shared contact with them) and on today's date.
import { expenseConfig, requestFacts } from './expense.ts'
import { impactOf } from './impact.ts'
import { vnToday } from './dates.ts'
import { varsOf } from '../requests/instances.ts'
import { keyOf } from '../workflow/system.ts'
import { goiYOf } from '../tro-ly/goi-y.ts'
import { nguonCu } from './nguon-cu.ts'
// The suggestion as the reviewer saw it, kept with the decision (Hộp đen counts how often it was followed).
const sealedGoiY = ({ muc, ketLuan, chips }) => ({ muc, ketLuan, chips: chips.map(({ ma, muc: m, nhan }) => ({ ma, muc: m, nhan })) })

const enc = encodeURIComponent
const CACHE = 500

export function createImpactService({ gw, bffToken, narrate, log, today = vnToday, canCu }) {
  const starts = new Map()
  const slices = new Map()
  let version = null
  let nguonRows = null
  const remember = (map, key, value) => {
    if (map.size >= CACHE) map.delete(map.keys().next().value)
    map.set(key, value)
    return value
  }

  // When the request was sent: its instance's start, which never changes.
  async function startOf(svc, pid) {
    if (starts.has(pid)) return starts.get(pid)
    const h = await gw(svc, `/workflow/history/historic-process-instances/${enc(pid)}`)
    if (!h?.startTime) throw new Error(`process instance ${pid} has no start time`)
    return remember(starts, pid, h.startTime)
  }

  async function stateOf(svc) {
    const state = await gw(svc, '/data/rpc/ekg_state', { method: 'POST', body: {} })
    if ((state?.version ?? null) !== version) {
      version = state?.version ?? null
      slices.clear()
      nguonRows = null
    }
    return state
  }

  async function sliceOf(svc, r) {
    const p = { exclude: r.key, unit: r.unit, year: r.year, vendorTaxCode: r.vendorTaxCode, category: r.category, process: r.process, submitter: r.submitter }
    const key = JSON.stringify(p)
    if (slices.has(key)) return slices.get(key)
    const slice = await gw(svc, '/data/rpc/ekg_slice', { method: 'POST', body: { p } })
    // A sync may have committed between the state read and this one: a slice of another version is used once, never kept.
    return slice?.state?.version === version ? remember(slices, key, slice) : slice
  }

  // shortcut: rows cached per graph version, so a read failure that changes no data shows after the next sync that does.
  async function nguonCuFor(svc) {
    try {
      nguonRows ??= await Promise.all([gw(svc, '/data/nguon_ngoai?select=slug,ten,phong_ban,doc_luc,loi,loi_luc'),
        gw(svc, '/data/ekg_nguon?view=like.ngoai_*&trang_thai=eq.hoat-dong&select=view')])
      return nguonCu({ nguon: nguonRows[0], dangKy: nguonRows[1].map((r) => r.view), today: today() })
    } catch (e) {
      log.warn({ err: e, detail: e.detail }, 'stale sources unreadable')
      return []
    }
  }

  async function factsOf(svc, task, vars) {
    return requestFacts({ pid: task.processInstanceId, processKey: keyOf(task.processDefinitionId), vars,
      startedAt: await startOf(svc, task.processInstanceId) })
  }

  async function compute(svc, user, task, vars, state, facts) {
    const request = facts ?? await factsOf(svc, task, vars)
    if (!request) return null
    return impactOf({ request, slice: await sliceOf(svc, request), viewer: { username: user.username }, today: today() })
  }

  // tomTat false: the figures only, without the model's summary (the assistant reads many at once).
  async function impactFor(user, task, vars, { tomTat = true } = {}) {
    if (!expenseConfig(vars)) return null
    const svc = await bffToken()
    const state = await stateOf(svc)
    const impact = await compute(svc, user, task, vars, state)
    if (!impact) return null
    return { level: impact.level, summary: tomTat ? await narrate(impact) : null, budget: impact.budget, factors: impact.factors, graph: impact.graph,
      goiY: goiYOf(impact, await nguonCuFor(svc)), syncedAt: state?.syncedAt ?? null, syncError: Boolean(state?.error) }
  }

  // What the reviewer was shown, for the decision black box (spec 3): the same facts and factors as impactFor, without the
  // narration. Never throws: a graph that cannot be read is recorded as such.
  // extra: the device evidence of the decision ({ xacThuc, thietBi }), merged into the body as is.
  async function sealFor(user, task, vars, extra = {}) {
    if (!expenseConfig(vars)) return null
    const decider = { username: user.username, name: user.name ?? user.username }
    // Its own read, independent of the impact: a failure here only marks the clauses as unreadable.
    let clauses = {}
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
      const impact = request && await compute(svc, user, task, vars, state, request)
      if (!impact) throw new Error('request facts unreadable')
      const cu = await nguonCuFor(svc)
      return { v: 1, request: { pid: task.processInstanceId, key: request.key, title: request.label, amount: request.amount, unit: request.unit, category: request.category },
        decider, step: task.name, graph: { version: state?.version ?? null, syncedAt: state?.syncedAt ?? null, syncError: Boolean(state?.error), ...(cu.length && { nguonCu: cu }) },
        impact: { level: impact.level, budget: impact.budget,
          factors: impact.factors.map(({ code, dimension, level, text, facts }) => ({ code, dimension, level, text, facts })),
          goiY: sealedGoiY(goiYOf(impact, cu)) },
        ...clauses, ...extra }
    } catch (e) {
      log.warn({ err: e, task: task.id }, 'decision seal: impact unreadable')
      return { v: 1, request: { pid: task.processInstanceId }, decider, step: task.name, graph: null, impact: null, loi: 'Không đọc được đồ thị lúc quyết định', ...clauses, ...extra }
    }
  }

  async function levelOf(user, task, vars) {
    if (!expenseConfig(vars)) return null
    try {
      const svc = await bffToken()
      const impact = await compute(svc, user, task, vars, await stateOf(svc))
      // Facts that cannot be read (no amount, no unit) are not "no data": batch approval must not pass them unchecked.
      return impact ? { level: impact.level, failed: false } : { level: null, failed: true }
    } catch (e) {
      log.warn({ err: e, detail: e.detail, task: task.id }, 'impact level unavailable')
      return { level: null, failed: true }
    }
  }

  // The inbox: Flowable tasks with their process variables. The requester's own supplement step never shows a level.
  async function levelsFor(user, tasks) {
    const levels = new Map()
    const wanted = tasks.map((t) => ({ t, vars: varsOf(t.variables) }))
      .filter(({ t, vars }) => expenseConfig(vars) && !(t.assignee && t.assignee === vars.initiator))
    if (!wanted.length) return levels
    let svc
    let state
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
        levels.set(t.id, impact ? { level: impact.level, failed: false } : { level: null, failed: true })
      } catch (e) {
        log.warn({ err: e, detail: e.detail, task: t.id }, 'impact level unavailable')
        levels.set(t.id, { level: null, failed: true })
      }
    }))
    return new Map(wanted.filter(({ t }) => levels.has(t.id)).map(({ t }) => [t.id, levels.get(t.id)]))
  }

  return { impactFor, sealFor, levelOf, levelsFor }
}
