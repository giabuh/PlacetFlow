// SPDX-License-Identifier: Apache-2.0
// Disposable workspace per mock page load. The actual review and validation stay shared.
import { SOURCES } from '../../test/support/test-sources.ts'
import { imported, portable, type Saved } from '../../server/studio/enrollment/application.ts'
import { created, enrollmentOnly, isApp, kindOf, type AnyDraft } from '../../server/studio/kind.ts'
import { same, sameGraph, type Scope } from '../../server/studio/generic.ts'
import { example } from '../../server/studio/enrollment/manifest.ts'
import { apiError } from '../src/core/api-error.ts'
import { pluginManifests, wayIn } from './builder-fixtures.ts'
import { roles } from './fixtures.ts'
import { ownBook } from './registers.mock.ts'

import { guestForm, shareOptions, type GuestPage, type Interest } from '../../server/studio/enrollment/guest.ts'
import { demoCustomer, host } from './guest-channel.ts'

const presets = new Map<string, { heading: string; courses: string[] }>()
const publicPages = new Map<string, { page: GuestPage; channel: BroadcastChannel }>()
const interests = new Map<string, Interest[]>()
function revoke(id: string) {
  publicPages.get(id)?.channel.close()
  publicPages.delete(id)
}
const firstSaves = new Map<string, string>() // the id a draft sent to the application it made
const apps = new Map<string, Omit<Saved, 'source'> & { source: AnyDraft }>()
const live = new Map<string, { revision: number; scope: Scope; source: AnyDraft; published_at: string | null; published_by: string | null }[]>()

// ?interrupt stops the first publication of each application half way, as a lost connection to the engine would.
const halted = new Map<string, { token: string; scope: Scope; source: AnyDraft; done?: boolean }>()
const pendingOf = (id: string) => { const p = halted.get(id); return p && !p.done ? p : null }

// The graph people use now, null for a draft and for the earlier enrollment applications.
export const inUse = (id: string) => { const found = live.get(id)?.find((r) => r.revision === apps.get(id)?.active); return found && isApp(found.source) ? found.source.graph : null }

export function studioMock(route: string, get: boolean, body: unknown, actor: string[], drop = false) {
  if (!actor.includes('quan-tri-quy-trinh')) throw apiError(403, { message: 'Bạn không có quyền quản trị.' })
  const input = (body ?? {}) as { id?: string; manifest?: unknown; revision?: number; source?: unknown; base?: number | null; scope?: Scope; target?: number; graph?: unknown; token?: string }
  if (route === '/admin/studio/preview') return portable(imported(input.manifest))
  if (route === '/admin/studio') {
    if (get) return [...apps.values()].map(({ id, revision, active, source }) => ({ id, revision, active, name: source.graph.process.name, kind: kindOf(source).name, pages: source.graph.process.workspace?.pages.length ?? 0, way: wayIn(source.graph),
      edited: !!live.get(id)?.length && !sameGraph(source.graph, live.get(id)![0].source.graph) }))
    const again = apps.get(firstSaves.get(input.id ?? '') ?? '')
    if (again) return again
    const id = crypto.randomUUID()
    if (input.id) firstSaves.set(input.id, id)
    const saved = { id, revision: 1, active: null, source: created(input) }
    apps.set(id, saved)
    return saved
  }
  const [, , , id, op] = route.split('/')
  const row = apps.get(id)
  if (!row) throw apiError(404, { message: 'Không tìm thấy ứng dụng.' })
  const kind = kindOf(row.source)
  if (isApp(row.source) && (op === 'guest' || op === 'suggest')) throw apiError(404, { message: 'Không tìm thấy ứng dụng.' })
  if (op === 'guest') {
    const previous = publicPages.get(id)?.page ?? null
    if (get) return { active: row.active, page: previous, preset: presets.get(id) }
    const data = input as { previous: string | null; page: unknown }
    if (!row.active || row.active !== input.base || row.revision !== input.revision || data.previous !== (previous?.id ?? null))
      throw apiError(409,null)
    const form = guestForm(data.page)
    if (!form && data.page !== null) throw apiError(400,null)
    const options = shareOptions((input as {access?:unknown}).access)
    if (!options) throw apiError(400,null)
    const { mode, minutes, recipient, password } = options
    const secret = mode === 'link' ? crypto.randomUUID() : mode === 'otp' ? String(crypto.getRandomValues(new Uint32Array(1))[0] % 90000000 + 10000000) : undefined
    revoke(id)
    const page = form && { ...form, id: crypto.randomUUID(), mode, recipient, expires: minutes ? new Date(Date.now()+minutes*60000).toISOString() : null }
    if (page && form) {
      presets.set(id, form)
      const inbox = interests.get(id) ?? []
      interests.set(id, inbox)
      publicPages.set(id, { page, channel: host(page, inbox, password ?? secret) })
    }
    return { active: row.active, page, secret }
  }
  if (get && op === 'export') return kind.portable(row.source)
  const history = live.get(id) ?? []
  if (get && op === 'releases') return {
    revision: row.revision, active: row.active, pending: pendingOf(id) && { token: pendingOf(id)!.token, scope: pendingOf(id)!.scope },
    releases: history.map(({ published_at, published_by, ...release }, i) => ({ ...kind.describe(release), published_at, published_by, so: history.length - i, khac: kind.differs(history[i + 1]?.source ?? null, release.source) })),
  }
  if (get) return row
  if (drop) {
    if (row.active !== null) throw apiError(409, { message: 'Bản này đã được đưa vào sử dụng nên không xóa được. Hãy chọn Ngừng nhận hồ sơ mới.' })
    apps.delete(id)
    return { ok: true }
  }
  if (row.revision !== input.revision) throw apiError(409, { message: 'Bản nháp đã thay đổi.' })
  const waiting = pendingOf(id)
  const activate = (source: AnyDraft, scope: Scope) => {
    revoke(id)
    row.active = row.revision
    live.set(id, [{ revision: row.revision, source: structuredClone(source), scope, published_at: new Date().toISOString(), published_by: 'Quản trị mẫu' }, ...history])
    return { active: row.revision, revision: row.revision }
  }
  if (op === 'recover' || op === 'cancel') {
    if (!waiting || waiting.token !== input.token) throw apiError(409, { message: 'Lần đưa vào sử dụng đã thay đổi.' })
    waiting.done = true
    return op === 'recover' ? activate(waiting.source, waiting.scope) : { revision: ++row.revision, active: row.active }
  }
  if (waiting && ['save', 'publish', 'rollback'].includes(op)) throw apiError(409, { message: 'Lần đưa vào sử dụng trước chưa hoàn tất.' })
  if (op === 'save') {
    row.source = kind.read(input.source)
    row.revision++
    return row
  }
  if (op === 'rollback') {
    if (input.base !== row.active || !history.some((r) => r.revision === input.target)) throw apiError(409, { message: 'Kiểm tra lại phiên bản.' })
    revoke(id)
    row.active = input.target!
    return { revision: ++row.revision, active: row.active }
  }
  const base = history.find((r) => r.revision === row.active)?.source ?? null
  if (op === 'suggest') return {proposal:{heading:'Chọn lớp học',button:'Xác nhận xếp lớp',
    classLabel:'Tên lớp học',sessionsLabel:'Số buổi mỗi tuần',afterSubmit:'tasks',
    explanation:'Đặt tên lớp trước số buổi. Sau khi xác nhận, quay lại danh sách việc.'},issues:[]}
  if (op === 'migration-preview') {
    const previous = history.find(r => r.revision === input.target)
    if (!previous || !base || row.active !== input.base) throw apiError(409,null)
    return kind.compare(previous.source, base, 'payment' in previous.source ? ['payment'] : [])
  }
  // Only the stored draft is reviewed, because that is what a publication releases.
  if (op === 'impact' && kind.name === 'app' && !same(kind.read(input.source), kind.read(row.source))) throw apiError(409, { message: 'Bản nháp đã thay đổi. Hãy tải lại.' })
  const { source, scope } = kind.select(op === 'impact' ? input.source : row.source, base, input.scope)
  const known = { id, roles: roles().map((r) => r.ma), roleList: roles(), actor, sources: SOURCES, book: ownBook(source.graph.process.workspace?.record?.register),
    plugins: new Map(pluginManifests.map((p) => [`plugin.${p.id}.v${Number(p.version.split('.')[0])}`, p])) }
  const result = kind.review(source, base, known)
  if (op === 'impact') return { ...result, active: row.active, scope, groups: kind.groups(source), cau: base && kind.changes(base, source, known) }
  if (op !== 'publish' || result.blocked) throw apiError(400, { message: 'Kiểm tra các mục còn thiếu.' })
  if (new URLSearchParams(location.search).has('interrupt') && !halted.has(id)) {
    halted.set(id, { token: crypto.randomUUID(), scope, source: structuredClone(source) })
    throw apiError(502, { message: 'Mất kết nối tới máy chạy quy trình.' })
  }
  return activate(source, scope)
}

// Use ?intake for a repeatable reception example, or publish a workflow in this mock session.
const sample = '00000000-0000-4000-8000-000000000036'
const directory = new Map<string, { id: string; name: string; phone: string }[]>()
export function receptionMock(route: string, get: boolean, body: unknown, actor: string[], demo: boolean) {
  if (get && (route === '/studio/mine' || route.startsWith('/studio/mine/'))) {
    const items = demo && actor.includes('ctsv') ? [{ id: sample, heading: 'Đăng ký khóa học', course: 'Màu nước', received: '2026-12-20T01:00:00Z', revision: 2, state: 'placed' }] : []
    if (route === '/studio/mine') return {account: demo || [...apps.values()].some((a) => a.active && !isApp(a.source)) ? demoCustomer : null, items}
    const entry = items.find(row => row.id === route.split('/')[3])
    if (!entry) throw apiError(404,null)
    return entry
  }
  const forms = [...apps.values()].flatMap(({ id, active }) => {
    const release = live.get(id)?.find(item => item.revision === active)
    if (!release || isApp(release.source) || !release.source.graph.process.starters?.some(role => actor.includes(role))) return []
    const manifest = portable(enrollmentOnly(release.source))
    const { title, phone, fee } = manifest.labels
    return [{ id, revision: release.revision, name: manifest.workflow.label, labels: { title, phone, fee } }]
  })
  if (demo && actor.includes('ctsv')) {
    const { title, phone, fee } = example().labels
    forms.push({ id: sample, revision: 2, name: 'Ghi danh học viên', labels: { title, phone, fee } })
    if (!directory.has(sample)) directory.set(sample, [
      { id: '1a233456', name: 'Nguyễn An', phone: '0900000000' },
      { id: '2d345678', name: 'Nguyễn Bình', phone: '0900000000' },
    ])
  }
  if (get && route === '/studio') return forms
  const [, , id, op] = route.split('/')
  const form = forms.find(row => row.id === id)
  if (!form || get || !['students', 'enroll', 'interests', 'dismiss'].includes(op)) throw apiError(404, { message: 'Không tìm thấy biểu mẫu.' })
  const data = body as { revision: number; interest?: string; phone: string; name: string; student: string | null; create: boolean }
  if (data.revision !== form.revision) throw apiError(409, { code: 'intake-changed' })
  const inbox = interests.get(id) ?? []
  if (op === 'interests') return inbox.slice(0, 50)
  const index = inbox.findIndex(item => item.id === data.interest)
  if (op === 'dismiss' || data.interest) {
    if (index < 0) throw apiError(409, { message: 'Yêu cầu đã thay đổi.' })
    if (op === 'dismiss') { inbox.splice(index,1); return { dismissed: true } }
  }
  const phone = data.phone.replace(/[ .-]/g, '')
  if (!/^\+?[0-9]{8,15}$/.test(phone)) throw apiError(400, { message: 'Kiểm tra lại số điện thoại.' })
  const students = directory.get(id) ?? []
  const matches = students.filter(row => row.phone === phone)
  if (op === 'students') return matches.map(({ id, name }) => ({ id, name }))
  if (data.student ? !matches.some(row => row.id === data.student && row.name === data.name) : matches.length && !data.create)
    throw apiError(409, { message: 'Chọn học viên hoặc thêm học viên khác.' })
  if (data.interest) {
    if (inbox[index].phone !== phone) throw apiError(409, null)
    inbox.splice(index, 1)
  }
  if (!data.student) directory.set(id, [...students, { id: crypto.randomUUID(), name: data.name, phone }])
  return { state: 'created' }
}
