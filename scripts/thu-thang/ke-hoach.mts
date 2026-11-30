#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The seeded plan of one simulated working day: who does what. Pure: the same inputs give the same plan.
// Usage: node ke-hoach.mts --seed 2411 --ngay 5 --cong-ty <cong-ty.json> [--process key1,key2]
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { mulberry32, pick, int, flags, type Rng } from './lib.mts'

export type ActionKind = 'submit' | 'approve' | 'reject' | 'request-change' | 'revise' | 'comment'
export type PlanField = { id: string; type?: string; device?: string }
export type PlanProcess = { key: string; fields?: PlanField[] }
export type PlanPerson = { username: string; role: string }
export type TaskHint = { order?: 'oldest' | 'newest'; nth?: number; match?: string }
export type PlannedAction = { user: string; kind: ActionKind; process?: string; values?: Record<string, string | number>; taskHint?: TaskHint }

export const KINDS: ActionKind[] = ['submit', 'approve', 'reject', 'request-change', 'revise', 'comment']
// Roles whose tasks they may decide (spec 2: trưởng phòng, giám đốc, kế toán for the expense step).
export const APPROVER_ROLES = ['truong-phong', 'giam-doc', 'ke-toan']
// A kế toán only takes the expense step; the runner matches this against process key and step name.
const EXPENSE = 'chi|expense|thanh-toan|tam-ung'
// 0..3 actions a day, weighted.
const COUNTS = [0, 0, 1, 1, 1, 1, 2, 2, 2, 3]
const TITLES = ['Nghỉ phép', 'Mua văn phòng phẩm', 'Thanh toán công tác', 'Kiểm tra hàng tại kho', 'Đề nghị tạm ứng', 'Mua thiết bị', 'Kiểm tra nhà cung cấp']

// Mix of one person's day: staff mostly send and follow up; approvers mostly decide what waits for them.
const MIX_STAFF: [ActionKind, number][] = [['submit', 6], ['comment', 2], ['revise', 2]]
const MIX_APPROVER: [ActionKind, number][] = [['approve', 10], ['reject', 2], ['request-change', 3], ['submit', 3], ['comment', 2], ['revise', 1]]
const weighted = (rng: Rng, mix: [ActionKind, number][]): ActionKind => {
  let n = rng() * mix.reduce((s, [, w]) => s + w, 0)
  for (const [k, w] of mix) if ((n -= w) < 0) return k
  return mix[0][0]
}

// Values the plan can already decide; enums and device fields are filled at run time (they need the live form).
function valuesFor(rng: Rng, proc: PlanProcess, day: number, user: string): Record<string, string | number> {
  const values: Record<string, string | number> = {}
  for (const f of proc.fields ?? []) {
    if (f.device || f.type === 'enum') continue
    if (f.type === 'long') values[f.id] = int(rng, 1, 50) * 100000
    else if (f.id === 'title') values[f.id] = `${pick(rng, TITLES)} - ${user} - ngày ${day}`
    else values[f.id] = `${pick(rng, TITLES)} (ngày ${day})`
  }
  return values
}

// people: [{ username, role }], processes: [{ key, fields: [{ id, type, device? }] }] -> [{ user, kind, process?, taskHint?, values? }]
export function planDay({ seed, day, people, processes }: { seed: number | string | boolean; day: number; people: PlanPerson[]; processes: PlanProcess[] }): PlannedAction[] {
  const rng = mulberry32(Number(seed) * 1000 + Number(day))
  const procs = [...processes].sort((a, b) => a.key.localeCompare(b.key))
  const actions: PlannedAction[] = []
  for (const person of [...people].sort((a, b) => a.username.localeCompare(b.username))) {
    const canApprove = APPROVER_ROLES.includes(person.role)
    const n = COUNTS[Math.floor(rng() * COUNTS.length)]
    for (let i = 0; i < n; i++) {
      const kind = weighted(rng, canApprove ? MIX_APPROVER : MIX_STAFF)
      const a: PlannedAction = { user: person.username, kind }
      if (kind === 'submit') {
        if (!procs.length) continue
        const proc = pick(rng, procs)
        a.process = proc.key
        a.values = valuesFor(rng, proc, day, person.username)
      } else if (['approve', 'reject', 'request-change'].includes(kind)) {
        // Which waiting task: the oldest first, sometimes the one behind it; resolved against the inbox at run time.
        a.taskHint = { order: 'oldest', nth: rng() < 0.7 ? 0 : 1, ...(person.role === 'ke-toan' && { match: EXPENSE }) }
      } else if (kind === 'revise') a.taskHint = { order: 'newest', nth: 0 }
      actions.push(a)
    }
  }
  return actions
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const f = flags(process.argv.slice(2))
  if (typeof f['cong-ty'] !== 'string' || !f.ngay) { console.error('Dùng: node ke-hoach.mts --seed 2411 --ngay N --cong-ty <cong-ty.json> [--process a,b]'); process.exit(1) }
  const { people } = JSON.parse(readFileSync(f['cong-ty'], 'utf8')) as { people: PlanPerson[] }
  // Without live discovery the CLI plans with the process keys given here, each with a title and an amount field.
  const keys = typeof f.process === 'string' ? f.process.split(',') : ['nghi-phep', 'mua-hang', 'chi-phi', 'kiem-tra-hien-truong']
  const processes = keys.map((key) => ({ key, fields: [{ id: 'title', type: 'string' }, { id: 'amount', type: 'long' }] }))
  const plan = planDay({ seed: f.seed ?? 2411, day: Number(f.ngay), people, processes })
  for (const a of plan) console.log(JSON.stringify(a))
  console.error(`Ngày ${f.ngay}: ${plan.length} việc của ${new Set(plan.map((a) => a.user)).size}/${people.length} người`)
}
