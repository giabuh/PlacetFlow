// SPDX-License-Identifier: Apache-2.0
// "Chạy thử" (spec §7.6). The variables and the steps are pure. Nothing here reads a row: the route decides what may be
// read, because a rule such as sv_disciplined == true would otherwise reveal any person's record to any administrator.
import { randomBytes } from 'node:crypto'
import { NS, parseXml, serializeXml, byTag } from '../workflow/bpmn.ts'
import { onlyRoot, upload } from '../workflow/deploy.ts'
import { executeDecision } from '../workflow/rules.ts'
import { DEFAULTS, typed } from '../sources/lookup.ts'
import { validateDraftDmn } from '../workflow/validate.ts'
import { BAD_DAY, isDay } from '../workflow/day.ts'
import { HttpError } from '../errors.ts'
import { sourceLabel, columnLabel, UNNAMED_FIELD } from '../canvas/labels.ts'
import type { GwOptions } from '../infra/platform.ts'
import type { ProcessSpec, SourceRegistry, SpecApproval, SpecEnumValue, SpecFlowCondition, TryFieldError, TryStep, TryVariable } from './types.ts'

type GwLike = (token: string, path: string, opts?: GwOptions) => Promise<unknown>
type TryLog = {
  info: (obj: Record<string, unknown>, msg?: string) => void
  warn: (obj: Record<string, unknown>, msg?: string) => void
}
type TryFieldSpec = {
  id: string
  name?: string
  type: string
  required?: boolean
  values?: SpecEnumValue[]
}
type TryInputSpec = {
  fields: TryFieldSpec[]
  lookups: Array<{ name: string; view: string }>
}

const enc = encodeURIComponent
const NUMBER_TEXT = /^-?\d+(\.\d+)?$/
export const DRAFT_FILE = /^nhap_[0-9a-f]{32}_(dieuKien|capDuyet|t[1-9])\.dmn$/
const STALE_MS = 10 * 60 * 1000
export const CALL_MS = 30 * 1000
const ROLE_OF: Record<string, string> = { 'dieu-kien': 'dieuKien', 'cap-duyet': 'capDuyet' }

// gw has no timeout of its own, and a Flowable that stops answering must not leave the route, or the delete behind it,
// waiting. The call itself is not cancelled: one that succeeds later leaves a table, which startup cleanup removes.
export const timedOut = (ms: number): HttpError => Object.assign(new HttpError(504, 'Hệ thống không trả lời kịp, hãy chạy thử lại'), { detail: `draft call took over ${ms} ms` })
export function bounded<T>(call: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(timedOut(ms)), ms) })
  return Promise.race([call, late]).finally(() => clearTimeout(timer))
}

function typedField(f: TryFieldSpec, value: unknown, errors: TryFieldError[]): TryVariable | null {
  const at = `values.${f.id}`
  const name = f.name?.trim() || UNNAMED_FIELD
  if (value === undefined || value === null || value === '') { errors.push({ field: at, message: `Hãy nhập ${name}` }); return null }
  if (f.type === 'long') {
    if (typeof value === 'object' || !NUMBER_TEXT.test(String(value))) { errors.push({ field: at, message: `${name} phải là số` }); return null }
    return typed(f.id, value, 'number')
  }
  if (typeof value === 'object') { errors.push({ field: at, message: `${name} không hợp lệ` }); return null }
  if (f.type === 'enum' && !f.values!.some((v) => v.id === String(value))) { errors.push({ field: at, message: `${name} không có lựa chọn này` }); return null }
  if (f.type === 'date' && !isDay(value)) { errors.push({ field: at, message: `${name} ${BAD_DAY}` }); return null }
  return typed(f.id, value, 'text')
}

// Every input a table may read is sent, typed: a missing DMN variable gives no match rather than an error, which would
// read as a false pass. `looked` is flat by variable (cb_found, cb_ho_ten). `rows[name]` is a row the route read (null when
// it read and found none) and wins over `looked`. `defaults` lists the columns of a found row that took the kind's default.
export function tryVariables(spec: TryInputSpec, sources: SourceRegistry, { values, looked, username, rows = {} }: {
  values?: Record<string, unknown>
  looked?: Record<string, unknown>
  username: string
  rows?: Record<string, Record<string, unknown> | null>
}): { variables: TryVariable[]; defaults: string[]; errors: TryFieldError[] } {
  const errors: TryFieldError[] = []
  const variables: TryVariable[] = [{ name: 'initiator', type: 'string', value: username }]
  for (const f of spec.fields) {
    if (!f.required || f.type === 'file') continue
    const v = typedField(f, values?.[f.id], errors)
    if (v) variables.push(v)
  }
  const defaults: string[] = []
  for (const l of spec.lookups) {
    const read = Object.hasOwn(rows, l.name)
    const asked = looked?.[`${l.name}_found`]
    if (!read && typeof asked !== 'boolean') { errors.push({ field: `looked.${l.name}_found`, message: `Hãy chọn tìm thấy hay không tìm thấy ở nguồn ${sourceLabel({ sources }, l.view)}` }); continue }
    const found = read ? Boolean(rows[l.name]) : asked as boolean
    variables.push({ name: `${l.name}_found`, type: 'boolean', value: found })
    for (const [col, { kieu }] of Object.entries(sources[l.view].cot)) {
      const raw = !found ? undefined : read ? rows[l.name]![col] : looked?.[`${l.name}_${col}`]
      // String() throws on { toString: 1 } and turns ['a'] into a value nobody typed.
      if (!read && typeof raw === 'object' && raw !== null) { errors.push({ field: `looked.${l.name}_${col}`, message: `Giá trị của cột ${columnLabel({ sources }, l.view, col)} ở nguồn ${sourceLabel({ sources }, l.view)} không hợp lệ` }); continue }
      const usable = raw !== undefined && raw !== null && raw !== '' && (kieu !== 'number' || NUMBER_TEXT.test(String(raw))) && (kieu !== 'boolean' || raw === true || raw === false || raw === 'true' || raw === 'false')
      if (found && !usable) defaults.push(`${l.name}_${col}`)
      variables.push(typed(`${l.name}_${col}`, usable ? raw : DEFAULTS[kieu as keyof typeof DEFAULTS], kieu))
    }
  }
  return { variables, defaults, errors }
}

const stepOf = (a: SpecApproval, vars: Record<string, unknown>): TryStep => ({ id: a.id, name: a.name, group: a.groupFrom ? String(vars[a.groupFrom] ?? '') : a.group!.join(', ') })

// The approval steps a request would pass, by the same reading the generated gateways do. Not planSteps: that one walks
// the graph without evaluating gateways. It assumes the data does not change at a recheck, and the screen says so.
export function trySteps(spec: ProcessSpec, vars: Record<string, unknown>): TryStep[] {
  const matches = (c: SpecFlowCondition) => [c.value].flat().includes(vars[c.var] as string | number | boolean)
  const steps: TryStep[] = []
  for (const a of spec.approvals) {
    if (a.onlyIf && !matches(a.onlyIf)) continue
    steps.push(stepOf(a, vars))
    if (a.escalateIf && !matches(a.escalateIf)) break
  }
  return [...steps, { id: 'issue', name: spec.document!.stepName ?? 'Cấp văn bản', group: '' }]
}

// The draft table is deployed alone, under a random key, so two administrators never share one; it loses the comment
// before its root, which makes Flowable pick the wrong DMN schema (deploy.ts). A file of several decisions gives one draft
// per decision: the others are removed.
export function draftXml(xml: string, key: string, decision: string | null = null): string {
  const doc = onlyRoot(parseXml(xml))
  const decisions = byTag(doc, NS.dmn, 'decision')
  const keep = decision === null ? decisions[0] : decisions.find((d: Element) => d.getAttribute('id') === decision)
  if (!keep) throw new Error(`no decision ${decision} in draft file`)
  for (const d of decisions) if (d !== keep) d.parentNode!.removeChild(d)
  keep.setAttribute('id', key)
  return serializeXml(doc)
}

// Deploys each table of `dmns`, executes it with every input and deletes it, always. Returns the result rows by role.
export async function runDrafts(gw: GwLike, svc: string, dmns: Record<string, string>, context: Parameters<typeof validateDraftDmn>[1], variables: TryVariable[], log: Pick<TryLog, 'warn'>, { timeoutMs = CALL_MS }: { timeoutMs?: number } = {}): Promise<Record<string, Array<Record<string, unknown>>>> {
  const suffix = randomBytes(16).toString('hex')
  const deployed: string[] = []
  const results: Record<string, Array<Record<string, unknown>>> = {}
  try {
    for (const [part, xml] of Object.entries(dmns)) {
      const key = `nhap_${suffix}_${ROLE_OF[part]}`
      const draft = draftXml(xml, key)
      validateDraftDmn(draft, context)
      const dep = await bounded(gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(`${key}.dmn`, draft) }) as Promise<{ id: string }>, timeoutMs)
      deployed.push(dep.id)
      results[ROLE_OF[part]] = await bounded(executeDecision(gw, svc, key, variables) as Promise<Array<Record<string, unknown>>>, timeoutMs)
    }
    return results
  } catch (e) {
    // A deleted draft answers 400 from Flowable, which gw reports as a platform failure.
    if (/No decision found/.test(String((e as { detail?: unknown }).detail ?? ''))) throw new HttpError(409, 'Bản chạy thử vừa bị dọn, hãy chạy thử lại')
    throw e
  } finally {
    // Together, so a stuck delete does not hold the other.
    await Promise.all(deployed.map((id) => bounded(gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(id)}`, { method: 'DELETE' }), timeoutMs)
      .catch((err: unknown) => log.warn({ err, detail: (err as { detail?: unknown }).detail, id }, 'draft table left behind, startup cleanup removes it'))))
  }
}

// A crash can leave a draft behind. "_" is a wildcard in nameLike, so the exact name is checked here again, and a young
// draft is left alone: it may belong to a try that is running right now.
export async function cleanupDrafts(gw: GwLike, svc: string, log: TryLog, now = Date.now(), timeoutMs = CALL_MS): Promise<void> {
  const found = await bounded(gw(svc, '/workflow-dmn/dmn-repository/deployments?nameLike=nhap%25&size=1000') as Promise<{ data?: Array<{ id: string; name?: string; deploymentTime: string }> }>, timeoutMs)
  for (const d of found.data ?? []) {
    if (!DRAFT_FILE.test(String(d.name)) || !(now - Date.parse(d.deploymentTime) > STALE_MS)) continue
    try {
      await bounded(gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(d.id)}`, { method: 'DELETE' }), timeoutMs)
      log.info({ name: d.name }, 'stale draft table deleted')
    } catch (err) {
      // One that cannot be deleted must not keep the others; the next start tries it again.
      log.warn({ err, detail: (err as { detail?: unknown }).detail, id: d.id }, 'stale draft table not deleted')
    }
  }
}

// The start does not wait for this, and waitForPlatform does not prove Flowable answers: without demo data it only asks
// for a token and the bucket. So a failed listing is tried again a bounded number of times. Never rejects.
export async function cleanupDraftsLater(gw: GwLike, token: () => Promise<string>, log: TryLog, { tries = 20, waitMs = 30 * 1000, timeoutMs = CALL_MS }: { tries?: number; waitMs?: number; timeoutMs?: number } = {}): Promise<void> {
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      await cleanupDrafts(gw, await token(), log, Date.now(), timeoutMs)
      return
    } catch (err) {
      log.warn({ err, detail: (err as { detail?: unknown }).detail, attempt }, 'draft cleanup failed')
    }
    if (attempt < tries) await new Promise((r) => setTimeout(r, waitMs))
  }
}
