// SPDX-License-Identifier: Apache-2.0
// User administration for holders of quan-tri-he-thong: a thin, checked layer over the Keycloak admin API (gateway /identity).
import type { FastifyInstance, FastifyRequest, FastifySchema, RouteShorthandOptions } from 'fastify'
import { HttpError } from '../errors.ts'
import { REFUSED } from '../infra/platform.ts'
import type { IdpOptions, IdpResponse, bffToken as platformBffToken, gw as platformGw, idp as platformIdp } from '../infra/platform.ts'
import { managedRoles, plain } from './model.ts'
import type { CreatedUserResponse, KeycloakCallOptions, KeycloakClient, KeycloakRole, KeycloakUser, PasswordResponse, StaffRow, TermKey, UnitRow, UserRow, UsersResponse, WarnLogger } from './types.ts'

export const SYSTEM_ADMIN = 'quan-tri-he-thong'
// Everything at once, given by whoever installs the system and by nobody here.
const FULL = 'admin'
// The roles that administer, and `admin`, which holds every other role: ?state=admin lists who has one.
export const ADMIN_ROLES = [SYSTEM_ADMIN, 'quan-tri-quy-trinh', FULL]
const PAGE = 20
const MANY = 1000
const SERVICE = 'service-account-'
const enc = encodeURIComponent
const BAD_INPUT = 'Dữ liệu chưa hợp lệ'
const SELF = 'Không thể tự khóa hoặc tự gỡ quyền quản trị của mình'

const name = { type: 'string', maxLength: 100 }
const email = { type: 'string', maxLength: 254, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' } // Keycloak's user profile requires it
const roles = { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 100 } }
const id = { type: 'object', properties: { id: { type: 'string', pattern: '^[0-9a-f-]{36}$' } } } // Keycloak ids are UUIDs
const DANG_DUYET = 'DANG_DUYET'
const body = (properties: Record<string, unknown>, optional: string[] = []) => ({ type: 'object', required: Object.keys(properties).filter((k) => !optional.includes(k)), properties })
const staff = { unit: { type: ['string', 'null'], maxLength: 100 }, title: name } // optional: the staff record (nhan_su.can_bo)
const NO_BLANK = 'Người đã có hồ sơ chỉ chuyển được sang đơn vị khác, không bỏ trống được'
const quote = (v: string): string => `"${v.replace(/[\\"]/g, '\\$&')}"` // PostgREST in.(…) quoting
type UserFilter = { q?: string; unit?: string; role?: string; state?: 'locked' | 'admin' }
const route = (schema?: FastifySchema): RouteShorthandOptions => ({ attachValidation: true, schema })

// Web Crypto, as the mock loads this file in a browser. Read aloud or typed from paper: no letter that looks like another, and never a leading sign a spreadsheet takes for a formula. 60 bits.
const LETTERS = 'abcdefghijkmnpqrstuvwxyz23456789'
export const newPassword = (): string => [...crypto.getRandomValues(new Uint8Array(12))].map((b, i) => (i && i % 4 === 0 ? '-' : '') + LETTERS[b % 32]).join('')

export function adminGuard(req: FastifyRequest): void {
  if (!req.user.roles.includes(SYSTEM_ADMIN)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  if (req.validationError) throw new HttpError(400, BAD_INPUT)
}

// Keycloak answers become messages for people; the rest is logged (never the request body, which can hold a password).
export const keycloak = (idp: typeof platformIdp): KeycloakClient => async function kc<T = unknown>(req: { log: WarnLogger }, path: string, opts?: IdpOptions, { password = false, notFound = 'Không tìm thấy người dùng' }: KeycloakCallOptions = {}): Promise<IdpResponse<T>> {
  const res = await idp<T>(path, opts)
  if (res.status < 400) return res
  const detail = `${opts?.method ?? 'GET'} ${path.split('?')[0].slice(0, 200)} -> ${res.status} ${JSON.stringify(res.body ?? '').slice(0, 300)}`
  if (res.status === 404) throw new HttpError(404, notFound)
  if (res.status === 409) throw new HttpError(409, 'Tên đăng nhập hoặc email đã được dùng')
  if (res.status === 400 && password) {
    req.log.warn({ detail }, 'password refused')
    throw new HttpError(400, 'Mật khẩu cần ít nhất 8 ký tự, không trùng tên đăng nhập hay email')
  }
  const err = new HttpError(502, REFUSED)
  err.detail = detail
  throw err
}

export function userRoutes(app: FastifyInstance, { idp, gw, bffToken, w, onOrgChange = () => {} }: { idp: typeof platformIdp; gw: typeof platformGw; bffToken: typeof platformBffToken; w: (key: TermKey) => Promise<string>; onOrgChange?: () => void }): void {
  const guard = adminGuard
  const kc = keycloak(idp)

  const catalog = async (): Promise<Set<string>> => new Set((await gw<{ ma: string }[]>(await bffToken(), '/data/vai_tro?select=ma')).map((r) => r.ma).filter((r) => r !== FULL))
  const checkRoles = (wanted: string[], known: Set<string>): string[] => {
    if (wanted.some((r) => !known.has(r))) throw new HttpError(400, 'Vai trò không hợp lệ')
    return [...new Set(wanted)]
  }
  const rolesOf = async (req: FastifyRequest, uid: string): Promise<string[]> => (await kc<KeycloakRole[]>(req, `/users/${uid}/role-mappings/realm`)).body.map((r) => r.name)
  const row = (u: KeycloakUser, rs: string[]): UserRow => ({ id: u.id, username: u.username, firstName: u.firstName ?? '', lastName: u.lastName ?? '', email: u.email ?? '', enabled: u.enabled !== false, roles: rs })

  // A service account is never shown, so it does not exist for these routes.
  async function target(req: FastifyRequest): Promise<KeycloakUser> {
    const u = (await kc<KeycloakUser>(req, `/users/${enc((req.params as { id: string }).id)}`)).body
    if (u.username?.startsWith(SERVICE)) throw new HttpError(404, 'Không tìm thấy người dùng')
    return u
  }

  const readUnits = async (): Promise<UnitRow[]> => gw<UnitRow[]>(await bffToken(), '/data/ns_don_vi?select=ma_dv,ten,nhom_truong')
  const staffOf = async (names: string[]): Promise<StaffRow[]> => (names.length ? gw<StaffRow[]>(await bffToken(), `/data/ns_can_bo?select=ma_cb,don_vi,chuc_vu&ma_cb=in.(${enc(names.map(quote).join(','))})`) : [])
  const fullName = (username: string, first: string, last: string): string => `${last} ${first}`.trim() || username
  const audit = (req: FastifyRequest, what: Record<string, unknown>, msg: string): void => req.log.info({ by: req.user.username, ...what }, msg)

  // The staff record to write (or null), decided before anything is written. `unit` absent only keeps ho_ten in step.
  async function staffPlan(username: string, { unit, title }: { unit?: string | null; title?: string }, ho_ten: string, units: UnitRow[], fresh: boolean): Promise<StaffRow | null> {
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
  const writeStaff = async (rec: StaffRow | null): Promise<unknown> => rec && gw(await bffToken(), '/data/ns_can_bo?on_conflict=ma_cb', { method: 'POST', body: rec, prefer: 'resolution=merge-duplicates,return=minimal' })

  // Always temporary: the person must change it at first sign-in.
  async function setPassword(req: FastifyRequest, uid: string, value: string): Promise<void> {
    await kc(req, `/users/${uid}/reset-password`, { method: 'PUT', body: { type: 'password', value, temporary: true } }, { password: true })
    audit(req, { id: uid }, 'password reset')
  }
  // null: unknown, so an unreadable answer accuses nobody of having no password.
  const hasPassword = (req: FastifyRequest, uid: string): Promise<boolean | null> =>
    kc<{ type?: string }[]>(req, `/users/${uid}/credentials`).then((r) => r.body.some((c) => c.type === 'password')).catch(() => null)

  async function mapRoles(req: FastifyRequest, uid: string, add: string[], remove: string[]): Promise<void> {
    if (!add.length && !remove.length) return
    const byName = new Map((await kc<KeycloakRole[]>(req, '/roles')).body.map((r) => [r.name, { id: r.id, name: r.name }]))
    const jobs = [['DELETE', remove] as const, ['POST', add] as const].map(([method, names]) => [method, names.map((n) => byName.get(n))] as const)
    if (jobs.some(([, reps]) => reps.some((r) => !r))) throw new HttpError(400, 'Vai trò không hợp lệ') // before any change
    for (const [method, reps] of jobs) if (reps.length) await kc(req, `/users/${uid}/role-mappings/realm`, { method, body: reps })
  }

  const everyPage = async (req: FastifyRequest, path: string): Promise<KeycloakUser[]> => {
    const all: KeycloakUser[] = []
    for (;;) {
      const { body } = await kc<KeycloakUser[]>(req, `${path}?first=${all.length}&max=${MANY}&briefRepresentation=true`, undefined, { notFound: 'role' })
      all.push(...body)
      if (body.length < MANY) return all
    }
  }
  const holdersOf = (req: FastifyRequest, role: string): Promise<KeycloakUser[]> => everyPage(req, `/roles/${enc(role)}/users`).catch((e: unknown) => { if ((e as HttpError).status !== 404) throw e; return [] })

  // What a search or a filter leaves, in the order of the login names.
  // shortcut: reads every account, because Keycloak minds accents and knows no units; fine for some thousands of them.
  async function narrowed(req: FastifyRequest, { q = '', unit, role, state }: UserFilter): Promise<KeycloakUser[]> {
    const roles = role ? [role] : state === 'admin' ? ADMIN_ROLES : null
    const found = roles ? (await Promise.all(roles.map((r) => holdersOf(req, r)))).flat() : await everyPage(req, '/users')
    let users = [...new Map(found.map((u) => [u.id, u])).values()].filter((u) => !u.username?.startsWith(SERVICE))
    if (unit !== undefined) {
      const inUnit = new Set((await gw<{ ma_cb: string }[]>(await bffToken(), `/data/ns_can_bo?select=ma_cb${unit ? `&don_vi=eq.${enc(unit)}` : ''}`)).map((r) => r.ma_cb))
      users = users.filter((u) => inUnit.has(u.username) === !!unit)
    }
    if (state === 'locked') users = users.filter((u) => u.enabled === false)
    const words = plain(q).split(/\s+/).filter(Boolean)
    return users.filter((u) => { const hay = plain(`${u.lastName ?? ''} ${u.firstName ?? ''} ${u.username} ${u.email ?? ''}`); return words.every((x) => hay.includes(x)) })
      .sort((a, b) => a.username.localeCompare(b.username))
  }

  // unit: a code, or empty for people in no unit.
  const query = { type: 'object', properties: { q: { type: 'string', maxLength: 100 }, page: { type: 'integer', minimum: 1 }, unit: name, role: name, state: { type: 'string', enum: ['locked', 'admin'] } } }
  app.get('/api/users', route({ querystring: query }), async (req): Promise<UsersResponse> => {
    guard(req)
    const { page = 1, ...filter } = req.query as UserFilter & { page?: number }
    const from = (page - 1) * PAGE
    const some = filter.q?.trim() || filter.unit !== undefined || filter.role || filter.state
    const [[users, total], known] = await Promise.all([
      some ? narrowed(req, filter).then((all) => [all.slice(from, from + PAGE), all.length] as const)
        : Promise.all([kc<KeycloakUser[]>(req, `/users?first=${from}&max=${PAGE}&briefRepresentation=true`), kc<number>(req, '/users/count')])
          .then(([list, count]) => [list.body.filter((u) => !u.username?.startsWith(SERVICE)), count.body] as const),
      catalog(),
    ])
    const recs = new Map((await staffOf(users.map((u) => u.username))).map((r) => [r.ma_cb, r]))
    const rows = await Promise.all(users.map(async (u) => {
      const [have, password] = await Promise.all([rolesOf(req, u.id), hasPassword(req, u.id)])
      return { ...row(u, have.filter((r) => known.has(r))), unit: recs.get(u.username)?.don_vi ?? null, title: recs.get(u.username)?.chuc_vu ?? '', hasPassword: password, full: have.includes(FULL) }
    }))
    return { rows, total }
  })

  app.post('/api/users', route({ body: body({ username: { type: 'string', pattern: '^(?!service-account-)[a-z0-9._-]{3,60}$' }, firstName: name, lastName: name, email, roles, ...staff, firstPassword: { type: 'boolean' } }, ['unit', 'title', 'firstPassword']) }), async (req, reply): Promise<CreatedUserResponse> => {
    guard(req)
    const { username, firstName, lastName, email: mail, roles: wanted, firstPassword } = req.body as { username: string; firstName: string; lastName: string; email: string; roles: string[]; unit?: string | null; title?: string; firstPassword?: boolean }
    const units = await readUnits()
    const managed = managedRoles(units)
    const picked = checkRoles(wanted, await catalog()).filter((r) => !managed.has(r))
    const rec = await staffPlan(username, req.body as { unit?: string | null; title?: string }, fullName(username, firstName, lastName), units, true)
    const rep = { username, firstName, lastName, enabled: true, emailVerified: false, email: mail }
    const res = await kc(req, '/users', { method: 'POST', body: rep })
    const uid = res.headers.get('location')?.split('/').pop()
    if (!uid) throw new HttpError(502, REFUSED)
    audit(req, { username, id: uid, roles: picked, unit: (req.body as { unit?: string | null }).unit }, 'user created')
    await mapRoles(req, uid, picked, [])
    try { await writeStaff(rec) } catch (e) {
      req.log.warn({ detail: (e as HttpError).detail ?? (e as Error).message }, 'staff record not saved')
      throw new HttpError(502, 'Đã tạo tài khoản nhưng chưa lưu đơn vị, hãy mở người đó trong danh sách để lưu lại')
    }
    onOrgChange()
    const made = row({ id: uid, ...rep }, picked)
    // Only for a caller that shows it: a password made for an assistant's card or a script would be one nobody knows.
    if (!firstPassword) return made
    reply.header('Cache-Control', 'no-store')
    const password = newPassword()
    try { await setPassword(req, uid, password) } catch (e) { // the account exists: say so without a password instead of failing
      req.log.warn({ detail: (e as HttpError).detail ?? (e as Error).message }, 'first password not set')
      return { ...made, password: null }
    }
    return { ...made, password }
  })

  // `had`: the roles the caller was shown. With it only the difference is written, so a form opened before somebody else changed the
  // roles gives none back and takes none away; without it `roles` is the whole list.
  app.put('/api/users/:id', route({ params: id, body: body({ firstName: name, lastName: name, email, roles, had: roles, ...staff }, ['had', 'unit', 'title']) }), async (req): Promise<UserRow> => {
    guard(req)
    const known = await catalog()
    const units = await readUnits()
    const managed = managedRoles(units)
    const picked = checkRoles((req.body as { roles: string[] }).roles, known).filter((r) => !managed.has(r))
    const u = await target(req)
    const have = await rolesOf(req, u.id)
    const had = (req.body as { had?: string[] }).had ?? have
    const added = picked.filter((r) => !have.includes(r) && !had.includes(r))
    const removed = have.filter((r) => known.has(r) && !managed.has(r) && had.includes(r) && !picked.includes(r))
    const now = [...added, ...have.filter((r) => known.has(r) && !removed.includes(r))]
    if (u.id === req.user.id && !now.includes(SYSTEM_ADMIN)) throw new HttpError(400, SELF)
    const { firstName, lastName, email: mail } = req.body as { firstName: string; lastName: string; email: string; unit?: string | null; title?: string }
    const rec = await staffPlan(u.username, req.body as { unit?: string | null; title?: string }, fullName(u.username, firstName, lastName), units, false)
    await kc(req, `/users/${u.id}`, { method: 'PUT', body: { username: u.username, firstName, lastName, email: mail } })
    try {
      await mapRoles(req, u.id, added, removed)
      await writeStaff(rec)
    } catch (e) {
      audit(req, { id: u.id, added, removed, partial: true }, 'user changed partially') // Keycloak already changed
      throw e
    }
    audit(req, { id: u.id, added, removed, unit: (req.body as { unit?: string | null }).unit }, 'user changed')
    onOrgChange()
    return row({ ...u, firstName, lastName, email: mail }, now)
  })

  // Open tasks that stop being seen when this user is disabled: assigned or offered to them, or offered to a head group no other enabled person holds.
  async function openTasksOf(req: FastifyRequest, u: KeycloakUser, heads: string[]): Promise<{ count: number; more: boolean }> {
    const sole: string[] = []
    for (const r of heads) {
      const holders = (await kc<KeycloakUser[]>(req, `/roles/${enc(r)}/users?max=1000`)).body
      if (!holders.some((h) => h.id !== u.id && h.enabled !== false && !h.username?.startsWith(SERVICE))) sole.push(r)
    }
    const svc = await bffToken()
    const ask = (q: Record<string, unknown>) => gw<{ data: { id: string }[] }>(svc, '/workflow/query/tasks', { method: 'POST', body: { ...q, size: 100 } })
    const found = await Promise.all([ask({ assignee: u.username }), ask({ candidateUser: u.username }), ...(sole.length ? [ask({ candidateGroupIn: sole })] : [])])
    // shortcut: each query reads 100 tasks; a full page is reported as "more than" (more: true), fine for a warning.
    return { count: new Set(found.flatMap((r) => r.data.map((t) => t.id))).size, more: found.some((r) => r.data.length >= 100) }
  }

  app.post('/api/users/:id/enabled', route({ params: id, body: body({ enabled: { type: 'boolean' }, force: { type: 'boolean' } }, ['force']) }), async (req, reply) => {
    guard(req)
    const u = await target(req)
    if (u.id === req.user.id && !(req.body as { enabled: boolean }).enabled) throw new HttpError(400, SELF)
    if (!(req.body as { enabled: boolean }).enabled && !(req.body as { force?: boolean }).force) {
      const have = await rolesOf(req, u.id)
      const units = (await readUnits()).filter((x) => x.nhom_truong && have.includes(x.nhom_truong))
      let openTasks: number | null = null // counting failed: still warn rather than disable silently
      let openTasksMore = false
      try { ({ count: openTasks, more: openTasksMore } = await openTasksOf(req, u, [...new Set(units.map((x) => x.nhom_truong!))])) } catch (e) { req.log.warn({ detail: (e as HttpError).detail ?? (e as Error).message }, 'open tasks not counted') }
      if (units.length || openTasks !== 0) {
        const left = openTasks === null ? 'chưa đếm được số việc đang chờ' : openTasks ? `còn ${openTasksMore ? 'hơn ' : ''}${openTasks} việc đang chờ` : 'không còn việc đang chờ'
        const then = openTasks === 0 ? `Khóa xong, ${await w('deNghi')} mới có thể không có ai duyệt.` : 'Khóa xong sẽ không ai thấy các việc này.'
        const head = units.length ? `đang là ${await w('nguoiDuyet')} của ${units.length} ${await w('donVi')} và ` : ''
        const message = `${u.username} ${head}${left}. ${then} Hãy đổi ${await w('nguoiDuyet')} trước.`
        return reply.code(409).send({ code: DANG_DUYET, message, units: units.map((x) => ({ id: x.ma_dv, name: x.ten })), openTasks, openTasksMore })
      }
    }
    await kc(req, `/users/${u.id}`, { method: 'PUT', body: { username: u.username, enabled: (req.body as { enabled: boolean }).enabled } })
    audit(req, { id: u.id, enabled: (req.body as { enabled: boolean }).enabled }, 'user enabled or disabled')
    onOrgChange()
    return { ok: true }
  })

  // Without a password in the body one is made, answered this once.
  app.post('/api/users/:id/password', route({ params: id, body: body({ password: { type: 'string', minLength: 1, maxLength: 128 } }, ['password']) }), async (req, reply): Promise<PasswordResponse> => {
    guard(req)
    const u = await target(req)
    const given = (req.body as { password?: string }).password
    const password = given ?? newPassword()
    await setPassword(req, u.id, password)
    if (given !== undefined) return { ok: true }
    reply.header('Cache-Control', 'no-store')
    return { ok: true, password }
  })
}
