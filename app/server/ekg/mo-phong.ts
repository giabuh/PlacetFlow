// SPDX-License-Identifier: Apache-2.0
// Policy simulation: what an approval-level table would decide for this year's requests if a unit's head threshold or
// yearly limit were different. Pure: requests, budgets, the table's inputs and the changes in; the variables of each run
// and the summary out. The route runs the deployed table through Flowable twice per request (today's values, the new
// ones), so the answer is the real rule's, not a copy of it.
import { parseXml, byTag, NS } from '../workflow/bpmn.ts'
import type {
  MoPhongBudgetValues,
  MoPhongCase,
  MoPhongFormUnit,
  MoPhongLever,
  MoPhongRunResult,
  MoPhongSummary,
  MoPhongTable,
  MoneyChange,
} from './types.ts'

// A rule row's text (quy-che.ts candidates) names the input expressions its cells test; a row comparing the amount with
// one of these is one a new threshold or limit can move.
const LEVER = /\b[a-z][a-z0-9]*_(nguong_truong_phong|con_lai)\b/gi
const KIND: Record<string, MoPhongLever> = { nguong_truong_phong: 'nguong', con_lai: 'hanMuc' }
export function leversOf(ruleText: unknown): MoPhongLever[] {
  const text = String(ruleText ?? '')
  if (!/\bsotien\b/i.test(text)) return []
  return [...new Set([...text.matchAll(LEVER)].map((m) => KIND[m[1].toLowerCase()]))].sort()
}

// A decision table's input expressions and output names, in order; null when the XML has no table.
export function tableOf(xml: string): MoPhongTable | null {
  const table = (byTag(parseXml(xml), NS.dmn, 'decisionTable') as Element[])[0]
  if (!table) return null
  return {
    inputs: (byTag(table, NS.dmn, 'inputExpression') as Element[]).map((e) => ((byTag(e, NS.dmn, 'text') as Element[])[0]?.textContent ?? '').trim()),
    outputs: (byTag(table, NS.dmn, 'output') as Element[]).map((o) => o.getAttribute('name') ?? ''),
  }
}

// The variables of one run. Flowable answers "no match" for a missing input, so every input is set: the budget lookup's
// found / con_lai / nguong_truong_phong from the values, every other lookup found. null when an input is one this cannot
// set (the table reads something a threshold change says nothing about).
const INPUT = /^([a-z][a-z0-9]*)_(found|con_lai|nguong_truong_phong)$/i
export function variablesOf(inputs: string[], { amount, hasBudget, left, head }: MoPhongBudgetValues & { amount: number }): Record<string, number | boolean> | null {
  const budget = inputs.map((x) => x.match(INPUT)).find((m) => m && m[2] !== 'found')?.[1]
  const vars: Record<string, number | boolean> = { soTien: amount }
  for (const x of inputs) {
    if (x === 'soTien') continue
    const m = x.match(INPUT)
    if (!m) return null
    if (m[2] === 'found') vars[x] = m[1] === budget ? hasBudget : true
    else vars[x] = m[2] === 'con_lai' ? left : head
  }
  return vars
}

// One run's answer: the first output is the level (a role code), the reason the last filled output after it.
export function resultOf(row: Record<string, unknown> | null | undefined, outputs: string[]): MoPhongRunResult {
  const level = row?.[outputs[0]]
  const reason = (outputs.slice(1).map((o) => row?.[o]).filter((v) => typeof v === 'string' && v).at(-1) as string | undefined) ?? ''
  return { level: typeof level === 'string' ? level : null, reason }
}

const num = (x: unknown): number | null => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x))
const dayOf = (s: unknown): string => String(s ?? '').slice(0, 10)

export type MoPhongRequestInput = {
  key: string
  label: string
  unit: string
  process: string
  status?: string
  amount: unknown
  submittedAt?: string | null
  decidedAt?: string | null
  hidden?: boolean | null
}

export type MoPhongBudgetInput = {
  unit: string
  label?: string
  limit: unknown
  headThreshold: unknown
}

export type MoPhongChangeInput = {
  donVi: string
  nguong?: number
  hanMuc?: number
}

// The requests to run: of the given processes, sent on or before today, with an amount; each with the budget values of
// today and of the change. What is left on a day is the limit minus what the unit had approved before that day, over
// every process, as api.dinh_muc_con_lai counts. Approvals are not decided again: an approved request stays spent in
// both runs.
export function casesOf({ requests, budgets, changes, processes, today }: {
  requests: MoPhongRequestInput[]
  budgets: MoPhongBudgetInput[]
  changes: MoPhongChangeInput[]
  processes: string[]
  today: string
}): MoPhongCase[] {
  const budget = new Map(budgets.map((b) => [b.unit, { limit: num(b.limit) ?? 0, head: num(b.headThreshold) ?? 0 }]))
  const changed = new Map(changes.map((c) => [c.donVi, c]))
  const spent = requests.filter((r) => r.status === 'approved' && num(r.amount) !== null)
    .map((r) => ({ unit: r.unit, day: dayOf(r.decidedAt || r.submittedAt), amount: num(r.amount)! }))
  const usedBefore = (unit: string, day: string): number => spent.reduce((s, x) => (x.unit === unit && x.day < day ? s + x.amount : s), 0)
  const none: MoPhongBudgetValues = { hasBudget: false, left: 0, head: 0 }
  return requests
    .filter((r) => processes.includes(r.process) && num(r.amount) !== null && dayOf(r.submittedAt) && dayOf(r.submittedAt) <= today)
    .map((r) => {
      const day = dayOf(r.submittedAt)
      const b = budget.get(r.unit)
      const c: Partial<MoPhongChangeInput> = changed.get(r.unit) ?? {}
      const used = b ? usedBefore(r.unit, day) : 0
      return {
        key: r.key, label: r.label, unit: r.unit, process: r.process, day, amount: num(r.amount)!, ...(r.hidden && { hidden: true }),
        now: b ? { hasBudget: true, left: b.limit - used, head: b.head } : none,
        then: b ? { hasBudget: true, left: (c.hanMuc ?? b.limit) - used, head: c.nguong ?? b.head } : none,
      }
    })
}

export const MAX_LIST = 200
const TOP = 'ban-giam-doc'
// pairs: [{ case, now: { level, reason }, then: { level, reason } }]. "len": moves onto the board's desk; "ve": moves off
// it (a move between two other levels counts only in doiCap).
export function summarize(
  pairs: Array<{ case: { key: string; label: string; unit: string; day: string; amount: number; hidden?: boolean; now: { left: number }; then: { left: number } }; now: MoPhongRunResult; then: MoPhongRunResult }>,
  units: Map<string, string> = new Map(),
): MoPhongSummary {
  const moved = pairs.filter((p) => p.now.level !== p.then.level)
    .sort((a, b) => a.case.day.localeCompare(b.case.day) || a.case.key.localeCompare(b.case.key))
  const up = moved.filter((p) => p.then.level === TOP).length
  const down = moved.filter((p) => p.now.level === TOP).length
  const months = new Map<string, { thang: string; len: number; ve: number }>()
  for (const p of moved) {
    const m = p.case.day.slice(0, 7)
    const row = months.get(m) ?? { thang: m, len: 0, ve: 0 }
    if (p.then.level === TOP) row.len++
    if (p.now.level === TOP) row.ve++
    months.set(m, row)
  }
  return {
    soDeNghi: pairs.length, doiCap: moved.length, len: up, ve: down,
    tien: moved.reduce((s, p) => s + p.case.amount, 0),
    vuotDinhMuc: pairs.filter((p) => p.case.then.left < p.case.amount && p.case.now.left >= p.case.amount).length,
    theoThang: [...months.values()].sort((a, b) => a.thang.localeCompare(b.thang)),
    // Counted above, not listed: a step of that process may not read its figures.
    danhSach: moved.filter((p) => !p.case.hidden).slice(0, MAX_LIST).map((p) => ({ key: p.case.key, ngay: p.case.day, donVi: units.get(p.case.unit) ?? p.case.unit,
      noiDung: p.case.label, soTien: p.case.amount, tu: p.now.level, den: p.then.level, lyDo: p.then.reason || p.now.reason || '' })),
  }
}

// Amounts of money written in a clause, in order: "50 triệu", "1,5 tỷ", "50.000.000 đồng", "200.000đ".
const UNIT: Record<string, number> = { 'tỷ': 1e9, 'triệu': 1e6, 'nghìn': 1e3, 'ngàn': 1e3, 'vnđ': 1, 'đồng': 1, 'đ': 1 }
const MONEY = /(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)\s*(tỷ|triệu|nghìn|ngàn|vnđ|đồng|đ)(?!\p{L})/giu
// Each with the (up to) three words written just before it, numbers left out: what the amount is about.
function amounts(text: unknown): Array<{ value: number; about: string }> {
  const s = String(text ?? '').normalize('NFC')
  return [...s.matchAll(MONEY)].map((m) => ({
    value: Math.round(Number(m[1].replace(/\./g, '').replace(',', '.')) * UNIT[m[2].toLowerCase()]),
    about: (s.slice(0, m.index).toLowerCase().match(/\p{L}+/gu) ?? []).slice(-3).join(' '),
  }))
}
export const moneyIn = (text: unknown): number[] => amounts(text).map((a) => a.value)
// The one amount a new version of a clause changed: amounts are paired by the words before them (in order, when the same
// words come twice); an amount with no pair was added or removed and is not a change. null when no pair or several pairs
// changed value.
export function moneyChange(before: unknown, after: unknown): MoneyChange | null {
  const left = amounts(after)
  const diff: MoneyChange[] = []
  for (const a of amounts(before)) {
    const i = left.findIndex((b) => b.about === a.about)
    if (i < 0) continue
    const [b] = left.splice(i, 1)
    if (b.value !== a.value) diff.push({ cu: a.value, moi: b.value })
  }
  return diff.length === 1 ? diff[0] : null
}

// The form the page opens with: each unit's values today, and the clause's changed amount suggested in the one field its
// rows read (none when they read both), for the units whose value today was the old amount.
export function formOf(budgets: Array<MoPhongBudgetInput & { label: string }>, levers: MoPhongLever[], change: MoneyChange | null): MoPhongFormUnit[] {
  const field = levers.length === 1 ? levers[0] : null
  return budgets.map((b) => {
    const row = { donVi: b.unit, ten: b.label, nguong: num(b.headThreshold) ?? 0, hanMuc: num(b.limit) ?? 0 }
    return { ...row, goiY: change && field && row[field] === change.cu ? { [field]: change.moi } : {} }
  })
}

// fn over items, at most n at once, results in order. The first failure rejects, and no new item starts after it.
export async function pool<T, R>(items: T[], n: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  let failed = false
  const worker = async (): Promise<void> => {
    while (!failed && next < items.length) {
      const i = next++
      try { out[i] = await fn(items[i], i) } catch (err) { failed = true; throw err }
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker))
  return out
}
