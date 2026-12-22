// SPDX-License-Identifier: Apache-2.0
// Disposable workspace per mock page load. The actual review and validation stay shared.
import { imported, portable, readDraft, type Draft, type Saved } from '../../server/studio/application.ts'
import { audience, describeRelease, selection, type Scope } from '../../server/studio/selection.ts'
import { example } from '../../server/studio/manifest.ts'
import { migrationPreview } from '../../server/studio/migration.ts'
import { review } from '../../server/studio/impact.ts'
import { apiError } from '../src/core/api-error.ts'
import { roles } from './fixtures.ts'

import { guestForm, shareOptions, type GuestPage, type Interest } from '../../server/studio/guest.ts'
import { demoCustomer, host } from './guest-channel.ts'

const presets = new Map<string, { heading: string; courses: string[] }>()
const publicPages = new Map<string, { page: GuestPage; channel: BroadcastChannel }>()
const interests = new Map<string, Interest[]>()
function revoke(id: string) {
  publicPages.get(id)?.channel.close()
  publicPages.delete(id)
}
const apps = new Map<string, Saved>()
const live = new Map<string, { revision: number; scope: Scope; source: Draft }[]>()

export function studioMock(route: string, get: boolean, body: unknown, actor: string[]) {
  if (!actor.includes('quan-tri-quy-trinh')) throw apiError(403, { message: 'Bạn không có quyền quản trị.' })
  const input = (body ?? {}) as { manifest?: unknown; revision?: number; source?: unknown; base?: number | null; scope?: Scope; target?: number }
  if (route === '/admin/studio/preview') return portable(imported(input.manifest))
  if (route === '/admin/studio') {
    if (get) return [...apps.values()].map(({ id, revision, active, source }) => ({ id, revision, active, name: source.graph.process.name }))
    const id = crypto.randomUUID()
    const saved = { id, revision: 1, active: null, source: imported(input.manifest ?? example()) }
    apps.set(id, saved)
    return saved
  }
  const [, , , id, op] = route.split('/')
  const row = apps.get(id)
  if (!row) throw apiError(404, { message: 'Không tìm thấy ứng dụng.' })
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
  if (get && op === 'export') return portable(row.source)
  const history = live.get(id) ?? []
  if (get && op === 'releases') return {
    revision: row.revision, active: row.active, pending: null,
    releases: history.map(describeRelease),
  }
  if (get) return row
  if (row.revision !== input.revision) throw apiError(409, { message: 'Bản nháp đã thay đổi.' })
  if (op === 'save') {
    row.source = readDraft(input.source)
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
    return migrationPreview(previous.source, base, previous.source.payment ? ['payment'] : [])
  }
  const { source, scope } = selection(op === 'impact' ? input.source : row.source, base, input.scope)
  const result = review(source, base ?? imported(example()), roles().map((r) => r.ma), actor)
  if (op === 'impact') return { ...result, active: row.active, scope, groups: audience(source.graph) }
  if (op !== 'publish' || result.blocked) throw apiError(400, { message: 'Kiểm tra các mục còn thiếu.' })
  revoke(id)
  row.active = row.revision
  live.set(id, [{ revision: row.revision, source: structuredClone(source), scope }, ...history])
  return { active: row.revision }
}

// Use ?intake for a repeatable reception example, or publish a workflow in this mock session.
const sample = '00000000-0000-4000-8000-000000000036'
const directory = new Map<string, { id: string; name: string; phone: string }[]>()
export function receptionMock(route: string, get: boolean, body: unknown, actor: string[], demo: boolean) {
  if (get && (route === '/studio/mine' || route.startsWith('/studio/mine/'))) {
    const items = demo && actor.includes('ctsv') ? [{ id: sample, heading: 'Đăng ký khóa học', course: 'Màu nước', received: '2026-12-20T01:00:00Z', revision: 2, state: 'placed' }] : []
    if (route === '/studio/mine') return {account: demoCustomer, items}
    const entry = items.find(row => row.id === route.split('/')[3])
    if (!entry) throw apiError(404,null)
    return entry
  }
  const forms = [...apps.values()].flatMap(({ id, active }) => {
    const release = live.get(id)?.find(item => item.revision === active)
    if (!release || !release.source.graph.process.starters?.some(role => actor.includes(role))) return []
    const manifest = portable(release.source)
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
