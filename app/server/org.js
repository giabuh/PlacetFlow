// SPDX-License-Identifier: Apache-2.0
// Units, their approvers and role labels for holders of quan-tri-he-thong. A unit's approvers are the Keycloak holders of
// its role: nothing is stored twice, and a save is ordered so a failure in the middle leaves a superset of old or new.
import { HttpError } from './forms.js'
import { adminGuard, keycloak } from './users.js'
import { CODE, isProtected, slug, uniqueCode, lockOf, managedRoles } from './org-model.js'

const enc = encodeURIComponent
const SERVICE = 'service-account-'
const FALLBACK_ROLE = 'ban-giam-doc'
const PARTIAL = 'Mới lưu được một phần, hãy bấm Lưu lại'
const MAX_APPROVERS = 10
const HOLDERS = '?briefRepresentation=true&max=50'

const text = (maxLength, minLength) => ({ type: 'string', minLength, maxLength, pattern: minLength ? '^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$' : '^[^\\x00-\\x1f\\x7f]*$' })
const ten = text(100, 1)
const approvers = { type: 'array', maxItems: MAX_APPROVERS, uniqueItems: true, items: { type: 'string', pattern: '^[0-9a-f-]{36}$' } }
const roleBody = { type: 'object', required: ['ten', 'phong_ban'], properties: { ten, phong_ban: text(80, 0) } }
const maParam = { type: 'object', properties: { ma: { type: 'string', minLength: 1, maxLength: 100 } } }
const route = (schema) => ({ attachValidation: true, schema })
const nameOf = (u) => `${u.lastName ?? ''} ${u.firstName ?? ''}`.trim()
const ignoreMissing = (e) => { if (e.status !== 404) throw e; return null }

export function orgRoutes(app, { idp, gw, bffToken, w }) {
  const kc = keycloak(idp)
  const data = async (path, opts) => gw(await bffToken(), path, opts)
  const allUnits = () => data('/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv')
  const labelRole = (ma, name, dept) => data('/data/vai_tro?on_conflict=ma', { method: 'POST', body: { ma, ten: name, phong_ban: dept }, prefer: 'resolution=merge-duplicates,return=minimal' })
  // The people holding a role (null when Keycloak has no such role). Service accounts are never listed or touched.
  const holdersOf = async (req, role) => (await kc(req, `/roles/${role}/users${HOLDERS}`, undefined, { notFound: 'role' }).catch(ignoreMissing))?.body.filter((u) => !u.username?.startsWith(SERVICE)) ?? null
  const roleNames = async (req) => new Set((await kc(req, '/roles?max=1000')).body.map((r) => r.name))
  const audit = (req, what) => req.log.info({ by: req.user.username, ...what }, 'organization changed')

  // Writes after the first one that fails leave a partial save: tell the person to save again (every step is idempotent).
  async function guarded(req, wrote, steps) {
    const state = { wrote }
    try { return await steps(async (fn) => { const r = await fn(); state.wrote = true; return r }) } catch (e) {
      if (!state.wrote) throw e
      const err = new HttpError(502, PARTIAL)
      err.detail = e.detail ?? e.message
      throw err
    }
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

  // Sets the holders of the unit's role. `unit` carries the (new) name; returns { added, removed } for the log.
  async function setApprovers(req, unit, units, wanted, wrote = false) {
    const have = unit.nhom_truong
    if (!wanted.length) {
      if (!have) return { added: [], removed: [] }
      const pending = (await data('/workflow/query/tasks', { method: 'POST', body: { candidateGroup: have, size: 1 } })).total
      if (pending > 0) throw new HttpError(409, `Còn ${pending} việc đang chờ người duyệt của ${await w('donVi')} này. Hãy chọn người duyệt mới, hoặc đợi xử lý xong rồi bỏ trống.`)
      return guarded(req, wrote, async (write) => {
        const rep = await kc(req, `/roles/${have}`, undefined, { notFound: 'role' }).catch(ignoreMissing)
        const holders = (rep && await holdersOf(req, have)) || []
        await write(() => data(`/data/ns_don_vi?ma_dv=eq.${enc(unit.ma_dv)}`, { method: 'PATCH', body: { nhom_truong: null } }))
        for (const u of holders) await write(() => kc(req, `/users/${u.id}/role-mappings/realm`, { method: 'DELETE', body: [{ id: rep.body.id, name: have }] }))
        return { added: [], removed: holders.map((u) => u.id) }
      })
    }
    let code = have
    if (!code) {
      const taken = new Set(units.map((u) => u.nhom_truong).filter(Boolean))
      code = uniqueCode(`truong-${slug(unit.ma_dv, 'don-vi')}`, taken)
    }
    return guarded(req, wrote, async (write) => {
      const rep = await ensureRole(req, code, unit.ma_dv, write)
      await write(() => labelRole(code, `Trưởng ${unit.ten}`, unit.ten))
      const holders = (await holdersOf(req, code)) ?? []
      const holding = new Set(holders.map((u) => u.id))
      const add = wanted.filter((id) => !holding.has(id))
      const drop = holders.filter((u) => !wanted.includes(u.id))
      for (const id of add) await write(() => kc(req, `/users/${id}/role-mappings/realm`, { method: 'POST', body: [rep] }))
      if (have !== code) await write(() => data(`/data/ns_don_vi?ma_dv=eq.${enc(unit.ma_dv)}`, { method: 'PATCH', body: { nhom_truong: code } }))
      for (const u of drop) await write(() => kc(req, `/users/${u.id}/role-mappings/realm`, { method: 'DELETE', body: [rep] }))
      return { added: add, removed: drop.map((u) => u.id) }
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
    await data('/data/ns_don_vi', { method: 'POST', body: { ma_dv: ma, ten: name.trim() } })
    const unit = { ma_dv: ma, ten: name.trim(), nhom_truong: null }
    const changed = wanted.length ? await setApprovers(req, unit, [...units, unit], wanted, true) : { added: [], removed: [] }
    audit(req, { unit: ma, created: true, ...changed })
    const [row] = await presentUnits(req, await allUnits(), ma)
    return row
  })

  app.put('/api/units/:ma', route({ params: maParam, body: { type: 'object', required: ['ten'], properties: { ten, approvers } } }), async (req) => {
    adminGuard(req)
    const units = await allUnits()
    const current = units.find((u) => u.ma_dv === req.params.ma)
    if (!current) throw new HttpError(404, `Không tìm thấy ${await w('donVi')}`)
    const name = req.body.ten.trim()
    const wanted = req.body.approvers
    if (wanted) {
      await lockReason(current, units)
      await checkApprovers(req, wanted)
    }
    const unit = { ...current, ten: name }
    const locked = lockOf(current, units)
    let wrote = false
    if (name !== current.ten) {
      await data(`/data/ns_don_vi?ma_dv=eq.${enc(current.ma_dv)}`, { method: 'PATCH', body: { ten: name } })
      wrote = true
      if (current.nhom_truong && !locked) await labelRole(current.nhom_truong, `Trưởng ${name}`, name)
    }
    let changed = { added: [], removed: [] }
    if (wanted) {
      const role = current.nhom_truong
      const holders = role && CODE.test(role) ? await holdersOf(req, role) : []
      const same = holders && holders.length === wanted.length && holders.every((u) => wanted.includes(u.id))
      if (!same) changed = await setApprovers(req, unit, units, wanted, wrote)
    }
    audit(req, { unit: current.ma_dv, renamed: name !== current.ten, ...changed })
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
        const list = await kc(req, `/roles/${l.ma}/users?first=0&max=101`, undefined, { notFound: 'role' }).catch(ignoreMissing)
        holders = !list ? 0 : list.body.length > 100 ? '100+' : list.body.length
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
    const code = uniqueCode(slug(name, 'vai-tro'), await roleNames(req))
    await kc(req, '/roles', { method: 'POST', body: { name: code, description: name } })
    await labelRole(code, name, req.body.phong_ban)
    audit(req, { role: code, created: true })
    return { ma: code, ten: name, phong_ban: req.body.phong_ban, kind: 'custom', holders: 0 }
  })

  app.put('/api/role-admin/:ma', route({ params: maParam, body: roleBody }), async (req) => {
    adminGuard(req)
    const { ma } = req.params
    if (!CODE.test(ma)) throw new HttpError(404, 'Không tìm thấy vai trò')
    await kc(req, `/roles/${ma}`, undefined, { notFound: 'Không tìm thấy vai trò' })
    if (managedRoles(await allUnits()).has(ma)) throw new HttpError(400, `Vai trò của ${await w('donVi')} đổi tên ở trang Đơn vị`)
    const name = req.body.ten.trim()
    await labelRole(ma, name, req.body.phong_ban)
    audit(req, { role: ma, relabeled: true })
    return { ma, ten: name, phong_ban: req.body.phong_ban }
  })
}
