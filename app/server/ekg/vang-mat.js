// SPDX-License-Identifier: Apache-2.0
// What-if absence and key people (pure): review steps from BPMN, the roles of each open task, who holds a role alone,
// and which open requests stall when some people are away. No IO; the routes gather the inputs.
import { parseXml, byTag, NS } from '../workflow/bpmn.js'

const ROLE = /^[a-z0-9-]+$/
const BGD = 'ban-giam-doc'
const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined)
const nameOf = (names, u) => own(names, u) || u
const uniq = (a) => [...new Set(a)]

export function stepsOf(processes) {
  return processes.flatMap(({ key, name, xml }) => byTag(parseXml(xml), NS.bpmn, 'userTask').map((t) => {
    const groups = t.getAttributeNS(NS.flowable, 'candidateGroups') || ''
    const assignee = t.getAttributeNS(NS.flowable, 'assignee') || ''
    return {
      quyTrinh: key, quyTrinhTen: name, buoc: t.getAttribute('id'), ten: t.getAttribute('name') || t.getAttribute('id'),
      roles: groups.split(',').map((s) => s.trim()).filter((s) => ROLE.test(s)),
      variable: /^\$\{([A-Za-z_]\w*)\}$/.exec(groups.trim())?.[1] ?? null,
      initiator: assignee.trim() === '${initiator}',
    }
  }))
}

export function reviewRoles(steps, unitHeads) {
  const out = steps.flatMap((s) => s.roles)
  if (steps.some((s) => s.variable)) out.push(BGD, ...unitHeads.filter((h) => typeof h === 'string' && h))
  return uniq(out).sort()
}

export function rolesOfTask(task, step, vars) {
  const v = step.variable ? vars?.[step.variable] : null
  // Flowable splits a group value on commas, trims each part and drops empty ones
  const parts = typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : []
  if (parts.length) return uniq([...step.roles, ...parts])
  return step.variable && !step.roles.length ? null : step.roles
}

export function keyPeople({ steps, roles, holders, tasks, decisions, unitHeads = [] }) {
  const heads = new Set(unitHeads)
  const open = tasks.filter((t) => t.step && !t.task.assignee).map((t) => rolesOfTask(t.task, t.step, t.vars) ?? [])
  const rank = { 'khong-ai': 0, 'mot-nguoi': 1, du: 2 }
  return roles.map((ma) => {
    const nguoi = own(holders, ma) ?? []
    const buoc = steps.filter((s) => s.roles.includes(ma) || (s.variable && heads.has(ma)))
    return {
      ma, nguoi, dangCho: open.filter((r) => r.includes(ma)).length,
      quyetDinh90: nguoi.reduce((n, h) => n + (own(decisions, h.username) || 0), 0),
      buoc: uniq(buoc.map((s) => JSON.stringify([s.quyTrinh, s.ten]))).map((j) => JSON.parse(j)).map(([quyTrinh, ten]) => ({ quyTrinh, ten })),
      muc: nguoi.length === 0 ? 'khong-ai' : nguoi.length === 1 ? 'mot-nguoi' : 'du',
    }
  }).sort((a, b) => rank[a.muc] - rank[b.muc]
    || (a.muc === 'mot-nguoi' ? b.dangCho + b.quyetDinh90 - a.dangCho - a.quyetDinh90 : 0)
    || (a.ma < b.ma ? -1 : a.ma > b.ma ? 1 : 0))
}

export function simulate({ absent: absentIn, roleNames = {}, soNgay, steps, roles, holders, tasks, decisions, names }) {
  const absent = uniq(absentIn)
  const gone = new Set(absent)
  const nm = (u) => nameOf(names, u)
  const present = (r) => (own(holders, r) ?? []).filter((h) => !gone.has(h.username)).map((h) => h.name || h.username)
  const tac = []
  const thayCount = new Map()
  let tacSan = 0
  let chuaRo = 0
  for (const { task, step, vars, proc } of tasks) {
    const row = (lyDo) => tac.push({
      processInstanceId: task.processInstanceId, quyTrinh: step?.quyTrinh ?? proc?.key ?? '', quyTrinhTen: step?.quyTrinhTen ?? proc?.name ?? '', buoc: step?.ten ?? '',
      title: vars?.title ?? '', initiator: vars?.initiator ?? '', since: task.createTime, lyDo,
    })
    if (task.assignee) {
      if (gone.has(task.assignee)) row(step?.initiator ? `${nm(task.assignee)} phải tự bổ sung` : `Đã giao cho ${nm(task.assignee)}`)
      continue
    }
    // a step the latest version lacks: the roles are unknown
    if (!step) { chuaRo++; continue }
    const rs = rolesOfTask(task, step, vars)
    if (!rs) { chuaRo++; continue }
    const all = uniq(rs.flatMap((r) => (own(holders, r) ?? []).map((h) => h.username)))
    if (!all.length) { tacSan++; continue }
    const away = all.filter((u) => gone.has(u))
    if (away.length === all.length) row(`Chỉ ${away.map(nm).join(', ')} giữ vai trò ${rs.map((r) => own(roleNames, r) ?? r).join(', ')}`)
    else if (away.length) {
      for (const r of rs) {
        if (present(r).length) thayCount.set(r, (thayCount.get(r) ?? 0) + 1)
      }
    }
  }
  tac.sort((a, b) => (a.since < b.since ? 1 : a.since > b.since ? -1 : 0))
  const duBao = absent.map((u) => {
    const mine = roles.filter((r) => (own(holders, r) ?? []).some((h) => h.username === u))
    const motMinh = mine.filter((r) => present(r).length === 0)
    const q = own(decisions, u) || 0
    return {
      username: u, name: nm(u), quyetDinh90: q, duKien: motMinh.length ? Math.round((q * soNgay) / 90) : 0, motMinh,
      thay: uniq(mine.flatMap(present)).slice(0, 3),
    }
  })
  return {
    soNgay, nguoi: absent.map((u) => ({ username: u, name: nm(u) })), tac, tacSan, chuaRo,
    coNguoiThay: [...thayCount].map(([ma, count]) => ({ ma, count, thay: present(ma).slice(0, 3) })).sort((a, b) => (a.ma < b.ma ? -1 : 1)),
    duBao, tong: { tac: tac.length, duKien: duBao.reduce((n, d) => n + d.duKien, 0) },
  }
}
