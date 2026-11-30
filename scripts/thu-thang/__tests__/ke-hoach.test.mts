// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { planDay, APPROVER_ROLES, KINDS } from '../ke-hoach.mts'
import { buildCompany } from '../cong-ty.mts'

const { people } = buildCompany(2411)
const processes = [
  { key: 'mua-sam', fields: [{ id: 'title', type: 'string' }, { id: 'soTien', type: 'long' }, { id: 'loai', type: 'enum' }] },
  { key: 'kiem-tra', fields: [{ id: 'title', type: 'string' }, { id: 'anh', type: 'string', device: 'photo' }] },
]
const plan = (day: number, seed = 2411) => planDay({ seed, day, people, processes })

test('same seed and day give the same plan; another day or seed differs', () => {
  assert.deepEqual(plan(5), plan(5))
  assert.notDeepEqual(plan(5), plan(6))
  assert.notDeepEqual(plan(5), plan(5, 99))
})

test('each person has 0-3 actions a day and every kind is known', () => {
  for (let day = 1; day <= 30; day++) {
    const per = new Map<string, number>()
    for (const a of plan(day)) { per.set(a.user, (per.get(a.user) ?? 0) + 1); assert.ok(KINDS.includes(a.kind)) }
    for (const n of per.values()) assert.ok(n >= 0 && n <= 3, `day ${day}: ${n}`)
  }
})

test('decisions only by approvers; kế toán looks at the expense step only', () => {
  const role = new Map(people.map((p) => [p.username, p.role]))
  const kinds = new Set<string>()
  for (let day = 1; day <= 30; day++) {
    for (const a of plan(day)) {
      kinds.add(a.kind)
      if (['approve', 'reject', 'request-change'].includes(a.kind)) {
        assert.ok(APPROVER_ROLES.includes(role.get(a.user)!), `${a.user} is ${role.get(a.user)}`)
        assert.ok(a.taskHint)
        assert.equal(Boolean(a.taskHint.match), role.get(a.user) === 'ke-toan')
      }
      if (a.kind === 'submit') assert.ok(processes.some((p) => p.key === a.process))
    }
  }
  for (const k of KINDS) assert.ok(kinds.has(k), `kind ${k} never planned in 30 days`)
})

test('submit values only for plain fields (device and enum fields are filled at run time)', () => {
  const a = plan(7).find((x) => x.kind === 'submit' && x.process === 'kiem-tra')
  assert.ok(a)
  assert.deepEqual(Object.keys(a.values!), ['title'])
  const b = plan(7).find((x) => x.kind === 'submit' && x.process === 'mua-sam')
  assert.deepEqual(Object.keys(b!.values!).sort(), ['soTien', 'title'])
  assert.ok(Number.isSafeInteger(b!.values!.soTien))
})

test('no processes: nobody submits, the rest of the plan still works', () => {
  const p = planDay({ seed: 2411, day: 3, people, processes: [] })
  assert.ok(p.every((a) => a.kind !== 'submit'))
})
