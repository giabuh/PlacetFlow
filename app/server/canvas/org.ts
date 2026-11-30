// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The organization as the canvas sees it: a cached count-only snapshot, the readiness figures and the org warnings.
// Nothing here keeps a username, display name, email or Keycloak id.
import { holdersWith, FALLBACK_ROLE } from '../org/units.ts'
import { SYSTEM_ADMIN } from '../org/users.ts'
import { CODE } from '../org/model.ts'
import { ADMIN_ROLE } from '../workflow/ownership.ts'
import { roleLabel } from './labels.ts'

const TTL = 60_000
const SERVICE = 'service-account-'
let cached = null // { value, at }
let inFlight = null
let generation = 0 // a load started before clearOrgCache never writes the cache

export function clearOrgCache() {
  cached = null
  inFlight = null
  generation++
}

async function readOrg({ gw, svc, kc, log }) {
  const [roleRows, unitRows, staff, users] = await Promise.all([
    gw(svc, '/data/vai_tro?select=ma,ten&order=ma'),
    gw(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv'),
    gw(svc, '/data/ns_can_bo?select=ma_cb,don_vi'),
    // shortcut: counts at most 1000 users, page through /users when an install grows past that
    kc({ log }, '/users?briefRepresentation=true&first=0&max=1000'),
  ])
  const roles = roleRows.filter((r) => r.ma !== 'admin').map((r) => ({ ma: r.ma, ten: r.ten }))
  const holdersOf = holdersWith(kc)
  const counts = await Promise.all(roles.map(async (r) => [r.ma, CODE.test(r.ma) ? ((await holdersOf({ log }, r.ma))?.length ?? 0) : 0]))
  const withUnit = new Set(staff.filter((s) => s.don_vi != null).map((s) => s.ma_cb))
  const usersWithoutUnit = users.body.filter((u) => !u.username?.startsWith(SERVICE) && !withUnit.has(u.username)).length
  return {
    roles,
    holders: Object.fromEntries(counts),
    units: unitRows.map((u) => ({ ma: u.ma_dv, ten: u.ten, head: (typeof u.nhom_truong === 'string' && u.nhom_truong.trim()) || null })),
    usersWithoutUnit,
  }
}

export async function loadOrg(deps) {
  if (cached && Date.now() - cached.at < TTL) return cached.value
  const gen = generation
  const load = inFlight ??= readOrg(deps).then((value) => { if (gen === generation) cached = { value, at: Date.now() }; return value })
    .finally(() => { if (inFlight === load) inFlight = null })
  try {
    return await load
  } catch (err) {
    if (!cached) throw err
    deps.log.warn({ err, detail: err.detail }, 'organization read failed, serving the last value')
    return cached.value
  }
}

export const readinessOf = (org, user) => ({
  units: org.units.length,
  unitsWithoutHead: org.units.filter((u) => u.head === null).map(({ ma, ten }) => ({ ma, ten })),
  usersWithoutUnit: org.usersWithoutUnit,
  rolesWithoutHolder: org.roles.filter((r) => org.holders[r.ma] === 0).map(({ ma, ten }) => ({ ma, ten })),
  myGroups: org.roles.filter((r) => r.ma !== ADMIN_ROLE && user.roles.includes(r.ma)).map((r) => r.ma),
  canManageOrg: user.roles.includes(SYSTEM_ADMIN),
})

const STAFFED = new Set(['approval', 'approvalTask', 'staff'])

// `lc` is the label ctx (terms + role list) the graph checks use, so the words match the rest of the findings.
export function orgFindings(graph, org, lc) {
  if (graph.viewOnly !== null) return []
  const unit = lc.words.t('donVi')
  const roleOf = new Map(org.roles.map((r) => [r.ma, r]))
  const empty = (code) => roleOf.has(code) && org.holders[code] === 0
  const noHolder = (code, node) => ({
    severity: 'warning', code: 'org-role-no-holder',
    message: `Nhóm "${roleOf.get(code).ten}" chưa có ai giữ: không ai nhận được việc`,
    ...(node && { node }),
  })
  const out = [...new Set(graph.process.starters ?? [])].filter(empty).map((c) => noHolder(c))
  const headless = org.units.filter((u) => u.head === null).length
  for (const n of graph.nodes.filter((x) => STAFFED.has(x.kind))) {
    out.push(...[...new Set(n.props.groups ?? [])].filter(empty).map((c) => noHolder(c, n.id)))
    if (n.props.groupFrom && headless > 0) {
      out.push({ severity: 'warning', code: 'org-unit-no-head', node: n.id, message: `Có ${headless} ${unit} chưa có nhóm trưởng: việc của các ${unit} đó chuyển cho nhóm "${roleLabel(lc, FALLBACK_ROLE)}"` })
    }
    if (n.props.groupFrom && org.usersWithoutUnit > 0) {
      out.push({ severity: 'warning', code: 'org-user-no-unit', node: n.id, message: `Có ${org.usersWithoutUnit} người dùng chưa thuộc ${unit} nào: bước này không tìm được nhóm duyệt cho họ` })
    }
  }
  return out
}
