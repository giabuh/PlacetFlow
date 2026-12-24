// SPDX-License-Identifier: Apache-2.0
// Build this per draft. Stable IDs, never translated words or array positions, connect the two pages.
import type { StaffNode } from '../../canvas/types.ts'
import { checkGraphShape } from '../../canvas/shape.ts'
import { HttpError } from '../../errors.ts'
import { compile, type Draft } from './application.ts'
import { cashier } from './payment.ts'
import { validPayment, ACTION, STEP, defaultPage, fields, fieldTypes, intakeFields, placementContext, pageProblem, validOrder, type FieldId, type SourceField, type StepPage } from './manifest.ts'
import { isDestination, isLabel, validLayout } from '../presentation.ts'

type Audience = 'accounting' | 'intake' | 'placement' | 'management'
export type Target = 'reviewOne' | 'payment-links' | 'graph' | 'context' | 'heading' | 'button' | 'reorder' | 'manager' | 'starter' | 'accountant' | 'handler' | 'local' |
  'afterSubmit' | 'layout' | 'mobile' | 'slug' | 'version' | `field-${SourceField}` | `caption-${FieldId}`
export type Finding = {
  level: 'block' | 'warning' | 'automatic' | 'preserved'
  audience: Audience
  target: Target
  message: string
}
export type Impact = { findings: Finding[]; blocked: boolean }
type Binding = {
  audience: Audience
  target: Target
  operation: 'register.enroll' | 'form.field' | typeof ACTION
  type: 'string' | 'long' | 'action' | 'step'
}
const all = [...intakeFields, ...fields]
const fieldKey = (id: SourceField) => (id === 'lop' || id === 'soBuoi' ? STEP : 'start') + '.' + id

export function dependencies(page: StepPage) {
  const index = new Map<string, Binding[]>()
  function add(source: string, binding: Binding) {
    const refs = index.get(source) ?? []
    refs.push(binding)
    index.set(source, refs)
  }
  for (const id of intakeFields) {
    add(fieldKey(id), { audience: 'intake', target: `field-${id}`, operation: 'register.enroll', type: fieldTypes[id] })
    if (placementContext.some((field) => field === id)) add(fieldKey(id), { audience: 'placement', target: `field-${id}`, operation: 'form.field', type: fieldTypes[id] })
  }
  for (const id of page.order) add(fieldKey(id), { audience: 'placement', target: `caption-${id}`, operation: 'form.field', type: fieldTypes[id] })
  add(page.step, { audience: 'placement', target: 'heading', operation: 'form.field', type: 'step' })
  add(page.step, { audience: 'placement', target: 'button', operation: page.action, type: 'action' })
  return index
}

export function sourceFields(graph: Draft['graph']) {
  return graph.nodes.flatMap((n) => (n.kind === 'start' && n.id === 'start') || (n.kind === 'staff' && n.id === STEP)
    ? n.props.fields.map((f) => ({ ...f, source: n.id + '.' + f.id })) : [])
}

export function review(input: unknown, base: Draft, roles: readonly string[], actor: readonly string[]): Impact {
  const draft = input as Draft
  const shape = checkGraphShape(draft?.graph)
  if (!shape.ok) throw new HttpError(400, shape.findings[0]?.message ?? 'Các bước còn chỗ chưa đúng, hãy mở mục Các bước để sửa.')
  const { page, graph } = draft
  const findings: Finding[] = []
  const note = (level: Finding['level'], audience: Audience, target: Target, message: string) =>
    findings.push({ level, audience, target, message })
  const finish = () => ({ findings, blocked: findings.some((f) => f.level === 'block') })
  const problem = pageProblem(page)
  if (problem) {
    const invalidCaption = fields.find((id) => page?.captions && Object.hasOwn(page.captions, id) && !isLabel(page.captions[id]))
    const target = page && Object.hasOwn(page, 'afterSubmit') && !isDestination(page.afterSubmit) ? 'afterSubmit'
      : page && Object.hasOwn(page, 'layout') && !validLayout(page.layout) ? 'layout'
      : page?.action !== ACTION ? 'button' : !isLabel(page.context) ? 'context' : !isLabel(page.heading)
      ? 'heading' : !isLabel(page.button) ? 'button' : invalidCaption ? `caption-${invalidCaption}` as const : Object.hasOwn(page, 'mobileOrder') && !validOrder(page.mobileOrder) ? 'mobile' : 'reorder'
    note('block', 'placement', target, problem)
    return finish()
  }
  const isStep = (n: Draft['graph']['nodes'][number]): n is StaffNode => n.kind === 'staff' && n.id === STEP
  const step = graph.nodes.find(isStep)
  const prior = base.graph.nodes.find(isStep)
  const refs = dependencies(page)
  for (const ref of refs.get(STEP)!) {
    if (!step) note('block', ref.audience, 'graph', ref.type === 'step' ? 'Trang mất bước xếp lớp.' : 'Nút hoàn thành mất bước cần xử lý.')
    else if (ref.type === 'action' && (step.props.groupFrom || step.props.dispatch))
      note('block', ref.audience, 'graph', 'Bước xếp lớp cần một nhóm cố định để hoàn thành.')
  }
  const previous = new Map(sourceFields(base.graph).map((f) => [f.source, f]))
  const next = sourceFields(graph)
  for (const id of all) {
    const key = fieldKey(id)
    const before = previous.get(key)
    const matches = next.filter((field) => field.source === key)
    const field = matches[0]
    const caption = id === 'lop' || id === 'soBuoi' ? page.captions?.[id] : undefined
    const oldCaption = id === 'lop' || id === 'soBuoi' ? base.page.captions?.[id] : undefined
    for (const ref of refs.get(key)!) {
      const label = before?.name || id
      const target: Target = `field-${id}`
      if (!field || matches.length !== 1 || field.type !== ref.type || !field.required || field.personal || field.hint || field.meaning) {
        note('block', ref.audience, target, !field ? `Thiếu mục “${label}”.` : `“${label}” cần giữ kiểu ${ref.type === 'long' ? 'số nguyên' : 'chữ'}, bắt buộc và cấu hình gốc.`)
      } else if (!isLabel(field.name)) note('block', ref.audience, target, `Kiểm tra lại nhãn “${label}”.`)
      else if (caption) {
        if (caption !== oldCaption || before?.name !== field.name)
          note('preserved', ref.audience, ref.target, `Dùng nhãn riêng “${caption}” cho mục “${field.name}”.`)
      } else if (before?.name !== field.name || oldCaption) {
        note('automatic', ref.audience, target, `“${oldCaption || label}” → “${field.name}”.`)
      }
    }
  }
  for (const f of next) if (!refs.has(f.source)) note('block', f.source.startsWith('start.') ? 'intake' : 'placement', 'graph', `Mục “${f.name}” chưa có vị trí trên trang.`)
  if (graph.process.name !== base.graph.process.name) note('automatic', 'intake', 'graph', `Tên hiển thị đổi thành “${graph.process.name}”.`)
  if (step && step.name !== prior?.name) note('automatic', 'placement', 'graph', `Tên bước đổi thành “${step.name}”.`)
  const defaults = defaultPage()
  for (const key of ['context', 'heading', 'button'] as const) {
    if (page[key] !== base.page[key] || page[key] !== defaults[key]) {
      note('preserved', 'placement', key, `${key === 'button' ? 'Nút' : 'Tiêu đề'} trên trang dùng “${page[key]}”.`)
    }
  }
  if (page.afterSubmit !== base.page.afterSubmit) {
    const names = { tasks: 'danh sách việc', workbench: 'việc của quy trình này', catalog: 'danh mục' }
    note('automatic','placement','afterSubmit','Sau khi lưu thành công, trở về ' + (page.afterSubmit ? names[page.afterSubmit] : 'nơi đã mở việc') + '.')
  }
  if (page.order.join() !== base.page.order.join() || page.order.join() !== fields.join())
    note('preserved', 'placement', 'reorder', 'Giữ thứ tự các mục đã chọn trên trang.')
  if (JSON.stringify(page.layout) !== JSON.stringify(base.page.layout))
    note('preserved', 'placement', 'layout', page.layout
      ? `Bố cục mới có ${page.layout.columns} cột trên máy tính và ${page.layout.notes.length} khối hướng dẫn. Điện thoại luôn xếp một cột.`
      : 'Dùng lại bố cục mặc định của trang xếp lớp.')
  const first = page.mobileOrder?.[0]
  if (page.mobileOrder?.join() !== base.page.mobileOrder?.join())
    note('automatic', 'placement', 'mobile', first
      ? 'Điện thoại hiển thị trước mục “' + (page.captions?.[first] || next.find((f) => f.id === first)?.name || first) + '”.'
      : 'Điện thoại dùng lại thứ tự chung.')
  function assignment(target: 'manager' | 'starter' | 'accountant' | 'handler', audience: Audience, name: string, groups?: string[] | null, old?: string[] | null) {
    if (groups?.length !== 1 || !roles.includes(groups[0])) note('block', audience, target, `Chọn một nhóm ${name} trong tổ chức.`)
    else if (target === 'manager' && !actor.includes(groups[0])) note('block', audience, target, 'Bạn phải thuộc nhóm quản lý đã chọn.')
    else if (old?.length && old.join() !== groups.join()) note('warning', audience, target, `Nhóm ${name} đổi từ “${old.join(', ')}” sang “${groups[0]}” cho lần ghi danh mới.`)
    else if (!old?.length) note('automatic', audience, target, `Giao quyền ${name} cho nhóm “${groups[0]}”.`)
  }
  assignment('manager', 'management', 'quản lý', graph.process.managers, base.graph.process.managers)
  assignment('starter', 'intake', 'ghi danh', graph.process.starters, base.graph.process.starters)
  if (step) assignment('handler', 'placement', 'xếp lớp', step.props.groups, prior?.props.groups)
  const payment = cashier(graph)
  if (draft.payment && !payment) {
    note('block', 'accounting', 'payment-links', 'Bước thu học phí đã bị xóa. Gỡ liên kết của trang hoặc thêm lại bước này.')
    note('block', 'accounting', 'payment-links', 'Nút xác nhận thu tiền vẫn trỏ đến bước đã xóa.')
    note('block', 'placement', 'payment-links', 'Xếp lớp vẫn đang chờ xác nhận thu học phí.')
  } else if (payment && !validPayment(draft.payment)) {
    note('block', 'accounting', 'payment-links', 'Liên kết lại trang thu học phí và nút xác nhận.')
  } else if (payment) {
    assignment('accountant', 'accounting', 'thu học phí', payment.props.groups, cashier(base.graph)?.props.groups)
    if (draft.payment?.parallel) {
      if (!Array.isArray(draft.reviewers) || draft.reviewers.length !== 2 || !draft.reviewers.every(g => roles.includes(g)) || draft.reviewers[0] === draft.reviewers[1])
        note('block','management','reviewOne','Chọn hai nhóm xét duyệt khác nhau trong tổ chức.')
      else note('automatic','management','accountant','Hai nhóm xét duyệt cùng lúc. Chỉ thu học phí khi cả hai đồng ý.')
    } else if (base.payment?.parallel) note('warning','management','accountant','Lượt mới sẽ bỏ qua hai bước xét duyệt.')
    if (draft.payment?.child !== base.payment?.child) note('warning','accounting','accountant',draft.payment?.child
      ? 'Đóng gói thu học phí và xếp lớp trong cùng một bản. Số phiếu thu chỉ lưu trong quy trình con.'
      : 'Các bước thu học phí và xếp lớp sẽ chạy trực tiếp trong quy trình chính.')
    if (!base.payment) note('automatic', 'placement', 'accountant', 'Chỉ xếp lớp sau khi có số phiếu thu.')
  } else if (base.payment) {
    note('warning', 'placement', 'accountant', 'Hồ sơ mới sẽ đi thẳng đến xếp lớp. Hồ sơ cũ vẫn theo bản đã dùng.')
  }
  if (draft.connection !== 'local') note('block', 'intake', 'local', 'Chọn sổ học viên nội bộ.')
  if (typeof draft.slug !== 'string' || !/^[a-z][a-z0-9-]{2,39}$/.test(draft.slug)) note('block', 'management', 'slug', 'Kiểm tra mã gói.')
  if (typeof draft.version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(draft.version)) note('block', 'management', 'version', 'Kiểm tra phiên bản gói.')
  if (!findings.some((f) => f.level === 'block')) {
    try { compile(draft, 'pfapp-0000000000000000') } catch (err) {
      if (!(err instanceof HttpError)) throw err
      note('block', 'management', 'graph', err.message)
    }
  }
  return finish()
}
