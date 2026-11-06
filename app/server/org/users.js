// SPDX-License-Identifier: Apache-2.0
// User administration for holders of quan-tri-he-thong: a thin, checked layer over the Keycloak admin API (gateway /identity).
import { HttpError } from '../errors.js'
import { managedRoles } from './model.js'

export const SYSTEM_ADMIN = 'quan-tri-he-thong'
const PAGE = 20
const SERVICE = 'service-account-'
const enc = encodeURIComponent
const BAD_INPUT = 'Dữ liệu chưa hợp lệ'
const SELF = 'Không thể tự khóa hoặc tự gỡ quyền quản trị của mình'

const name = { type: 'string', maxLength: 100 }
const email = { type: 'string', maxLength: 254, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' } // Keycloak's user profile requires it
const roles = { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 100 } }
const id = { type: 'object', properties: { id: { type: 'string', pattern: '^[0-9a-f-]{36}$' } } } // Keycloak ids are UUIDs
const body = (properties, optional = []) => ({ type: 'object', required: Object.keys(properties).filter((k) => !optional.includes(k)), properties })
const staff = { unit: { type: ['string', 'null'], maxLength: 100 }, title: name } // optional: the staff record (nhan_su.can_bo)
const NO_BLANK = 'Người đã có hồ sơ chỉ chuyển được sang đơn vị khác, không bỏ trống được'
const quote = (v) => `"${v.replace(/[\\"]/g, '\\$&')}"` // PostgREST in.(…) quoting
const route = (schema) => ({ attachValidation: true, schema })

export function adminGuard(req) {
  if (!req.user.roles.includes(SYSTEM_ADMIN)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  if (req.validationError) throw new HttpError(400, BAD_INPUT)
}

// Keycloak answers become messages for people; the rest is logged (never the request body, which can hold a password).
export const keycloak = (idp) => async function kc(req, path, opts, { password = false, notFound = 'Không tìm thấy người dùng' } = {}) {
  const res = await idp(path, opts)
  if (res.status < 400) return res
  const detail = `${opts?.method ?? 'GET'} ${path.slice(0, 200)} -> ${res.status} ${JSON.stringify(res.body ?? '').slice(0, 300)}`
  if (res.status === 404) throw new HttpError(404, notFound)
  if (res.status === 409) throw new HttpError(409, 'Tên đăng nhập hoặc email đã được dùng')
  if (res.status === 400 && password) {
    req.log.warn({ detail }, 'password refused')
    throw new HttpError(400, 'Mật khẩu cần ít nhất 8 ký tự, không trùng tên đăng nhập hay email')
  }
  const err = new HttpError(502, 'Nền tảng từ chối yêu cầu')
  err.detail = detail
  throw err
}

export function userRoutes(app, { idp, gw, bffToken, onOrgChange = () => {} }) {
  const guard = adminGuard
  const kc = keycloak(idp)

  const catalog = async () => new Set((await gw(await bffToken(), '/data/vai_tro?select=ma')).map((r) => r.ma))
  const checkRoles = (wanted, known) => {
    if (wanted.some((r) => !known.has(r))) throw new HttpError(400, 'Vai trò không hợp lệ')
    return [...new Set(wanted)]
  }
  const rolesOf = async (req, uid) => (await kc(req, `/users/${uid}/role-mappings/realm`)).body.map((r) => r.name)
  const row = (u, rs) => ({ id: u.id, username: u.username, firstName: u.firstName ?? '', lastName: u.lastName ?? '', email: u.email ?? '', enabled: u.enabled !== false, roles: rs })

  // A service account is never shown, so it does not exist for these routes.
  async function target(req) {
    const u = (await kc(req, `/users/${enc(req.params.id)}`)).body
    if (u.username?.startsWith(SERVICE)) throw new HttpError(404, 'Không tìm thấy người dùng')
    return u
  }

  const readUnits = async () => gw(await bffToken(), '/data/ns_don_vi?select=ma_dv,nhom_truong')
  const staffOf = async (names) => (names.length ? gw(await bffToken(), `/data/ns_can_bo?select=ma_cb,don_vi,chuc_vu&ma_cb=in.(${enc(names.map(quote).join(','))})`) : [])
  const fullName = (username, first, last) => `${last} ${first}`.trim() || username
  const audit = (req, what, msg) => req.log.info({ by: req.user.username, ...what }, msg)

  // The staff record to write (or null), decided before anything is written. `unit` absent only keeps ho_ten in step.
  async function staffPlan(username, { unit, title }, ho_ten, units, fresh) {
    if (unit === undefined) { // the full row: NOT NULL columns are checked before the conflict is resolved
      const [rec] = fresh ? [] : await staffOf([username])
      return rec ? { ma_cb: username, ho_ten, don_vi: rec.don_vi, chuc_vu: rec.chuc_vu } : null
    }
    if (unit === null) {
      if ((await staffOf([username])).length) throw new HttpError(400, NO_BLANK)
      return null
    }
    if (!units.some((u) => u.ma_dv === unit)) throw new HttpError(400, 'Đơn vị không tồn tại')
    if (!title?.trim()) throw new HttpError(400, BAD_INPUT)
    return { ma_cb: username, ho_ten, don_vi: unit, chuc_vu: title.trim() }
  }
  const writeStaff = async (rec) => rec && gw(await bffToken(), '/data/ns_can_bo?on_conflict=ma_cb', { method: 'POST', body: rec, prefer: 'resolution=merge-duplicates,return=minimal' })

  async function mapRoles(req, uid, add, remove) {
    if (!add.length && !remove.length) return
    const byName = new Map((await kc(req, '/roles')).body.map((r) => [r.name, { id: r.id, name: r.name }]))
    const jobs = [['DELETE', remove], ['POST', add]].map(([method, names]) => [method, names.map((n) => byName.get(n))])
    if (jobs.some(([, reps]) => reps.some((r) => !r))) throw new HttpError(400, 'Vai trò không hợp lệ') // before any change
    for (const [method, reps] of jobs) if (reps.length) await kc(req, `/users/${uid}/role-mappings/realm`, { method, body: reps })
  }

  app.get('/api/users', route({ querystring: { type: 'object', properties: { q: { type: 'string', maxLength: 100 }, page: { type: 'integer', minimum: 1 } } } }), async (req) => {
    guard(req)
    const { q = '', page = 1 } = req.query
    const search = q ? `&search=${enc(q)}` : ''
    const [list, count, known] = await Promise.all([
      kc(req, `/users?first=${(page - 1) * PAGE}&max=${PAGE}&briefRepresentation=true${search}`),
      kc(req, `/users/count?${search.slice(1)}`),
      catalog(),
    ])
    const users = list.body.filter((u) => !u.username?.startsWith(SERVICE))
    const recs = new Map((await staffOf(users.map((u) => u.username))).map((r) => [r.ma_cb, r]))
    const rows = await Promise.all(users.map(async (u) => ({ ...row(u, (await rolesOf(req, u.id)).filter((r) => known.has(r))), unit: recs.get(u.username)?.don_vi ?? null, title: recs.get(u.username)?.chuc_vu ?? '' })))
    return { rows, total: count.body }
  })

  app.post('/api/users', route({ body: body({ username: { type: 'string', pattern: '^(?!service-account-)[a-z0-9._-]{3,60}$' }, firstName: name, lastName: name, email, roles, ...staff }, ['unit', 'title']) }), async (req) => {
    guard(req)
    const { username, firstName, lastName, email: mail, roles: wanted } = req.body
    const units = await readUnits()
    const managed = managedRoles(units)
    const picked = checkRoles(wanted, await catalog()).filter((r) => !managed.has(r))
    const rec = await staffPlan(username, req.body, fullName(username, firstName, lastName), units, true)
    const rep = { username, firstName, lastName, enabled: true, emailVerified: false, email: mail }
    const res = await kc(req, '/users', { method: 'POST', body: rep })
    const uid = res.headers.get('location')?.split('/').pop()
    if (!uid) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
    audit(req, { username, id: uid, roles: picked, unit: req.body.unit }, 'user created')
    await mapRoles(req, uid, picked, [])
    try { await writeStaff(rec) } catch (e) {
      req.log.warn({ detail: e.detail ?? e.message }, 'staff record not saved')
      throw new HttpError(502, 'Đã tạo tài khoản nhưng chưa lưu đơn vị, hãy mở Sửa để lưu lại')
    }
    onOrgChange()
    return row({ id: uid, ...rep }, picked)
  })

  app.put('/api/users/:id', route({ params: id, body: body({ firstName: name, lastName: name, email, roles, ...staff }, ['unit', 'title']) }), async (req) => {
    guard(req)
    const known = await catalog()
    const units = await readUnits()
    const managed = managedRoles(units)
    const picked = checkRoles(req.body.roles, known).filter((r) => !managed.has(r))
    const u = await target(req)
    if (u.id === req.user.id && !picked.includes(SYSTEM_ADMIN)) throw new HttpError(400, SELF)
    const { firstName, lastName, email: mail } = req.body
    const rec = await staffPlan(u.username, req.body, fullName(u.username, firstName, lastName), units, false)
    await kc(req, `/users/${u.id}`, { method: 'PUT', body: { username: u.username, firstName, lastName, email: mail } })
    const have = await rolesOf(req, u.id)
    const added = picked.filter((r) => !have.includes(r))
    const removed = have.filter((r) => known.has(r) && !managed.has(r) && !picked.includes(r))
    try {
      await mapRoles(req, u.id, added, removed)
      await writeStaff(rec)
    } catch (e) {
      audit(req, { id: u.id, added, removed, partial: true }, 'user changed partially') // Keycloak already changed
      throw e
    }
    audit(req, { id: u.id, added, removed, unit: req.body.unit }, 'user changed')
    onOrgChange()
    return row({ ...u, firstName, lastName, email: mail }, [...picked, ...have.filter((r) => managed.has(r) && known.has(r))])
  })

  app.post('/api/users/:id/enabled', route({ params: id, body: body({ enabled: { type: 'boolean' } }) }), async (req) => {
    guard(req)
    const u = await target(req)
    if (u.id === req.user.id && !req.body.enabled) throw new HttpError(400, SELF)
    await kc(req, `/users/${u.id}`, { method: 'PUT', body: { username: u.username, enabled: req.body.enabled } })
    audit(req, { id: u.id, enabled: req.body.enabled }, 'user enabled or disabled')
    onOrgChange()
    return { ok: true }
  })

  app.post('/api/users/:id/password', route({ params: id, body: body({ password: { type: 'string', minLength: 1, maxLength: 128 } }) }), async (req) => {
    guard(req)
    const u = await target(req)
    await kc(req, `/users/${u.id}/reset-password`, { method: 'PUT', body: { type: 'password', value: req.body.password, temporary: true } }, { password: true })
    audit(req, { id: u.id }, 'password reset')
    return { ok: true }
  })
}
