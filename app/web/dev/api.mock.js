// SPDX-License-Identifier: Apache-2.0
// Stand-in for web/src/api.js under `vite --mode mock`: no Keycloak, no BFF. ?as=sv|ctsv|admin|qtdt|lead|tp picks the user,
// ?empty=1 empties every list, ?many=1 gives 400 tasks, ?fail=<path> makes that path fail.
import * as F from './fixtures.js'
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
  tasks: list(F.tasks(who)),
  documents: list(F.documents(user.preferred_username)),
  requests: list(who === 'sv' ? F.requests() : F.requests().slice(0, 3)),
}

const pause = () => new Promise((r) => setTimeout(r, 150))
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
  if (get && route === '/processes') return list(F.processes)
  if (get && route === '/roles') return F.roles()
  if (get && route === '/overview') {
    // As the BFF: days defaults to 30; anything but 7, 30 or 90 is a 400 with this message.
    const days = DAYS.find((d) => String(d) === (new URLSearchParams(query).get('days') ?? '30'))
    if (!days) throw new Error(`Kỳ thống kê chỉ nhận ${DAYS.join(', ')} ngày`)
    return F.overview(who, days, empty)
  }
  if (get && /^\/requests\/[\w-]+\/timeline$/.test(route)) {
    const timeline = F.timeline(route.split('/')[2])
    // An unknown id is Flowable's 404, which the BFF passes on with the gateway's words.
    if (!timeline) throw new Error('Nền tảng từ chối yêu cầu')
    if (who !== 'sv') throw new Error('Bạn không có quyền xem hồ sơ này')
    return timeline
  }
  if (get && route === '/requests') return state.requests
  if (get && route === '/tasks') return state.tasks
  if (get && route === '/handled') return list(who === 'sv' ? [] : F.handled())
  if (get && route === '/insights/processes') return list(F.insightProcesses(who))
  if (get && route === '/insights') {
    const key = new URLSearchParams(query).get('processKey') ?? ''
    if (!F.insightProcesses(who).some((p) => p.key === key)) throw new Error(F.NOT_REVIEWER)
    return F.insights(key)
  }
  if (get && route === '/documents') return state.documents
  if (get && route === '/admin/processes') {
    if (!F.isAdmin(who)) throw new Error(F.NOT_ADMIN)
    return list(F.adminProcesses(who))
  }
  if (get && /^\/tasks\/[\w-]+$/.test(route)) return F.taskDetail(route.split('/')[2])
  if (get && (route.startsWith('/files/') || /^\/documents\/[\w-]+\/pdf$/.test(route))) return pdf()
  if (route === '/agent/preflight') return F.preflight(body.processId, body.values)
  if (route === '/agent/draft') {
    if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 2000) throw new Error('Hãy mô tả yêu cầu (tối đa 2000 ký tự)')
    return F.draft(body.processId)
  }
  if (route === '/files') return { key: `mock/${crypto.randomUUID()}/tep-dinh-kem.pdf` }
  if (route === '/requests') return F.created(body.processId, body.values)
  if (route === '/tasks/batch') {
    const done = body.ids.filter((id) => state.tasks.find((t) => t.id === id)?.aiVerdict === 'hop-le')
    state.tasks = state.tasks.filter((t) => !done.includes(t.id))
    const skipped = body.ids.filter((id) => !done.includes(id)).map((id) => ({ id, message: 'Hồ sơ chưa được AI xác nhận là hợp lệ, hãy xem từng hồ sơ' }))
    return { done, skipped }
  }
  if (/^\/tasks\/[\w-]+\/clarification$/.test(route)) return { comment: 'Bạn ghi rõ phường, xã cư trú hiện tại để Phòng CTSV xác nhận.' }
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
    return { key: F.uploadedKey(body.files), deploymentId: 'dep-1', decisions: ['quyTrinhMoi_dieuKien__0123456789abcdef0123456789abcdef'] }
  }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${path}`)
}

// ?many=1: 400 tasks, to see paging with many pages.
if (params.has('many')) state.tasks = Array.from({ length: 400 }, (_, i) => ({ ...state.tasks[i % state.tasks.length], id: `task-m${i}` }))

for (const d of state.documents) d.can_revoke = d.status !== 'da-thu-hoi' && user.realm_access.roles.includes(d.issuer_group)
