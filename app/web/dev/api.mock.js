// SPDX-License-Identifier: Apache-2.0
// Stand-in for web/src/api.js under `vite --mode mock`: no Keycloak, no BFF. ?as=sv|ctsv|admin|qtdt|lead|tp picks the user,
// ?empty=1 empties every list, ?many=1 gives 400 tasks, ?long=1 gives the longest name and words, ?fail=<path> makes that path fail,
// ?slow=1 answers in 1 s, ?stale=1 makes a deploy on the current version answer 409, ?stripped=1 makes an upload lose its spec.
import * as F from './fixtures.js'
import * as B from './builder-fixtures.js'
import { apiError } from '../src/api-error.js'
import { validateConfig, configFrom } from '../../server/terms.js'
import { DAYS } from '../../server/overview.js'

const params = new URLSearchParams(location.search)
const who = F.USERS[params.get('as')] ? params.get('as') : 'ctsv'
const empty = params.has('empty')
const user = F.USERS[who]
const list = (rows) => (empty ? [] : rows)

export const kc = {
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
  if (route === '/admin/processes') {
    const refusal = F.uploadRefusal(who, body.files)
    if (refusal) throw new Error(refusal)
    return { key: F.uploadedKey(body.files), deploymentId: 'dep-1', decisions: ['quyTrinhMoi_dieuKien__0123456789abcdef0123456789abcdef'], specStripped: params.has('stripped') ? B.STRIPPED : null }
  }
  if (route.startsWith('/admin/builder/') && !F.isAdmin(who)) throw apiError(403, { message: F.NOT_ADMIN })
  if (get && route === '/admin/builder/catalog') return B.catalog()
  if (get && route.startsWith('/admin/builder/spec/')) {
    const answer = B.specAnswer(decodeURIComponent(route.split('/')[4]))
    return { ...answer, version: state.versions[answer.spec?.key] ?? answer.version }
  }
  if (route === '/admin/builder/preview') return B.previewAnswer(body.spec, who)
  if (route === '/admin/builder/try') return B.tryAnswer(body)
  if (route === '/admin/builder/deploy') {
    const key = body.spec.key ?? B.previewAnswer(body.spec, who).spec.key
    const latest = state.versions[key] ?? (B.adminRows(who).some((r) => r.key === key) ? 4 : null)
    // ?stale=1: someone else deployed version 5 while this form was open.
    if (params.has('stale') && latest === 4) state.versions[key] = 5
    if ((state.versions[key] ?? latest) !== body.baseVersion) throw apiError(409, B.conflictBody(state.versions[key] ?? latest))
    return { key, version: (body.baseVersion ?? 0) + 1 }
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${path}`)
}

// ?many=1: 400 tasks, to see paging with many pages.
if (params.has('many')) state.tasks = Array.from({ length: 400 }, (_, i) => ({ ...state.tasks[i % state.tasks.length], id: `task-m${i}` }))

for (const d of state.documents) d.can_revoke = d.status !== 'da-thu-hoi' && user.realm_access.roles.includes(d.issuer_group)
