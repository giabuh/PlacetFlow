// SPDX-License-Identifier: Apache-2.0
// What-if absence and key people (spec 8, C3): gathers open tasks, holders and decision counts, then hands them to vang-mat.js.
import { HttpError } from '../errors.js'
import { serializeXml } from '../workflow/bpmn.js'
import { keycloak } from '../org/users.js'
import { holdersWith } from '../org/units.js'
import { addDays, vnToday } from './dates.js'
import { isLimited } from './hop-den-routes.js'
import { stepsOf, reviewRoles, keyPeople, simulate } from './vang-mat.js'

const FORBIDDEN = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'
const BAD = 'Thiếu hoặc sai thông tin'
const DOWN = 'Chưa đọc được dữ liệu vắng mặt, hãy thử lại sau'
const QUERY_LIMIT = 1000
const WINDOW = 90
const ROLE = /^[a-z0-9-]+$/
const USER = /^[a-z0-9._-]{1,60}$/
const byName = (a, b) => a.name.localeCompare(b.name, 'vi') || (a.username < b.username ? -1 : 1)
const fullName = (u) => `${u.lastName ?? ''} ${u.firstName ?? ''}`.trim() || u.username

export function vangMatRoutes(app, ctx) {
const { gw, bffToken, idp, watchable } = ctx
const holdersOf = holdersWith(keycloak(idp))

async function gather(req) {
  try {
    const svc = await bffToken()
    const procs = await watchable(svc, req.user.roles)
    const keys = new Set(procs.map((p) => p.key))
    const [reads, labels, units, dec] = await Promise.all([
      Promise.all(procs.map(async (p) => {
        const [hist, tasks] = await Promise.all([
          gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processDefinitionKey: p.key, finished: false, includeProcessVariables: true, size: QUERY_LIMIT } }),
          gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: p.key, size: QUERY_LIMIT } }),
        ])
        return { hist, tasks }
      })),
      gw(svc, '/data/vai_tro?select=ma,ten'),
      gw(svc, '/data/ns_don_vi?select=ma_dv,nhom_truong'),
      gw(svc, '/data/rpc/ekg_quyet_dinh_theo_nguoi', { method: 'POST', body: { p: { tu: addDays(vnToday(), -WINDOW) } } }),
    ])
    const steps = stepsOf(procs.map((p) => ({ key: p.key, name: p.name, xml: serializeXml(p.doc) })))
    const unitHeads = [...new Set([...units.map((u) => (typeof u.nhom_truong === 'string' ? u.nhom_truong.trim() : '')).filter((h) => ROLE.test(h)), 'ban-giam-doc'])]
    const roles = reviewRoles(steps, unitHeads)
    const holders = Object.fromEntries(await Promise.all(roles.map(async (r) => [r,
      ((await holdersOf(req, r)) ?? []).filter((u) => u.enabled !== false).map((u) => ({ username: u.username, name: fullName(u) }))])))
    const tasks = reads.flatMap(({ hist, tasks: t }, i) => {
      const vars = new Map(hist.data.map((h) => [h.id, Object.fromEntries((h.variables ?? []).map((v) => [v.name, v.value]))]))
      return t.data.flatMap((task) => {
        const step = steps.find((s) => s.quyTrinh === procs[i].key && s.buoc === task.taskDefinitionKey)
        return [{ task, step: step ?? null, proc: { key: procs[i].key, name: procs[i].name }, vars: vars.get(task.processInstanceId) ?? {} }]
      })
    })
    const decisions = Object.create(null)
    for (const d of dec) if (keys.has(d.quy_trinh)) decisions[d.username] = (decisions[d.username] ?? 0) + Number(d.so)
    return { procs, steps, unitHeads, roles, holders, tasks, decisions,
      ten: new Map(labels.map((r) => [r.ma, r.ten])),
      limited: reads.some(({ hist, tasks: t }) => isLimited(hist, QUERY_LIMIT) || isLimited(t, QUERY_LIMIT)) }
  } catch (e) {
    if (e instanceof HttpError && e.status < 500 && !e.detail) throw e
    throw Object.assign(new HttpError(502, DOWN), { detail: e.detail ?? e.message })
  }
}

const guard = async (req) => {
  if (!req.user.roles.includes('ban-giam-doc') && !req.user.roles.includes('quan-tri-quy-trinh')) throw new HttpError(403, FORBIDDEN)
}

app.get('/api/vang-mat', async (req) => {
  await guard(req)
  const g = await gather(req)
  const people = new Map()
  for (const r of g.roles) for (const h of g.holders[r]) people.set(h.username, { ...h, vaiTro: [...(people.get(h.username)?.vaiTro ?? []), r] })
  return {
    processes: g.procs.map(({ key, name }) => ({ key, name })),
    nguoi: [...people.values()].map(({ username, name, vaiTro }) => ({ username, name, vaiTro })).sort(byName),
    vaiTro: keyPeople(g).map((k) => ({ ...k, ten: g.ten.get(k.ma) ?? k.ma })),
    limited: g.limited,
  }
})

app.get('/api/vang-mat/thu', async (req) => {
  await guard(req)
  const { nguoi, soNgay } = req.query
  const absent = typeof nguoi === 'string' ? nguoi.split(',') : []
  const n = typeof soNgay === 'string' && /^\d{1,2}$/.test(soNgay) ? Number(soNgay) : 0
  if (absent.length < 1 || absent.length > 5 || new Set(absent).size !== absent.length || !absent.every((u) => USER.test(u)) || n < 1 || n > 30) throw new HttpError(400, BAD)
  const g = await gather(req)
  const names = Object.create(null)
  for (const r of g.roles) for (const h of g.holders[r]) names[h.username] = h.name
  if (!absent.every((u) => u in names)) throw new HttpError(400, BAD)
  const roleNames = Object.fromEntries(g.roles.map((r) => [r, g.ten.get(r) ?? r]))
  const out = simulate({ absent, soNgay: n, roleNames, steps: g.steps, roles: g.roles, holders: g.holders, tasks: g.tasks, decisions: g.decisions, names })
  const ten = (ma) => g.ten.get(ma) ?? ma
  return {
    ...out, limited: g.limited,
    duBao: out.duBao.map((d) => ({ ...d, motMinh: d.motMinh.map((ma) => ({ ma, ten: ten(ma) })) })),
    coNguoiThay: out.coNguoiThay.map((c) => ({ ...c, ten: ten(c.ma) })),
  }
})
}
