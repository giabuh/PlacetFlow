// SPDX-License-Identifier: Apache-2.0
// The school scenario table (app/data/demo-seed/truong.mts) replayed offline: role checks, eligibility rules and budget routing are
// simulated from the realm file and the sample SQL, so a table that would stall or end differently on a live install fails here.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { ORG, SCENARIOS } from '../data/demo-seed/truong.mts'
import type { TruongScenario } from '../data/demo-seed/truong.mts'

type RealmJson = {
  roles: { realm: Array<{ name: string; composites?: { realm?: string[] } }> }
  users: Array<{ username: string; realmRoles: string[] }>
}

const realmUrl = new URL('../../platform/keycloak/realm-placetflow.json', import.meta.url)
const skip = existsSync(realmUrl) ? false : 'platform/ is outside the Docker build context'
const read = (u: URL): string => readFileSync(u, 'utf8')
const sql = skip ? '' : read(new URL('../sql/demo/001_du_lieu_mau.sql', import.meta.url))
const realm: RealmJson | null = skip ? null : JSON.parse(read(realmUrl))

// --- facts the table depends on, read from the realm and the SQL
const composites: Record<string, string[]> = Object.fromEntries(realm?.roles.realm.map((r) => [r.name, r.composites?.realm ?? []]) ?? [])
const rolesOf = (u: string): Set<string> => {
  const own = realm!.users.find((x) => x.username === u)?.realmRoles ?? []
  return new Set([...own, ...own.flatMap((r) => composites[r] ?? [])])
}
const rows = (re: RegExp): RegExpExecArray[] => [...sql.matchAll(re)]
const COURSES: Record<string, { credits: number; dept: string }> = Object.fromEntries(rows(/\('([A-Z]{3}\d{4})',\s*'[^']*',\s*(\d+),\s*'(\w+)'\)/g).map((m) => [m[1], { credits: +m[2], dept: m[3] }]))
const noClo = new Set(rows(/<> '([A-Z]{3}\d{4})'/g).map((m) => m[1]))
const deptHead: Record<string, string> = Object.fromEntries(rows(/\('(\w+)',\s*'Bộ môn[^']*',\s*(NULL|'[\w-]+')\)/g).map((m) => [m[1], m[2] === 'NULL' ? 'phong-dao-tao' : m[2].slice(1, -1)]))
const staff: Record<string, { unit: string; dept: string }> = Object.fromEntries(rows(/\('([\w.]+)',\s*'[^']*',\s*'([\w-]+)',\s*(NULL|'\w+'),\s*'[^']*'\)/g).map((m) => [m[1], { unit: m[2], dept: m[3] === 'NULL' ? '' : m[3].slice(1, -1) }]))
const unitHead: Record<string, string> = Object.fromEntries(rows(/\('([\w-]+)',\s*'(?:Phòng|Khoa|Ban)[^']*',\s*(NULL|'[\w-]+')\)/g).map((m) => [m[1], m[2] === 'NULL' ? 'ban-giam-doc' : m[2].slice(1, -1)]))
const budgetSql = sql.slice(sql.indexOf('INSERT INTO tai_chinh.dinh_muc'), sql.indexOf('ON CONFLICT (don_vi, nam)'))
const BUDGETS: Record<string, { limit: number; head: number }> = Object.fromEntries(rows(/\('(\w+)',\s*(\d+)(?:::bigint)?,\s*(\d+)(?:::bigint)?\)/g).filter((m) => budgetSql.includes(m[0])).map((m) => [m[1], { limit: +m[2], head: +m[3] }]))

// Student traps (SQL: 2280600002 'bao-luu'; 2280600003 holds a vay-von letter this term).
const ON_LEAVE = new Set(['2280600002'])
const QUOTA_USED: Record<string, Record<string, number>> = { '2280600003': { 'vay-von': 1 } }
const STUDENTS = ['2280600001', '2280600002', '2280600003']
const APPROVER_OF: Record<string, string> = { ctsv: 'canbo.ctsv', 'tbm-cntt': 'tbm.cntt', 'phong-dao-tao': 'pdt.lan', 'tp-hcth': 'tp.hcth', 'tp-qtvt': 'tp.qtvt', 'ban-giam-doc': 'bgd.hieutruong' }
const STARTER: Record<string, string> = { 'xac-nhan-sinh-vien': 'sinh-vien', 'duyet-de-cuong': 'giang-vien', 'duyet-to-trinh': 'nhan-vien' }
const ENUMS: Record<string, string[]> = { docType: ['vay-von', 'nvqs', 'xe-buyt', 'bo-sung'], namHoc: ['2026-2027', '2027-2028'], hangMuc: ['thiet-bi', 'van-phong-pham', 'dich-vu', 'cong-tac-phi'] }
const ENDS = ['cho-duyet', 'cho-bo-sung', 'da-duyet', 'tu-choi']
const approvedBy = (u: string): string | undefined => APPROVER_OF[u]

// --- the simulation: one request at a time, in table order, like the seeder
function simulate(list: TruongScenario[]) {
  const spent: Record<string, number> = {}
  const quota: Record<string, Record<string, number>> = JSON.parse(JSON.stringify(QUOTA_USED))
  return list.map((sc, n) => {
    const where = `#${n} ${sc.owner} "${sc.values.title}"`
    const fail = (msg: string): never => { throw new Error(`${where}: ${msg}`) }
    let v = { ...sc.values }
    const unit = staff[sc.owner]?.unit
    const headGroup = (): string => unitHead[unit] ?? 'ban-giam-doc'
    const route = (): string => {
      const b = BUDGETS[unit]
      if (!unit || !b) return 'ban-giam-doc'
      const left = b.limit - (spent[unit] ?? 0)
      return left < v.soTien! || b.head < v.soTien! ? 'ban-giam-doc' : 'truong-phong'
    }
    // The level list a request walks through, recomputed from the current values at every (re)submission.
    const levels = (): string[] => {
      if (sc.process === 'xac-nhan-sinh-vien') return ['ctsv']
      if (sc.process === 'duyet-de-cuong') return [deptHead[COURSES[v.maHocPhan!].dept], 'phong-dao-tao']
      return [route() === 'truong-phong' ? headGroup() : 'ban-giam-doc']
    }
    // Reasons that block the final approval (the rule table, run again at issue time).
    const reasons = (): string[] => {
      const r: string[] = []
      if (sc.process === 'xac-nhan-sinh-vien') {
        if (!STUDENTS.includes(sc.owner)) r.push('no student')
        if (ON_LEAVE.has(sc.owner)) r.push('not studying')
        if (['vay-von', 'nvqs'].includes(v.docType!) && (quota[sc.owner]?.[v.docType!] ?? 0) > 0) r.push('quota')
      } else if (sc.process === 'duyet-de-cuong') {
        const c = COURSES[v.maHocPhan!]
        if (!staff[sc.owner]) r.push('no lecturer')
        else if (staff[sc.owner].dept !== c.dept) r.push('department')
        if (v.soTinChi !== c.credits) r.push('credits')
        if (noClo.has(v.maHocPhan!)) r.push('no outcomes')
      } else {
        if (!unit) r.push('no staff')
        else if (!BUDGETS[unit]) r.push('no budget')
      }
      return r
    }
    let lv = levels()
    let i = 0
    let state = 'open'
    for (const [k, s] of sc.steps.entries()) {
      const at = `step ${k + 1}`
      if (state === 'done' || state === 'rejected') fail(`${at} after the request ended`)
      if (state === 'supplement') {
        if (!s.resubmit || s.by !== sc.owner) fail(`${at} must be the owner's resubmit`)
        v = { ...v, ...s.resubmit }
        lv = levels(); i = 0; state = 'open'
        continue
      }
      if (s.resubmit) fail(`${at}: resubmit without a supplement task`)
      if (!rolesOf(s.by).has(lv[i])) fail(`${at}: ${s.by} does not hold ${lv[i]}`)
      if (s.decision === 'bo-sung') {
        if (!s.comment?.trim()) fail(`${at}: bo-sung without a comment`)
        state = 'supplement'
      } else if (s.decision === 'tu-choi') state = 'rejected'
      else if (s.decision === 'duyet') {
        const last = i === lv.length - 1
        if (!last) { i += 1; continue }
        const why = reasons()
        if (why.length) fail(`${at}: approval blocked (${why.join(', ')})`)
        if (sc.process === 'duyet-to-trinh' && lv[i] !== 'ban-giam-doc' && route() === 'ban-giam-doc') { lv = ['ban-giam-doc']; i = 0; continue }
        state = 'done'
        if (sc.process === 'xac-nhan-sinh-vien' && ['vay-von', 'nvqs'].includes(v.docType!)) (quota[sc.owner] ??= {})[v.docType!] = 1
        if (sc.process === 'duyet-to-trinh') spent[unit] = (spent[unit] ?? 0) + v.soTien!
      } else fail(`${at}: unknown decision`)
    }
    const end = ({ done: 'da-duyet', rejected: 'tu-choi', supplement: 'cho-bo-sung', open: 'cho-duyet' } as Record<string, string>)[state]
    return { sc, end, waitingAt: state === 'open' ? lv[i] : null, startAmount: sc.values.soTien }
  })
}

const sims = skip ? [] : simulate(SCENARIOS)
const by = (owner: string): TruongScenario[] => SCENARIOS.filter((s) => s.owner === owner)
const count = <T>(list: T[], pred: (x: T) => boolean): number => list.filter(pred).length

test('parsed the facts the table depends on', { skip }, () => {
  assert.equal(ORG, 'truong')
  assert.deepEqual(COURSES.INT3306, { credits: 3, dept: 'cntt' })
  assert.ok(noClo.has('INT3507'), 'INT3507 is the course without outcomes')
  assert.deepEqual(BUDGETS.hcth, { limit: 50_000_000, head: 20_000_000 })
  assert.deepEqual(BUDGETS.qtvt, { limit: 30_000_000, head: 10_000_000 })
  assert.equal(staff['gv.binh'].dept, 'qtkd')
  assert.match(sql, /n = 2 THEN 'bao-luu'/)
  assert.match(sql, /quota_used\('2280600003', 'vay-von'\)/)
})

test('every scenario has a valid shape, a unique title and a known process', { skip }, () => {
  const titles = SCENARIOS.map((s) => s.values.title)
  assert.equal(new Set(titles).size, titles.length, 'titles are unique')
  for (const s of SCENARIOS) {
    assert.ok(STARTER[s.process], `${s.values.title}: unknown process`)
    assert.ok(ENDS.includes(s.end), `${s.values.title}: bad end`)
    assert.equal(s.needs, undefined)
    for (const [k, list] of Object.entries(ENUMS)) if (k in s.values) assert.ok(list.includes(s.values[k] as string), `${s.values.title}: bad ${k}`)
    if (s.process === 'duyet-to-trinh') assert.ok(Number.isInteger(s.values.soTien) && s.values.soTien! > 0, `${s.values.title}: soTien`)
    assert.equal(s.attachment, s.process === 'duyet-de-cuong' ? 'de-cuong' : undefined, `${s.values.title}: attachment`)
  }
})

test('every owner holds the process starter group and every actor holds the step group', { skip }, () => {
  for (const s of SCENARIOS) assert.ok(rolesOf(s.owner).has(STARTER[s.process]), `${s.owner} cannot start ${s.process}`)
  // simulate() throws on a step whose actor lacks the group; the end states must also match what the steps lead to.
  for (const { sc, end } of sims) assert.equal(end, sc.end, `${sc.owner} "${sc.values.title}"`)
})

test('bo-sung steps carry a comment', { skip }, () => {
  for (const s of SCENARIOS) for (const st of s.steps) if (st.decision === 'bo-sung') assert.ok(st.comment?.trim(), s.values.title)
})

test('owners are only the accounts the plan names', { skip }, () => {
  const owners = (p: string): string[] => [...new Set(SCENARIOS.filter((s) => s.process === p).map((s) => s.owner))].sort()
  assert.deepEqual(owners('xac-nhan-sinh-vien'), ['2280600001', '2280600002', '2280600003', 'admin'])
  assert.deepEqual(owners('duyet-de-cuong'), ['admin', 'gv.an', 'gv.binh', 'tbm.cntt'])
  assert.deepEqual(owners('duyet-to-trinh'), ['admin', 'nv.hcth', 'nv.qtvt', 'tp.hcth', 'tp.qtvt'])
})

test('volume: 8-12 requests per requester, 5-8 per student (a term has few letter types), 2-3 per process for admin', { skip }, () => {
  for (const u of ['gv.an', 'gv.binh', 'tbm.cntt', 'nv.hcth', 'nv.qtvt', 'tp.hcth', 'tp.qtvt']) {
    const n = by(u).length
    assert.ok(n >= 8 && n <= 12, `${u}: ${n}`)
  }
  for (const u of ['2280600001', '2280600003']) {
    const n = by(u).length
    assert.ok(n >= 5 && n <= 8, `${u}: ${n}`)
  }
  for (const p of ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']) {
    const n = count(by('admin'), (s) => s.process === p)
    assert.ok(n >= 2 && n <= 3, `admin ${p}: ${n}`)
  }
})

test('every requester except admin reaches all four end states; admin never ends approved', { skip }, () => {
  for (const u of ['2280600001', '2280600003', 'gv.an', 'gv.binh', 'tbm.cntt', 'nv.hcth', 'nv.qtvt', 'tp.hcth', 'tp.qtvt']) {
    assert.deepEqual([...new Set(by(u).map((s) => s.end))].sort(), [...ENDS].sort(), u)
  }
  assert.equal(count(by('admin'), (s) => s.end === 'da-duyet'), 0)
})

test('every approver has 3-5 requests waiting on them, and nothing waits on a group nobody holds', { skip }, () => {
  const waiting: Record<string, number> = {}
  for (const { waitingAt } of sims) if (waitingAt) waiting[waitingAt] = (waiting[waitingAt] ?? 0) + 1
  for (const g of Object.keys(waiting)) assert.ok(approvedBy(g), `a request waits on ${g}, which has no approver account`)
  for (const [g, u] of Object.entries(APPROVER_OF)) assert.ok((waiting[g] ?? 0) >= 3 && waiting[g] <= 5, `${u} waits on ${waiting[g] ?? 0}`)
})

test('students: only 2280600001 and 2280600003 (plus one rejected 2280600002), no repeat vay-von for 2280600003', { skip }, () => {
  const sv2 = by('2280600002')
  assert.ok(sv2.length <= 1 && sv2.every((s) => s.end === 'tu-choi'))
  assert.equal(count(by('2280600003'), (s) => s.values.docType === 'vay-von'), 0)
  // at most one vay-von / nvqs letter per student stays approved or pending (the quota rule)
  for (const u of ['2280600001', '2280600003']) {
    for (const t of ['vay-von', 'nvqs']) assert.ok(count(by(u), (s) => s.values.docType === t && ['da-duyet', 'cho-duyet'].includes(s.end)) <= 1, `${u} ${t}`)
  }
})

test('syllabus: department, credits and steps match the course rows; tbm.cntt acts on at most 3 of his own', { skip }, () => {
  for (const s of SCENARIOS.filter((x) => x.process === 'duyet-de-cuong')) {
    assert.ok(COURSES[s.values.maHocPhan!], `${s.values.maHocPhan} is not a course row`)
    if (['gv.an', 'tbm.cntt'].includes(s.owner) && s.values.maHocPhan!.startsWith('INT')) {
      assert.equal(staff[s.owner].dept, COURSES[s.values.maHocPhan!].dept)
    }
  }
  assert.equal(COURSES[SCENARIOS.find((s) => s.values.maHocPhan === 'INT3306')!.values.maHocPhan!].credits, 3)
  const own = by('tbm.cntt').filter((s) => s.steps.some((st) => st.by === 'tbm.cntt') || sims.find((x) => x.sc === s)!.waitingAt === 'tbm-cntt')
  assert.ok(own.length <= 3, `tbm.cntt handles ${own.length} of his own`)
  // the second step of a syllabus is Phòng Đào tạo
  for (const s of SCENARIOS.filter((x) => x.process === 'duyet-de-cuong')) {
    const decisions = s.steps.filter((st) => st.decision)
    if (decisions.length > 1 && decisions[0].decision === 'duyet') assert.ok(['pdt.lan', 'qt.daotao'].includes(decisions[1].by))
  }
})

test('proposals: routing follows the school budgets, approvers are the unit heads and the Hiệu trưởng', { skip }, () => {
  const tt = SCENARIOS.filter((s) => s.process === 'duyet-to-trinh')
  for (const s of tt) for (const st of s.steps) if (st.decision) assert.ok(['tp.hcth', 'tp.qtvt', 'bgd.hieutruong', 'admin'].includes(st.by), `${s.values.title}: ${st.by}`)
  // admin belongs to bgd, which has no budget: all of its proposals go to the Hiệu trưởng
  for (const s of by('admin').filter((x) => x.process === 'duyet-to-trinh')) {
    for (const st of s.steps) assert.equal(st.by, 'bgd.hieutruong')
  }
  // a request over the head's threshold is only decided by Ban Giám đốc
  for (const s of tt.filter((x) => BUDGETS[staff[x.owner]?.unit] && x.values.soTien! > BUDGETS[staff[x.owner].unit].head)) {
    assert.equal(s.steps[0]?.by ?? 'bgd.hieutruong', 'bgd.hieutruong', s.values.title)
  }
})

test('approved totals stay under 30% of each school budget (headroom for the e2e scripts)', { skip }, () => {
  const total: Record<string, number> = {}
  for (const { sc, end } of sims) {
    if (sc.process !== 'duyet-to-trinh' || end !== 'da-duyet') continue
    const amount = ([sc.values, ...sc.steps.map((st) => st.resubmit)].filter(Boolean) as Array<Record<string, unknown>>).reduce((a, x) => ({ ...a, ...x })).soTien as number
    const unit = staff[sc.owner].unit
    total[unit] = (total[unit] ?? 0) + amount
  }
  for (const [unit, b] of Object.entries(BUDGETS)) assert.ok((total[unit] ?? 0) <= 0.3 * b.limit, `${unit}: ${total[unit]} of ${b.limit}`)
  assert.ok(total.hcth > 0 && total.qtvt > 0)
})

test('per unit at most 2 proposals sit at 80-100% of the head threshold (the split-to-dodge-the-threshold case)', { skip }, () => {
  const near: Record<string, number> = {}
  for (const s of SCENARIOS.filter((x) => x.process === 'duyet-to-trinh' && BUDGETS[staff[x.owner]?.unit])) {
    const { unit } = staff[s.owner]
    const t = BUDGETS[unit].head
    if (s.values.soTien! >= 0.8 * t && s.values.soTien! <= t) near[unit] = (near[unit] ?? 0) + 1
  }
  for (const [unit, n] of Object.entries(near)) assert.ok(n <= 2, `${unit}: ${n}`)
})
