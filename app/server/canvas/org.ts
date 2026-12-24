// SPDX-License-Identifier: Apache-2.0
// The organization as the canvas sees it: a cached count-only snapshot, the readiness figures and the org warnings.
// Nothing here keeps a username, display name, email or Keycloak id.
import { holdersWith, FALLBACK_ROLE } from '../org/units.ts'
import { SYSTEM_ADMIN } from '../org/users.ts'
import { CODE } from '../org/model.ts'
import { ADMIN_ROLE } from '../workflow/ownership.ts'
import { roleLabel } from './labels.ts'
import type { IdpOptions } from '../infra/platform.ts'
import type { KeycloakCallOptions, KeycloakClient, KeycloakUser, WarnLogger } from '../org/types.ts'
import type { ApprovalNode, ApprovalTaskNode, CanvasFinding, CanvasGraph, CanvasLabelCtx, CanvasOrg, CanvasReadinessResponse, StaffNode } from './types.ts'

type OrgKc = KeycloakClient | ((req: { log: WarnLogger }, path: string, opts?: IdpOptions, options?: KeycloakCallOptions) => Promise<{ body: KeycloakUser[] }>)
type OrgDeps = {
  gw: (token: string, path: string) => Promise<unknown>
  svc: string
  kc: OrgKc
  log: WarnLogger
}

const TTL = 60_000
const SERVICE = 'service-account-'
let cached: { value: CanvasOrg; at: number } | null = null // { value, at }
let inFlight: Promise<CanvasOrg> | null = null
let generation = 0 // a load started before clearOrgCache never writes the cache

export function clearOrgCache(): void {
  cached = null
  inFlight = null
  generation++
}

async function readOrg({ gw, svc, kc, log }: OrgDeps): Promise<CanvasOrg> {
  const [roleRows, unitRows, staff, users] = await Promise.all([
    gw(svc, '/data/vai_tro?select=ma,ten&order=ma'),
    gw(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv'),
    gw(svc, '/data/ns_can_bo?select=ma_cb,don_vi'),
    // shortcut: counts at most 1000 users, page through /users when an install grows past that
    kc({ log }, '/users?briefRepresentation=true&first=0&max=1000'),
  ]) as [
    { ma: string; ten: string }[],
    { ma_dv: string; ten: string; nhom_truong: string | null }[],
    { ma_cb: string; don_vi: string | null }[],
    { body: { username?: string }[] },
  ]
  const roles = roleRows.filter((r) => r.ma !== 'admin').map((r) => ({ ma: r.ma, ten: r.ten }))
  const holdersOf = holdersWith(kc as (req: { log: WarnLogger }, path: string, opts?: IdpOptions, options?: KeycloakCallOptions) => Promise<{ body: KeycloakUser[] }>)
  const counts: [string, number][] = await Promise.all(roles.map(async (r): Promise<[string, number]> => [r.ma, CODE.test(r.ma) ? ((await holdersOf({ log }, r.ma))?.length ?? 0) : 0]))
  const withUnit = new Set(staff.filter((s) => s.don_vi != null).map((s) => s.ma_cb))
  const usersWithoutUnit = users.body.filter((u) => !u.username?.startsWith(SERVICE) && !withUnit.has(u.username!)).length
  return {
    roles,
    holders: Object.fromEntries(counts),
    units: unitRows.map((u) => ({ ma: u.ma_dv, ten: u.ten, head: (typeof u.nhom_truong === 'string' && u.nhom_truong.trim()) || null })),
    usersWithoutUnit,
  }
}

export async function loadOrg(deps: OrgDeps): Promise<CanvasOrg> {
  if (cached && Date.now() - cached.at < TTL) return cached.value
  const gen = generation
  const load = inFlight ??= readOrg(deps).then((value) => { if (gen === generation) cached = { value, at: Date.now() }; return value })
    .finally(() => { if (inFlight === load) inFlight = null })
  try {
    return await load
  } catch (err) {
    if (!cached) throw err
    deps.log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'organization read failed, serving the last value')
    return cached.value
  }
}

export const readinessOf = (org: CanvasOrg, user: { roles: string[] }): CanvasReadinessResponse => ({
  units: org.units.length,
  unitsWithoutHead: org.units.filter((u) => u.head === null).map(({ ma, ten }) => ({ ma, ten })),
  usersWithoutUnit: org.usersWithoutUnit,
  rolesWithoutHolder: org.roles.filter((r) => org.holders[r.ma] === 0).map(({ ma, ten }) => ({ ma, ten })),
  myGroups: org.roles.filter((r) => r.ma !== ADMIN_ROLE && user.roles.includes(r.ma)).map((r) => r.ma),
  canManageOrg: user.roles.includes(SYSTEM_ADMIN),
})

const STAFFED = new Set(['approval', 'approvalTask', 'staff'])

// `lc` is the label ctx (terms + role list) the graph checks use, so the words match the rest of the findings.
export function orgFindings(graph: CanvasGraph, org: CanvasOrg, lc: CanvasLabelCtx): CanvasFinding[] {
  if (graph.viewOnly !== null) return []
  const unit = lc.words.t('donVi')
  const roleOf = new Map(org.roles.map((r) => [r.ma, r]))
  const empty = (code: string): boolean => roleOf.has(code) && org.holders[code] === 0
  // Without a node the group is one that creates cases: nobody waits for work there, nobody can send.
  const noHolder = (codes: string[], node?: string): CanvasFinding => ({
    severity: 'warning', code: 'org-role-no-holder',
    message: `Nhóm ${codes.map((c) => `"${roleOf.get(c)!.ten}"`).join(', ')} chưa có ai giữ: ${node ? 'không ai nhận được việc' : `không ai trong nhóm này tạo được ${lc.words.t('hoSo')}`}`,
    ...(node && { node }),
  })
  const out: CanvasFinding[] = [...new Set(graph.process.starters ?? [])].filter(empty).map((c) => noHolder([c]))
  const headless = org.units.filter((u) => u.head === null).length
  for (const n of graph.nodes.filter((x): x is ApprovalNode | ApprovalTaskNode | StaffNode => STAFFED.has(x.kind))) {
    // One group with people in it is enough: the work arrives.
    const groups = [...new Set(n.props.groups ?? [])]
    if (groups.length && groups.every(empty)) out.push(noHolder(groups, n.id))
    if (n.props.groupFrom && headless > 0) {
      out.push({ severity: 'warning', code: 'org-unit-no-head', node: n.id, message: `${headless} ${unit} chưa có trưởng: việc từ đó chuyển cho nhóm "${roleLabel(lc, FALLBACK_ROLE)}"` })
    }
    if (n.props.groupFrom && org.usersWithoutUnit > 0) {
      out.push({ severity: 'warning', code: 'org-user-no-unit', node: n.id, message: `${org.usersWithoutUnit} người hiện chưa thuộc ${unit} nào` })
    }
  }
  // Nobody is told by a group without people.
  for (const n of graph.nodes) if (n.kind === 'end') {
    const groups = n.props.tell ?? []
    if (groups.length && groups.every(empty)) out.push({ severity: 'warning', code: 'org-role-no-holder', node: n.id, message: `Nhóm ${groups.map((c) => `"${roleOf.get(c)!.ten}"`).join(', ')} chưa có ai giữ: không ai được báo` })
  }
  return out
}
