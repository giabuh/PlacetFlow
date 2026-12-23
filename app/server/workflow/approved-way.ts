// SPDX-License-Identifier: Apache-2.0
// Whether a step can be reached while nobody approved: the LAST approval on the way was answered with something else, its time ran
// out, or there was none. Pure, for the canvas check (canvas/structure.ts) and the package validator (validate.ts), each of which
// says how its own graph goes on; an uploaded file never met the canvas.
import type { CanvasDecision } from '../canvas/types.ts'

const APPROVED: CanvasDecision = 'duyet'
export type Test = { var: string; op: string; value?: unknown }
// The ways out of a branch once the answer is known: its rows in order, then 'otherwise'. A test on anything else may go either way.
export function openWays(rows: { id: string; when: Test[] }[], decision: string): Set<string> {
  const ways = new Set<string>()
  for (const r of rows) {
    const known = r.when.map((c) => (c.var !== 'decision' || c.value === undefined || !['==', '!='].includes(c.op) ? undefined : (c.value === decision) === (c.op === '==')))
    if (known.includes(false)) continue
    ways.add(r.id)
    if (known.length && known.every((x) => x)) return ways
  }
  return ways.add('otherwise')
}

// answer: on a way out of an approval; null when its time ran out. A step where the sender edits ends the approval, and its form
// clears the answer (revisionVariables).
export const EDITED = ''
export type Out = { to: string; answer?: string | null }
export type Passed = { step: string; answer: string | null }
// passed: the last approval on the way, null when there was none. path: from the start to the step.
export type Unapproved = { passed: Passed | null; path: string[] }

// Every way that is wrong, once per approval and answer. decision is what a branch may rely on: after a timer the variable may
// still hold the answer of an earlier approval, so nothing is known.
export function unapprovedWays(start: string, waysFrom: (id: string, decision?: string) => Out[], targets: Iterable<string>): Map<string, Unapproved[]> {
  type State = { id: string; passed: Passed | null; from?: State }
  const wanted = new Set(targets)
  const found = new Map<string, Unapproved[]>()
  const keyOf = ({ id, passed }: State): string => JSON.stringify([id, passed && (passed.answer === APPROVED ? APPROVED : [passed.step, passed.answer])])
  const queue: State[] = [{ id: start, passed: null }]
  const seen = new Set(queue.map(keyOf))
  for (const at of queue) {
    if (wanted.has(at.id) && at.passed?.answer !== APPROVED) {
      const path: string[] = []
      for (let s: State | undefined = at; s; s = s.from) path.unshift(s.id)
      found.set(at.id, [...found.get(at.id) ?? [], { passed: at.passed, path }])
    }
    for (const { to, answer } of waysFrom(at.id, at.passed?.answer ?? undefined)) {
      const next: State = { id: to, passed: answer === undefined ? at.passed : { step: at.id, answer }, from: at }
      const key = keyOf(next)
      if (!seen.has(key)) { seen.add(key); queue.push(next) }
    }
  }
  return found
}

const WAY: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
// Names the way out to change. nameOf: the step's name as the reader knows it.
export const unapprovedText = ({ step, answer }: Passed, target: string, nameOf: (id: string) => string): string =>
  answer === EDITED
  ? `Người gửi sửa lại ở bước "${nameOf(step)}" rồi tới bước "${nameOf(target)}" mà chưa ai duyệt lại: hãy nối đường ra của bước "${nameOf(step)}" tới một bước duyệt`
  : `Đường "${answer === null ? 'Hết giờ' : WAY[answer] ?? answer}" của bước "${nameOf(step)}" dẫn tới bước "${nameOf(target)}" khi chưa ai duyệt: hãy nối đường này tới một bước duyệt khác hoặc tới kết quả không được duyệt`

// The approved values a staff step can write again between the approval and the target. fieldsOf: what a step's own form writes.
// A step that comes back to its own field is only doing its work again.
export type Rewrite = { step: string; field: string; approval: string }
export function rewrites(ids: string[], waysFrom: (id: string, decision?: string) => Out[], fieldsOf: (id: string) => string[], target: string): Rewrite[] {
  const walk = (from: string[], next: (id: string) => string[]): Set<string> => {
    const seen = new Set(from)
    for (const id of seen) for (const to of next(id)) seen.add(to)
    return seen
  }
  // On with the approval still standing.
  const standing = (id: string): string[] => waysFrom(id, APPROVED).filter((w) => w.answer === undefined).map((w) => w.to)
  const found = new Map<string, Rewrite>()
  for (const approval of ids) {
    const behind = walk(waysFrom(approval).filter((w) => w.answer === APPROVED).map((w) => w.to), standing)
    if (!behind.has(target)) continue
    const before = ids.filter((id) => fieldsOf(id).length && walk([id], (x) => waysFrom(x).map((w) => w.to)).has(approval))
    for (const step of behind) for (const field of waysFrom(step).some((w) => w.answer === EDITED) ? [] : fieldsOf(step)) {
      if (!found.has(step + ' ' + field) && before.some((id) => id !== step && fieldsOf(id).includes(field)) && walk([step], standing).has(target)) found.set(step + ' ' + field, { step, field, approval })
    }
  }
  return [...found.values()]
}
// What a write reads, with the values its looked-up data was found by.
export const writeUses = (vars: string[], lookups: { name: string; from: unknown }[]): Set<string> => {
  const used = new Set(vars)
  for (const v of used) for (const l of lookups) if (v.startsWith(l.name + '_') && typeof l.from === 'string') used.add(l.from)
  return used
}
export const rewriteText = ({ step, approval }: Rewrite, field: string, target: string, nameOf: (id: string) => string): string =>
  `Bước "${nameOf(step)}" sửa được mục "${field}" sau khi đã duyệt ở bước "${nameOf(approval)}", nên bước "${nameOf(target)}" có thể dùng giá trị chưa ai duyệt: hãy thêm một bước duyệt ở sau, hoặc dùng một mục mới`
