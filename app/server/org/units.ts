// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Units, their approvers and role labels for holders of quan-tri-he-thong. A unit's approvers are the Keycloak holders of
// its role: nothing is stored twice, and a save is ordered so a failure in the middle leaves a superset of old or new.
import { HttpError } from '../errors.ts'
import { adminGuard, keycloak } from './users.ts'
import { CODE, isProtected, slug, uniqueCode, lockOf, managedRoles } from './model.ts'

const enc = encodeURIComponent
const SERVICE = 'service-account-'
export const FALLBACK_ROLE = 'ban-giam-doc'
const PARTIAL = 'Mới lưu được một phần, hãy bấm Lưu lại'
const MAX_APPROVERS = 10
// shortcut: reads at most 50 holders, so a role held by more than 50 users keeps the extra holders on save; page through them if units get that large
const HOLDERS = '?briefRepresentation=true&max=50'

const text = (maxLength, minLength) => ({ type: 'string', minLength, maxLength, pattern: minLength ? '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' : '^[^\\x00-\\x1f\\x7f]*$' })
const ten = text(100, 1)
const approvers = { type: 'array', maxItems: MAX_APPROVERS, uniqueItems: true, items: { type: 'string', pattern: '^[0-9a-f-]{36}$' } }
const roleBody = { type: 'object', required: ['ten', 'phong_ban'], properties: { ten, phong_ban: text(80, 0) } }
const maParam = { type: 'object', properties: { ma: { type: 'string', minLength: 1, maxLength: 100 } } }
const route = (schema) => ({ attachValidation: true, schema })
const nameOf = (u) => `${u.lastName ?? ''} ${u.firstName ?? ''}`.trim()
const ignoreMissing = (e) => { if (e.status !== 404) throw e; return null }

// The people holding a role (null when Keycloak has no such role). Service accounts are never listed or touched.
export const holdersWith = (kc) => async (req, role) => (await kc(req, `/roles/${role}/users${HOLDERS}`, undefined, { notFound: 'role' }).catch(ignoreMissing))?.body.filter((u) => !u.username?.startsWith(SERVICE)) ?? null

export function unitRoutes(app, { idp, gw, bffToken, w, W, onOrgChange = () => {} }) {
  const kc = keycloak(idp)
  const data = async (path, opts) => gw(await bffToken(), path, opts)
  const allUnits = () => data('/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv')
  const labelRole = (ma, name, dept) => data('/data/vai_tro?on_conflict=ma', { method: 'POST', body: { ma, ten: name, phong_ban: dept }, prefer: 'resolution=merge-duplicates,return=minimal' })
  const holdersOf = holdersWith(kc)
  const roleNames = async (req) => new Set((await kc(req, '/roles?max=1000')).body.map((r) => r.name))
  const audit = (req, what) => req.log.info({ by: req.user.username, ...what }, 'organization changed')

  // A failure after the first write is a partial save: log who did what so far and tell the person to save again
  // (every step is idempotent). `write` records the users added/removed as each write succeeds.
  async function guarded(req, { wrote = false, message = PARTIAL, log }, steps) {
    const done = { added: [], removed: [] }
    let any = wrote
    const write = async (fn, kind, id) => { const r = await fn(); any = true; if (kind) done[kind].push(id); return r }
    try { await steps(write) } catch (e) {
      if (!any) throw e
      audit(req, { ...log, partial: true, ...done })
      const err = new HttpError(502, message)
      err.detail = e.detail ?? e.message
      throw err
    }
    return done
  }

  async function presentUnits(req, units, only) {
    const members = new Map()
    for (const m of await data('/data/ns_can_bo?select=don_vi')) members.set(m.don_vi, (members.get(m.don_vi) ?? 0) + 1)
    const rows = await Promise.all(units.filter((u) => !only || u.ma_dv === only).map(async (u) => {
      const role = u.nhom_truong || null
      const list = role && CODE.test(role) ? await holdersOf(req, role) : []
      return { ma: u.ma_dv, ten: u.ten, role, approvers: (list ?? []).map((x) => ({ id: x.id, username: x.username, name: nameOf(x), enabled: x.enabled !== false })),
        members: members.get(u.ma_dv) ?? 0, locked: lockOf(u, units), roleMissing: list === null }
    }))
    return rows
  }

  // Every approver exists, is a person and is enabled; nothing is changed before this passes.
  async function checkApprovers(req, ids) {
    for (const id of ids) {
      const u = (await kc(req, `/users/${enc(id)}`)).body
      if (u.username?.startsWith(SERVICE)) throw new HttpError(404, 'Không tìm thấy người dùng')
      if (u.enabled === false) throw new HttpError(400, 'Tài khoản đã khóa không thể làm người duyệt')
    }
  }

  async function lockReason(unit, units) {
    const lock = lockOf(unit, units)
    if (!lock) return
    const head = `Vai trò duyệt của ${await w('donVi')} này`
    const why = { system: `${head} là vai trò hệ thống`, unsupported: `${head} có mã không hỗ trợ` }[lock]
      ?? `${head} dùng chung với ${await w('donVi')} ${units.find((u) => u.ma_dv !== unit.ma_dv && u.nhom_truong === unit.nhom_truong).ten}`
    throw new HttpError(400, `${why}; đổi người giữ vai trò này ở trang Người dùng`)
  }

  async function ensureRole(req, code, ma, write) {
    let rep = (await kc(req, `/roles/${code}`, undefined, { notFound: 'role' }).catch(ignoreMissing))?.body
    if (!rep) {
      const description = `Người duyệt của ${await w('donVi')} ${ma}`
      await write(() => kc(req, '/roles', { method: 'POST', body: { name: code, description } }).catch((e) => { if (e.status !== 409) throw e }))
      rep = (await kc(req, `/roles/${code}`)).body
    }
    return { id: rep.id, name: code }
  }

  // Reads and checks for a change of approvers; null when nothing changes. Nothing is written here.
  async function planApprovers(req, unit, units, wanted) {
    const have = unit.nhom_truong
    const holders = have && CODE.test(have) ? await holdersOf(req, have) : []
    if (!wanted.length && !have) return null
    // An emptied list always takes the emptying path while nhom_truong is set, even if the role has no holders or is gone.
    if (wanted.length && holders && holders.length === wanted.length && holders.every((u) => wanted.includes(u.id))) return null
    if (!wanted.length) {
      const pending = (await data('/workflow/query/tasks', { method: 'POST', body: { candidateGroup: have, size: 1 } })).total
      if (pending > 0) throw new HttpError(409, `Còn ${pending} việc đang chờ người duyệt của ${await w('donVi')} này. Hãy chọn người duyệt mới, hoặc đợi xử lý xong rồi bỏ trống.`)
      const rep = holders?.length ? (await kc(req, `/roles/${have}`, undefined, { notFound: 'role' })).body : null
      return { empty: true, holders: holders ?? [], rep: rep && { id: rep.id, name: have } }
    }
    if (have) return { code: have, holders: holders ?? [] }
    // First role: reuse truong-<ma> only when it is unused; a custom role someone made with that code keeps its holders.
    const taken = new Set(units.map((u) => u.nhom_truong).filter(Boolean))
    for (;;) {
      const code = uniqueCode(`truong-${slug(unit.ma_dv, 'don-vi')}`, taken)
      const held = await holdersOf(req, code)
      if (!held?.length) return { code, holders: [] }
      taken.add(code)
    }
  }

  // Every write of a unit change, in the order that keeps the holders a superset of the old or the new list.
  async function saveUnit(req, unit, wanted, { rename, relabel, plan }, opts) {
    const patch = (body) => data(`/data/ns_don_vi?ma_dv=eq.${enc(unit.ma_dv)}`, { method: 'PATCH', body })
    const del = (id, rep) => kc(req, `/users/${id}/role-mappings/realm`, { method: 'DELETE', body: [rep] })
    return guarded(req, opts, async (write) => {
      if (rename) await write(() => patch({ ten: unit.ten }))
      if (relabel) await write(() => labelRole(unit.nhom_truong, `Trưởng ${unit.ten}`, unit.ten))
      if (!plan) return
      if (plan.empty) {
        await write(() => patch({ nhom_truong: null }))
        for (const u of plan.holders) await write(() => del(u.id, plan.rep), 'removed', u.id)
        return
      }
      const rep = await ensureRole(req, plan.code, unit.ma_dv, write)
      if (!relabel) await write(() => labelRole(plan.code, `Trưởng ${unit.ten}`, unit.ten))
      const holding = new Set(plan.holders.map((u) => u.id))
      for (const id of wanted.filter((x) => !holding.has(x))) await write(() => kc(req, `/users/${id}/role-mappings/realm`, { method: 'POST', body: [rep] }), 'added', id)
      if (unit.nhom_truong !== plan.code) await write(() => patch({ nhom_truong: plan.code }))
      for (const u of plan.holders.filter((x) => !wanted.includes(x.id))) await write(() => del(u.id, rep), 'removed', u.id)
    })
  }

  app.get('/api/units', route(), async (req) => {
    adminGuard(req)
    const [units, fallback] = await Promise.all([allUnits(), data(`/data/vai_tro?ma=eq.${FALLBACK_ROLE}&select=ten`)])
    return { rows: await presentUnits(req, units), fallback: fallback[0]?.ten ?? FALLBACK_ROLE }
  })

  app.post('/api/units', route({ body: { type: 'object', required: ['ten', 'approvers'], properties: { ten, approvers, ma: { type: 'string', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', maxLength: 40 } } } }), async (req) => {
    adminGuard(req)
    const { ten: name, ma: given, approvers: wanted } = req.body
    const units = await allUnits()
    const taken = new Set(units.map((u) => u.ma_dv))
    if (given && taken.has(given)) throw new HttpError(409, `Mã ${await w('donVi')} đã được dùng`)
    const ma = given ?? uniqueCode(slug(name.trim(), 'don-vi'), taken, 40)
    await checkApprovers(req, wanted)
    const unit = { ma_dv: ma, ten: name.trim(), nhom_truong: null }
    const plan = wanted.length ? await planApprovers(req, unit, [...units, unit], wanted) : null
    const message = `Đã tạo ${await w('donVi')} nhưng chưa lưu xong người duyệt, hãy mở Sửa để lưu lại`
    await data('/data/ns_don_vi', { method: 'POST', body: { ma_dv: ma, ten: unit.ten } })
    const changed = await saveUnit(req, unit, wanted, { plan }, { wrote: true, message, log: { unit: ma, created: true } })
    audit(req, { unit: ma, created: true, ...changed })
    onOrgChange()
    const [row] = await presentUnits(req, await allUnits(), ma)
    return row
  })

  app.put('/api/units/:ma', route({ params: maParam, body: { type: 'object', required: ['ten'], properties: { ten, approvers } } }), async (req) => {
    adminGuard(req)
    const units = await allUnits()
    const current = units.find((u) => u.ma_dv === req.params.ma)
    if (!current) throw new HttpError(404, `Không tìm thấy ${await w('donVi')}`)
    const name = req.body.ten.trim()
    // An unchanged list is the same as none: a disabled or locked holder must not block a rename.
    const role = current.nhom_truong
    const held = role && CODE.test(role) ? await holdersOf(req, role) : null
    const same = Boolean(held?.length) && req.body.approvers?.length === held.length && held.every((u) => req.body.approvers.includes(u.id))
    const wanted = same ? undefined : req.body.approvers
    if (wanted) {
      await lockReason(current, units)
      await checkApprovers(req, wanted.filter((id) => !held?.some((u) => u.id === id)))
    }
    const plan = wanted ? await planApprovers(req, current, units, wanted) : null // every read and check is done before the first write
    const rename = name !== current.ten
    // An unlocked unit role is relabeled on every save, so saving again repairs a label left behind by a failed one.
    const relabel = Boolean(role) && !lockOf(current, units) && !(plan && !plan.empty) && (await holdersOf(req, role)) !== null // not for a role that is gone
    const changed = await saveUnit(req, { ...current, ten: name }, wanted, { rename, relabel, plan }, { log: { unit: current.ma_dv } })
    audit(req, { unit: current.ma_dv, renamed: rename, ...changed })
    onOrgChange()
    const [row] = await presentUnits(req, await allUnits(), current.ma_dv)
    return row
  })

  app.get('/api/role-admin', route(), async (req) => {
    adminGuard(req)
    const [labels, units, names] = await Promise.all([data('/data/vai_tro?select=ma,ten,phong_ban&order=ma'), allUnits(), roleNames(req)])
    const managed = managedRoles(units)
    const rows = await Promise.all(labels.map(async (l) => {
      let holders = null
      if (CODE.test(l.ma)) {
        const list = (await kc(req, `/roles/${l.ma}/users?first=0&max=101`, undefined, { notFound: 'role' }).catch(ignoreMissing))?.body.filter((u) => !u.username?.startsWith(SERVICE)) ?? []
        holders = list.length > 100 ? '100+' : list.length
      }
      const unit = managed.has(l.ma) ? units.find((u) => u.nhom_truong === l.ma).ma_dv : undefined
      return { ma: l.ma, ten: l.ten, phong_ban: l.phong_ban ?? '', kind: unit ? 'unit' : isProtected(l.ma) ? 'system' : 'custom', ...(unit && { unit }), holders }
    }))
    const labeled = new Set(labels.map((l) => l.ma))
    return { rows, unlabeled: [...names].filter((n) => !labeled.has(n) && !isProtected(n)).sort() }
  })

  app.post('/api/role-admin', route({ body: roleBody }), async (req) => {
    adminGuard(req)
    const name = req.body.ten.trim()
    const base = slug(name, 'vai-tro')
    const code = uniqueCode(isProtected(base) ? `vai-tro-${base}` : base, await roleNames(req)) // never a protected code
    await kc(req, '/roles', { method: 'POST', body: { name: code, description: name } }).catch((e) => {
      throw e.status === 409 ? new HttpError(409, 'Mã vai trò vừa được dùng, hãy thử lại') : e
    })
    await labelRole(code, name, req.body.phong_ban).catch((e) => {
      const err = new HttpError(502, 'Đã tạo vai trò nhưng chưa lưu tên hiển thị; hãy đặt tên ở mục Chưa có tên hiển thị')
      err.detail = e.detail ?? e.message
      throw err
    })
    audit(req, { role: code, created: true })
    onOrgChange()
    return { ma: code, ten: name, phong_ban: req.body.phong_ban, kind: 'custom', holders: 0 }
  })

  app.put('/api/role-admin/:ma', route({ params: maParam, body: roleBody }), async (req) => {
    adminGuard(req)
    const { ma } = req.params
    if (!CODE.test(ma)) throw new HttpError(404, 'Không tìm thấy vai trò')
    await kc(req, `/roles/${ma}`, undefined, { notFound: 'Không tìm thấy vai trò' })
    if (managedRoles(await allUnits()).has(ma)) throw new HttpError(400, `Vai trò của ${await w('donVi')} đổi tên ở trang ${await W('donVi')}`)
    const name = req.body.ten.trim()
    await labelRole(ma, name, req.body.phong_ban)
    audit(req, { role: ma, relabeled: true })
    onOrgChange()
    return { ma, ten: name, phong_ban: req.body.phong_ban }
  })
}
