// SPDX-License-Identifier: Apache-2.0
// Offline simulation of the enterprise demo scenarios: role checks, budget routing and the volume rules.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { ORG, SCENARIOS } from '../data/demo-seed/doanh-nghiep.mts'
import { today } from '../server/workflow/day.ts'
import { UNITS, STAFF, BUDGETS, VENDORS, PAYEES, history } from '../data/doanh-nghiep/seed.mts'

type RealmJson = {
  roles: { realm: Array<{ name: string; composites?: { realm?: string[] } }> }
  users: Array<{ username: string; realmRoles: string[] }>
}

type SpecLike = {
  starterGroups: string[]
  approverGroup?: string
  fields?: Array<{ id: string; values?: Array<{ id: string }> }>
}

const YEAR = 2026
const TODAY = '2026-11-13'
const root = new URL('..', import.meta.url)
const unesc = (s: string): string => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const specs: Record<string, SpecLike> = Object.fromEntries(['mua-sam', 'tam-ung', 'thanh-toan', 'dang-ky-nha-cung-cap'].map((key) => {
  const xml = readFileSync(new URL(`processes/${ORG}/${key}.bpmn20.xml`, root), 'utf8')
  const m = xml.match(/<[\w:]*spec>([\s\S]*?)<\/[\w:]*spec>/)
  if (m) return [key, JSON.parse(unesc(m[1])) as SpecLike]
  // dang-ky has no spec: read its start group, approver group and form from the BPMN itself
  return [key, { starterGroups: [xml.match(/candidateStarterGroups="([^"]+)"/)![1]], approverGroup: xml.match(/userTask[^>]*candidateGroups="([^"]+)"/)![1] }]
}))
const realmUrl = new URL('../platform/keycloak/realm-doanh-nghiep.json', root)
const skip = existsSync(realmUrl) ? false : 'platform/ is outside the Docker build context'
const realm: RealmJson = skip ? { roles: { realm: [] }, users: [] } : JSON.parse(readFileSync(realmUrl, 'utf8'))
const composites: Record<string, string[]> = Object.fromEntries(realm.roles.realm.map((r) => [r.name, r.composites?.realm ?? []]))
const rolesOf = (user: string): Set<string> => {
  const out = new Set<string>()
  const add = (r: string): void => { if (!out.has(r)) { out.add(r); (composites[r] ?? []).forEach(add) } }
  realm.users.find((u) => u.username === user)!.realmRoles.forEach(add)
  return out
}
const unitOf = (user: string): string | undefined => STAFF.find((s) => s.ma_cb === user)?.don_vi
const unitRow = (unit: string | undefined) => UNITS.find((u) => u.ma_dv === unit)
const budgetOf = (unit: string | undefined) => BUDGETS.find((b) => b.don_vi === unit && b.nam === YEAR)
const taxCodes = new Set([...VENDORS, ...PAYEES].map((x) => x.mst).filter(Boolean))
// the user who would see a waiting task of the group (admin holds every role, so it is left out)
const approverOf = (group: string | null | undefined): string | undefined => realm.users.find((u) => u.username !== 'admin' && rolesOf(u.username).has(group!))?.username

const remaining: Record<string, number> = {}
for (const b of BUDGETS.filter((x) => x.nam === YEAR)) {
  remaining[b.don_vi] = b.han_muc - history().filter((h) => h.don_vi === b.don_vi && h.ngay.startsWith(String(YEAR)) && h.ket_qua === 'duyet').reduce((s, h) => s + h.so_tien, 0)
}
const start = { ...remaining }

function levelOf(owner: string, soTien: number): string {
  const unit = unitOf(owner)
  const b = budgetOf(unit)
  return !unit || !b || soTien > remaining[unit] || soTien > b.nguong_truong_phong ? 'ban-giam-doc' : 'truong-phong'
}

const outcomes = skip ? [] : SCENARIOS.map((sc, i) => {
  const where = `#${i} ${sc.owner} ${sc.values.title}`
  const spec = specs[sc.process]
  const approved = { total: 0 }
  assert.ok(spec.starterGroups.some((g) => rolesOf(sc.owner).has(g)), `${where}: owner cannot start`)
  const simple = sc.process === 'dang-ky-nha-cung-cap'
  const unit = unitOf(sc.owner)
  const groupAt = (level: string): string => simple ? spec.approverGroup! : level === 'ban-giam-doc' ? 'ban-giam-doc' : unitRow(unit)!.nhom_truong!
  let level = simple ? 'truong-phong' : levelOf(sc.owner, sc.values.soTien!)
  let state = 'waiting'
  for (const step of sc.steps) {
    if (step.resubmit) {
      assert.equal(state, 'bo-sung', `${where}: resubmit without a returned task`)
      assert.equal(step.by, sc.owner, `${where}: only the owner resubmits`)
      level = levelOf(sc.owner, sc.values.soTien!)
      state = 'waiting'
      continue
    }
    assert.equal(state, 'waiting', `${where}: step after the request ended`)
    assert.ok(rolesOf(step.by).has(groupAt(level)), `${where}: ${step.by} lacks ${groupAt(level)}`)
    assert.notEqual(step.by, sc.owner, `${where}: owner decides own request`)
    if (step.decision === 'bo-sung') { assert.ok(step.comment, `${where}: bo-sung needs a comment`); assert.ok(!simple, `${where}: no bo-sung here`); state = 'bo-sung' }
    else if (step.decision === 'tu-choi') state = 'tu-choi'
    else if (step.decision === 'duyet') {
      if (level === 'truong-phong' && !simple && levelOf(sc.owner, sc.values.soTien!) === 'ban-giam-doc') level = 'ban-giam-doc'
      else state = 'da-duyet'
    } else assert.fail(`${where}: bad step`)
  }
  const end = ({ waiting: 'cho-duyet', 'bo-sung': 'cho-bo-sung', 'tu-choi': 'tu-choi', 'da-duyet': 'da-duyet' } as Record<string, string>)[state]
  assert.equal(sc.end, end, `${where}: end`)
  if (end === 'da-duyet' && !simple) remaining[unit!] !== undefined && (remaining[unit!] -= sc.values.soTien!, approved.total = sc.values.soTien!)
  return { sc, end, unit, next: end === 'cho-duyet' ? approverOf(groupAt(level)) : null, approved: approved.total }
})

test('fields and owners are valid', { skip }, () => {
  const titles = new Set<string>()
  for (const { sc } of outcomes) {
    assert.ok(!titles.has(sc.values.title), `duplicate title ${sc.values.title}`)
    titles.add(sc.values.title)
    assert.ok(unitOf(sc.owner) && !['kd', 'ns'].includes(unitOf(sc.owner)!), `${sc.owner}: unit without a head account`)
    const spec = specs[sc.process]
    const v = sc.values
    if (v.loaiChi) assert.ok(spec.fields!.find((f) => f.id === 'loaiChi')!.values!.some((x) => x.id === v.loaiChi), `loaiChi ${v.loaiChi}`)
    if (v.mstNcc) assert.ok(taxCodes.has(v.mstNcc) && v.mstNcc !== '9900100001', `mstNcc ${v.mstNcc}`)
    if (sc.process === 'thanh-toan') assert.ok(v.soHoaDon, 'soHoaDon')
    if (sc.process === 'tam-ung') assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(v.hanHoanUng!) && v.hanHoanUng! > today(), 'hanHoanUng')
    if (sc.process === 'dang-ky-nha-cung-cap') {
      assert.equal(sc.needs, 'node-red')
      assert.ok(/^99001/.test(v.maSoThue!) && !taxCodes.has(v.maSoThue!), 'new fictional tax code')
    } else assert.ok(Number.isInteger(v.soTien) && v.soTien! > 0)
  }
})

test('budget rules', { skip }, () => {
  // server/ekg/impact.ts counts pending requests of the unit against its budget, so any open or approved mkt request would push
  // Marketing past 100% and break the planted 92% story: mkt owners only end rejected.
  for (const { sc, end, unit } of outcomes) if (unit === 'mkt') assert.equal(end, 'tu-choi', `${sc.owner} in mkt must end rejected`)
  // The planted lesson "Thiết bị from 21 000 000 đ gets rejected" (bai-hoc.ts groups per process) must not be diluted.
  for (const { sc } of outcomes) if (sc.process === 'mua-sam') assert.notEqual(sc.values.loaiChi, 'thiet-bi', `${sc.values.title}: no thiet-bi in mua-sam`)
  for (const [unit, left] of Object.entries(start)) {
    const total = outcomes.filter((o) => o.unit === unit).reduce((s, o) => s + o.approved, 0)
    assert.ok(total <= 0.3 * left, `${unit} approves ${total} of ${left}`)
  }
  assert.ok(remaining.kho > budgetOf('kho')!.nguong_truong_phong)
})

test('volume and state coverage', { skip }, () => {
  const ends = ['cho-duyet', 'cho-bo-sung', 'da-duyet', 'tu-choi']
  const requesters = ['nv.mkt', 'tp.mkt', 'nv.kho', 'tp.kho', 'nv.mh', 'tp.mh', 'ketoan', 'qt.quytrinh']
  for (const u of requesters) {
    const mine = outcomes.filter((o) => o.sc.owner === u)
    assert.ok(mine.length >= 8 && mine.length <= 12, `${u}: ${mine.length} scenarios`)
    // mkt owners only end rejected (impact.ts pending rule, see 'budget rules')
    for (const e of unitOf(u) === 'mkt' ? ['tu-choi'] : ends) assert.ok(mine.some((o) => o.end === e), `${u}: no ${e}`)
  }
  for (const key of Object.keys(specs)) {
    const n = outcomes.filter((o) => o.sc.owner === 'admin' && o.sc.process === key).length
    assert.ok(n >= 2 && n <= 3, `admin ${key}: ${n}`)
  }
  for (const u of ['tp.kho', 'tp.mh', 'ketoan', 'giamdoc']) {
    const n = outcomes.filter((o) => o.next === u).length
    assert.ok(n >= 3 && n <= 5, `${u} waits on ${n} tasks`)
  }
})
