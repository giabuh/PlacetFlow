// SPDX-License-Identifier: Apache-2.0
// Stand-in for web/src/api.js under `vite --mode mock`: no Keycloak, no BFF. ?as=sv|ctsv|admin picks the user,
// ?empty=1 empties every list, ?many=1 gives 400 tasks, ?fail=<path> makes that path fail.
import * as F from './fixtures.js'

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
  // A student only gets the supplement step of their own request.
  tasks: list(who === 'sv' ? [{ id: 'task-supp', name: 'Bổ sung hồ sơ', taskDefinitionKey: 'supplement', createTime: new Date().toISOString(),
    title: 'Giấy xác nhận để hoãn nghĩa vụ quân sự', initiator: user.preferred_username, aiVerdict: 'can-luu-y', escalation: null }] : F.tasks()),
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
  if (get && route === '/requests') return state.requests
  if (get && route === '/tasks') return state.tasks
  if (get && route === '/handled') return list(who === 'sv' ? [] : F.handled())
  if (get && route === '/insights/processes') return list(who === 'sv' ? [] : F.insightProcesses())
  if (get && route === '/insights') return F.insights(new URLSearchParams(query).get('processKey'))
  if (get && route === '/documents') return state.documents
  if (get && route === '/admin/processes') return list(F.adminProcesses())
  if (get && /^\/tasks\/[\w-]+$/.test(route)) return F.taskDetail(route.split('/')[2])
  if (get && (route.startsWith('/files/') || /^\/documents\/[\w-]+\/pdf$/.test(route))) return pdf()
  if (route === '/agent/preflight') return F.preflight(body.values)
  if (route === '/agent/draft') return { title: 'Bổ sung hồ sơ vay vốn', docType: 'vay-von' }
  if (route === '/files') return { key: `mock/${crypto.randomUUID()}/tep-dinh-kem.pdf` }
  if (route === '/requests') return { id: 'pi-new' }
  if (route === '/tasks/batch') {
    const done = body.ids.filter((id) => state.tasks.find((t) => t.id === id)?.aiVerdict === 'hop-le')
    state.tasks = state.tasks.filter((t) => !done.includes(t.id))
    return { done, skipped: body.ids.filter((id) => !done.includes(id)) }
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
  if (route === '/admin/processes') return { key: 'quy-trinh-moi', deploymentId: 'dep-1', decisions: ['quyTrinhMoi_dieuKien__0123456789abcdef0123456789abcdef'] }
  throw new Error(`Chưa có dữ liệu giả cho ${method} ${path}`)
}

// ?many=1: 400 tasks, to see paging with many pages.
if (params.has('many')) state.tasks = Array.from({ length: 400 }, (_, i) => ({ ...state.tasks[i % state.tasks.length], id: `task-m${i}` }))

for (const d of state.documents) d.can_revoke = d.status !== 'da-thu-hoi' && user.realm_access.roles.includes(d.issuer_group)
