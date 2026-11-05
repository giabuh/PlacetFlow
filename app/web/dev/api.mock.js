// SPDX-License-Identifier: Apache-2.0
// Stand-in for web/src/api.js under `vite --mode mock`: no Keycloak, no BFF. ?as=sv|ctsv|admin|qtdt|lead|tp picks the user,
// ?empty=1 empties every list, ?many=1 gives 400 tasks, ?long=1 gives the longest name and words, ?fail=<path> makes that path fail,
// ?slow=1 answers in 1 s, ?stale=1 makes a deploy on the current version answer 409, ?stripped=1 makes an upload lose its spec,
// ?slowPreview=1 answers an upload preview after 1.5 s, ?llmDown=1 makes the assistant answer 503. The canvas routes run the
// server's own codec and checks on the designer's sample processes.
import './node-shim.js'
import * as F from './fixtures.js'
import * as B from './builder-fixtures.js'
import { apiError } from '../src/api-error.js'
import { validateConfig, configFrom } from '../../server/terms.js'
import { DAYS } from '../../server/overview.js'
import { build, packageFiles } from '../../server/builder.js'
import { packageToGraph } from '../../server/canvas-codec.js'
import { checkGraph, checkGraphShape } from '../../server/canvas-check.js'
import { prepareGraph } from '../../server/canvas-model.js'
import { availableTemplates } from '../../server/templates.js'
import { SOURCES } from '../../server/test-sources.js'

const params = new URLSearchParams(location.search)
const who = F.USERS[params.get('as')] ? params.get('as') : 'ctsv'
const empty = params.has('empty')
const user = F.USERS[who]
const list = (rows) => (empty ? [] : rows)

export const kc = {
  authServerUrl: import.meta.env.VITE_KEYCLOAK_URL ?? `${location.origin}/auth`,
  realm: 'dxos',
  tokenParsed: user,
  token: 'mock',
  init: async () => true,
  updateToken: async () => true,
  logout: () => { location.search = '' },
}

const state = {
  config: F.config(params.has('long')),
  tasks: list(F.tasks(who)),
  documents: list(F.documents(user.preferred_username)),
  staleForm: false,
  versions: {},
  users: list(F.managedUsers()),
  units: list(F.units()),
  roleAdmin: F.roleAdmin(),
  requests: list(who === 'sv' ? F.requests() : F.requests().slice(0, 3)),
}

const pause = () => new Promise((r) => setTimeout(r, params.has('slow') ? 1000 : 150))
const pdf = () => new Blob(['%PDF-1.7 mock'], { type: 'application/pdf' })

// Like a real response, every call returns a fresh copy, never the in-memory state itself.
export async function api(path, options) {
  const result = await respond(path, options)
  return result instanceof Blob ? result : structuredClone(result)
}

async function respond(path, { method = 'GET', body } = {}) {
  await pause()
  console.info('[mock]', method, path)
  if (params.get('fail') === path.split('?')[0]) throw new Error('Lỗi thử nghiệm')
  const [route, query = ''] = path.split('?')
  const get = method === 'GET'
  // As the BFF: only the processes one of the user's roles may start (a process with no starter group is open to all).
  if (get && route === '/processes') {
    const rows = list(F.startable(who))
    return state.staleForm ? rows.map((p) => ({ ...p, id: `${p.id}-moi`, fields: p.fields.slice(0, -1) })) : rows
  }
  if (get && route === '/roles') return F.roles()
  if (get && route === '/config') return state.config
  if (method === 'PUT' && route === '/admin/config') {
    if (!F.canConfigure(who)) throw new Error('Bạn không có quyền đổi cài đặt của tổ chức')
    const f = validateConfig(body, F.config().orgName)
    state.config = configFrom(f, F.config().orgName)
    return state.config
  }
  if (get && route === '/overview') {
    // As the BFF: days defaults to 30; anything but 7, 30 or 90 is a 400 with this message.
    const days = DAYS.find((d) => String(d) === (new URLSearchParams(query).get('days') ?? '30'))
    if (!days) throw new Error(`Kỳ thống kê chỉ nhận ${DAYS.join(', ')} ngày`)
    return F.overview(who, days, empty)
  }
  if (get && /^\/requests\/[\w-]+\/timeline$/.test(route)) {
    const timeline = F.timeline(route.split('/')[2])
    // As the BFF: an unknown id is a 404, someone else's request a 403.
    if (!timeline) throw new Error(F.NO_REQUEST)
    if (who !== 'sv') throw new Error(F.NOT_OWNER)
    return timeline
  }
  if (get && route === '/requests') return state.requests
  if (get && route === '/tasks') return state.tasks
  if (get && route === '/handled') return list(who === 'sv' ? [] : F.handled())
  if (get && route === '/insights/processes') return list(F.insightProcesses(who))
  if (get && route === '/insights') {
    return F.insightsFor(who, new URLSearchParams(query).get('processKey'))
  }
  if (get && route === '/documents') return state.documents
  if (get && route === '/admin/processes') {
    if (!F.isAdmin(who)) throw new Error(F.NOT_ADMIN)
    return list(B.adminRows(who))
  }
  if (get && /^\/tasks\/[\w-]+$/.test(route)) return F.taskDetail(route.split('/')[2])
  if (get && (route.startsWith('/files/') || /^\/documents\/[\w-]+\/pdf$/.test(route))) return pdf()
  if (params.has('staleForm') && !state.staleForm && ['/agent/preflight', '/requests'].includes(route)) {
    state.staleForm = true
    throw apiError(409, { message: 'Quy trình vừa được cập nhật, hãy tải lại biểu mẫu' })
  }
  if (route === '/agent/preflight') return F.preflight(body.processId, body.values)
  if (route === '/agent/draft') {
    if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 2000) throw new Error('Hãy mô tả yêu cầu (tối đa 2000 ký tự)')
    return F.draft(body.processId)
  }
  if (route === '/files') return { key: `mock/${crypto.randomUUID()}/tep-dinh-kem.pdf` }
  if (route === '/requests') return F.created(body.processId, body.values)
  if (route === '/tasks/batch') {
    const result = F.batch(state.tasks, body.ids)
    state.tasks = state.tasks.filter((t) => !result.done.includes(t.id))
    return result
  }
  if (/^\/tasks\/[\w-]+\/clarification$/.test(route)) return F.clarification(route.split('/')[2])
  if (/^\/tasks\/[\w-]+$/.test(route)) {
    state.tasks = state.tasks.filter((t) => t.id !== route.split('/')[2])
    return { ok: true }
  }
  if (/^\/documents\/[\w-]+\/revoke$/.test(route)) {
    const doc = state.documents.find((d) => d.id === route.split('/')[2])
    Object.assign(doc, { status: 'da-thu-hoi', can_revoke: false })
    return { ok: true }
  }
  if (route === '/admin/processes/preview') {
    if (params.has('slowPreview')) await new Promise((r) => setTimeout(r, 1500))
    const refusal = F.uploadRefusal(who, body.files)
    if (refusal) throw new Error(refusal)
    if (body.files.some((f) => f.content.includes('<scriptTask'))) return F.uploadPreviewInvalid()
    const key = F.uploadedKey(body.files)
    const version = state.versions[key] ?? B.adminRows(who).find((r) => r.key === key)?.version
    return { ...F.uploadPreview(key), replaces: version ? { version, running: 0 } : null }
  }
  if (route === '/admin/processes') {
    const refusal = F.uploadRefusal(who, body.files)
    if (refusal) throw new Error(refusal)
    if (params.has('deployFail')) throw new Error('Flowable từ chối BPMN: thử nghiệm')
    return { key: F.uploadedKey(body.files), deploymentId: 'dep-1', decisions: ['quyTrinhMoi_dieuKien__0123456789abcdef0123456789abcdef'], specStripped: params.has('stripped') ? B.STRIPPED : null }
  }
  if ((route.startsWith('/admin/builder/') || route.startsWith('/admin/canvas/')) && !F.isAdmin(who)) throw apiError(403, { message: F.NOT_ADMIN })
  if (route.startsWith('/admin/canvas/')) return canvasRoute(route, method, body)
  if (get && route === '/admin/builder/catalog') return B.catalog()
  if (get && route.startsWith('/admin/builder/spec/')) {
    const key = decodeURIComponent(route.split('/')[4])
    const refusal = B.specRefusal(key, who)
    if (refusal) throw refusal
    const answer = B.specAnswer(key)
    return { ...answer, version: state.versions[key] ?? answer.version }
  }
  if (route === '/admin/builder/preview') return B.previewAnswer(body.spec, who)
  if (route === '/admin/builder/try') {
    const refusal = B.tryRefusal(body, who)
    if (refusal) throw refusal
    return B.tryAnswer(body, who)
  }
  if (route === '/admin/builder/suggest') {
    if (params.has('llmDown')) throw apiError(503, { message: 'Trợ lý AI đang không khả dụng' })
    return B.suggestAnswer(body.part)
  }
  if (route === '/admin/builder/deploy') return B.deployAnswer(body, who, state.versions, params.has('stale'))
  if (route === '/units' || route.startsWith('/units/')) return unitsRoute(route, method, body)
  if (route === '/role-admin' || route.startsWith('/role-admin/')) return roleAdminRoute(route, method, body)
  if (route === '/users' || route.startsWith('/users/')) return usersRoute(route, method, body, query)
  if (get && route === '/admin/status') {
    if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
    return F.systemStatus()
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${path}`)
}

// As server/canvas-routes.js, on the designer's sample specs written by the builder. The view-only sample stays view-only.
function canvasRoute(route, method, body) {
  const latest = (key) => state.versions[key] ?? (B.specRefusal(key, who) ? null : B.specAnswer(key)?.version ?? null)
  if (method === 'GET' && route.startsWith('/admin/canvas/process/')) {
    const key = decodeURIComponent(route.split('/')[4])
    const refusal = B.specRefusal(key, who)
    if (refusal) throw refusal
    const answer = B.specAnswer(key)
    const spec = answer.spec ?? B.specAnswer('de-nghi-mua-sam').spec
    const pkg = build({ ...spec, key }, SOURCES)
    const [bpmn, ...dmns] = packageFiles(key, pkg)
    const { graph, diagram } = packageToGraph({ bpmn: bpmn.xml, dmns }, { sources: SOURCES, templates: availableTemplates() })
    graph.process.keySource = 'deployed'
    if (!answer.spec) graph.viewOnly = { reasons: [answer.viewOnlyReason] }
    return { graph, diagram, version: latest(key), running: answer.running }
  }
  const p = prepareCanvas(body.graph, body.baseVersion)
  if (route === '/admin/canvas/check') {
    const yours = p.status === 'yours'
    const version = latest(p.key)
    return { graph: p.graph, findings: p.findings, dataMap: p.dataMap, keyStatus: p.status, replaces: yours ? { version, running: 3 } : null, renamed: null }
  }
  if (route === '/admin/canvas/deploy') {
    if (p.findings.some((f) => f.severity === 'error')) throw apiError(400, { message: 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại', findings: p.findings })
    if (p.status === 'other') throw apiError(403, { message: 'Quy trình này do nhóm khác quản lý' })
    const deployed = latest(p.key)
    if (params.has('stale') && state.versions[p.key] === undefined && deployed !== null) state.versions[p.key] = deployed + 1
    if (latest(p.key) !== body.baseVersion) throw apiError(409, B.conflictBody(latest(p.key)))
    state.versions[p.key] = (body.baseVersion ?? 0) + 1
    return { key: p.key, version: state.versions[p.key] }
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${route}`)
}
function prepareCanvas(input, baseVersion) {
  const shape = checkGraphShape(input)
  if (!shape.ok) throw apiError(400, { message: 'Bản thiết kế không đúng định dạng khung vẽ', findings: shape.findings })
  const graph = prepareGraph(baseVersion === null ? input : { ...input, process: { ...input.process, keySource: 'deployed' } }, { sources: SOURCES })
  const key = graph.process.key
  const refusal = key ? B.specRefusal(key, who) : apiError(404, {})
  const status = !refusal ? 'yours' : refusal.status === 404 ? 'new' : 'other'
  const { findings, dataMap } = checkGraph(graph, { sources: SOURCES, templates: availableTemplates(), roles: B.catalog().roles.map((r) => r.ma), callerGroups: user.realm_access.roles, isNewKey: status === 'new' })
  if (baseVersion === null && (status === 'other' || (status === 'yours' && graph.process.keySource === 'name'))) findings.push({ severity: 'error', code: 'key-taken', message: 'Tên này trùng một quy trình đã có' })
  return { graph, key, status, findings, dataMap }
}

// As the BFF: 20 a page, q matches username, name or email; only quan-tri-he-thong; own lock and own admin role are refused.
function usersRoute(route, method, body, query) {
  if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
  const [, , id, action] = route.split('/')
  if (method === 'GET') {
    const sp = new URLSearchParams(query)
    const q = (sp.get('q') ?? '').toLowerCase()
    const all = state.users.filter((u) => `${u.username} ${u.lastName} ${u.firstName} ${u.email}`.toLowerCase().includes(q))
    const from = ((Number(sp.get('page')) || 1) - 1) * 20
    return { rows: all.slice(from, from + 20), total: all.length }
  }
  if (method !== 'GET' && action !== 'enabled' && action !== 'password' && !body.email?.trim()) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' }) // the BFF requires an email
  // As the BFF: unit/title are checked before anything is written; managed unit roles in the body are ignored.
  const managed = new Set(state.units.filter((u) => !u.locked && u.role).map((u) => u.role))
  const staff = (current) => {
    if (body.unit === undefined) return {}
    if (body.unit === null) {
      if (current) throw apiError(400, { message: 'Người đã có hồ sơ chỉ chuyển được sang đơn vị khác, không bỏ trống được' })
      return {}
    }
    if (!state.units.some((u) => u.ma === body.unit)) throw apiError(400, { message: 'Đơn vị không tồn tại' })
    if (!body.title?.trim() || body.title.length > 100) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
    return { unit: body.unit, title: body.title.trim() }
  }
  if (method === 'POST' && !id) {
    if (state.users.some((u) => u.username === body.username || u.email === body.email)) throw apiError(409, { message: 'Tên đăng nhập hoặc email đã được dùng' })
    const { unit, title, ...rest } = body
    const user = { id: `u-${crypto.randomUUID()}`, enabled: true, ...rest, roles: body.roles.filter((r) => !managed.has(r)), unit: null, title: '', ...staff(false) }
    state.users.push(user)
    return user
  }
  const user = state.users.find((u) => u.id === id)
  if (!user) throw apiError(404, { message: 'Không tìm thấy người dùng' })
  const self = user.id === userSub
  if (method === 'PUT') {
    if (self && !body.roles.includes('quan-tri-he-thong')) throw apiError(400, { message: SELF })
    const rec = staff(!!user.unit)
    const kept = user.roles.filter((r) => managed.has(r))
    return Object.assign(user, { firstName: body.firstName, lastName: body.lastName, email: body.email, roles: [...body.roles.filter((r) => !managed.has(r)), ...kept], ...rec })
  }
  if (action === 'enabled') {
    if (self && !body.enabled) throw apiError(400, { message: SELF })
    user.enabled = body.enabled
    return { ok: true }
  }
  if (action === 'password') {
    if (body.password.length < 8) throw apiError(400, { message: 'Mật khẩu chưa đạt yêu cầu của hệ thống' })
    return { ok: true }
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${route}`)
}
const userSub = user.sub

// As the BFF (spec 5.1, 5.2): only quan-tri-he-thong; a locked unit keeps its approvers; an account that is locked cannot approve;
// emptying a unit that has pending tasks (?pending=1) is a 409; more than 10 approvers is a 400.
const slug = (text, none = 'don-vi') => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || none
const WHY = { system: 'là vai trò hệ thống', unsupported: 'có mã không hỗ trợ' }
function unitsRoute(route, method, body) {
  if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
  const word = state.config.terms?.donVi ?? 'đơn vị'
  if (method === 'GET') return { rows: state.units, fallback: F.FALLBACK_ROLE }
  const ten = String(body.ten ?? '').trim()
  if (!ten || ten.length > 100 || (body.approvers ?? []).length > 10) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
  const unit = method === 'PUT' ? state.units.find((u) => u.ma === route.split('/')[2]) : null
  if (method === 'PUT' && !unit) throw apiError(404, { message: `Không tìm thấy ${word}` })
  if (method === 'POST' && body.ma && (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(body.ma) || body.ma.length > 40)) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
  if (method === 'POST' && state.units.some((u) => u.ma === body.ma)) throw apiError(409, { message: `Mã ${word} đã được dùng` })
  if (unit?.locked && body.approvers) {
    const shared = unit.locked === 'shared' ? `dùng chung với ${word} ${state.units.find((u) => u !== unit && u.role === unit.role)?.ten}` : WHY[unit.locked]
    throw apiError(400, { message: `Vai trò duyệt của ${word} này ${shared}; đổi người giữ vai trò này ở trang Người dùng` })
  }
  const current = unit?.approvers.map((a) => a.id) ?? []
  // As the BFF: the approver checks run only when the list differs from the current holders.
  const changed = !unit || (body.approvers && JSON.stringify([...body.approvers].sort()) !== JSON.stringify([...current].sort()))
  const wanted = !changed ? unit.approvers : (body.approvers ?? []).map((id) => {
    const u = state.users.find((x) => x.id === id)
    if (!u) throw apiError(404, { message: 'Không tìm thấy người dùng' })
    if (!u.enabled) throw apiError(400, { message: 'Tài khoản đã khóa không thể làm người duyệt' })
    return F.approver(id) ?? { id, username: u.username, name: `${u.lastName} ${u.firstName}`.trim(), enabled: true }
  })
  if (unit && body.approvers && !wanted.length && unit.role && params.has('pending')) {
    throw apiError(409, { message: `Còn 3 việc đang chờ người duyệt của ${word} này. Hãy chọn người duyệt mới, hoặc đợi xử lý xong rồi bỏ trống.` })
  }
  const row = unit ?? { ma: body.ma || slug(ten), role: null, members: 0, locked: null, roleMissing: false }
  if (!unit) {
    const base = row.ma
    for (let n = 2; state.units.some((u) => u.ma === row.ma); n++) row.ma = `${base}-${n}`
    state.units.push(row)
    // ?fail=create-approvers: the unit is inserted, then setting its approvers fails (a second save would make a duplicate).
    if (params.get('fail') === 'create-approvers' && wanted.length) {
      row.ten = ten
      row.approvers = []
      throw apiError(502, { message: `Đã tạo ${word} nhưng chưa lưu xong người duyệt, hãy mở Sửa để lưu lại` })
    }
  }
  row.ten = ten
  if (body.approvers || !unit) {
    row.approvers = wanted
    if (wanted.length && !row.role) row.role = `truong-${row.ma}`
    if (wanted.length) row.roleMissing = false
  }
  return row
}

// As the BFF: a role of a unit is renamed on the units page; a missing role is a 404.
function roleAdminRoute(route, method, body) {
  if (!F.USERS[who].realm_access.roles.includes('quan-tri-he-thong')) throw apiError(403, { message: F.NOT_SYSTEM_ADMIN })
  if (method === 'GET') return empty ? { rows: state.roleAdmin.rows.filter((r) => r.kind === 'system'), unlabeled: [] } : state.roleAdmin
  const ten = String(body.ten ?? '').trim()
  const phong_ban = String(body.phong_ban ?? '').trim()
  if (!ten || ten.length > 100 || phong_ban.length > 80) throw apiError(400, { message: 'Dữ liệu chưa hợp lệ' })
  const { rows, unlabeled } = state.roleAdmin
  if (method === 'POST') {
    const base = slug(ten, 'vai-tro')
    let ma = base
    for (let n = 2; rows.some((r) => r.ma === ma) || unlabeled.includes(ma); n++) ma = `${base}-${n}`
    const row = { ma, ten, phong_ban, holders: 0, kind: 'custom' }
    rows.push(row)
    return row
  }
  const ma = decodeURIComponent(route.split('/')[2])
  const row = rows.find((r) => r.ma === ma)
  if (!row && !unlabeled.includes(ma)) throw apiError(404, { message: 'Không tìm thấy vai trò' })
  if (row?.kind === 'unit') throw apiError(400, { message: 'Vai trò của đơn vị đổi tên ở trang Đơn vị' })
  if (row) return Object.assign(row, { ten, phong_ban })
  unlabeled.splice(unlabeled.indexOf(ma), 1)
  const made = { ma, ten, phong_ban, holders: 0, kind: 'custom' }
  rows.push(made)
  return made
}
const SELF = 'Không thể tự khóa hoặc tự gỡ quyền quản trị của mình'

// ?many=1: 400 tasks, to see paging with many pages.
if (params.has('many')) state.tasks = Array.from({ length: 400 }, (_, i) => ({ ...state.tasks[i % state.tasks.length], id: `task-m${i}` }))

for (const d of state.documents) d.can_revoke = d.status !== 'da-thu-hoi' && user.realm_access.roles.includes(d.issuer_group)
