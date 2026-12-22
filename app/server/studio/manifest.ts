// SPDX-License-Identifier: Apache-2.0
// The portable subset has no local roles, credentials, samples or engine identifiers.
// Imported by the Hub worker, Canvas and the API. Keep it independent of Node.
export const FORMAT = 'placetflow-application/1'
export const FILE = 'application.json'
export const WORKFLOW = 'enrollment'
export const REGISTER = 'enrollments'
export const STEP = 'placement'
export const ACTION = 'task.complete'
export const intakeFields = ['title', 'phone', 'fee'] as const
export const placementContext = ['title', 'phone'] as const
export const fields = ['lop', 'soBuoi'] as const
export const fieldTypes = { title: 'string', phone: 'string', fee: 'long', lop: 'string', soBuoi: 'long' } as const
export type SourceField = keyof typeof fieldTypes
export type FieldId = typeof fields[number]
export type NoteBlock = { section: 'context' | 'form'; text: string; style: 'plain' | 'accent' }
export const palettes = ['blue','teal','indigo'] as const
export type Palette = typeof palettes[number]
export type PageLayout = { palette?: Palette; columns: 1 | 2; density: 'normal' | 'compact'; notes: NoteBlock[] }
export const destinations = ['tasks','workbench','catalog'] as const
export type Destination = typeof destinations[number]
export const isDestination = (v: unknown): v is Destination => destinations.some(d => d === v)
export type StepPage = {
  afterSubmit?: Destination
  layout?: PageLayout
  id: 'placementPage'
  step: typeof STEP
  context: string
  heading: string
  order: FieldId[]
  mobileOrder?: FieldId[]
  action: typeof ACTION
  button: string
  captions?: Partial<Record<FieldId, string>>
}
export type Requirement = { id: string; version: string }
export type PaymentPage = { parallel?:true; child?: true; step: 'payment'; action: typeof ACTION; before: typeof STEP; heading: string; button: string }
export type TaskPage = StepPage | ((PaymentPage | { step:'reviewOne'|'reviewTwo'; heading:string;button:string;action:typeof ACTION }) & { context: string; order?: never; layout?: never; afterSubmit?: never; captions?: never; mobileOrder?: never })
export function validPayment(v: unknown): v is PaymentPage {
  const nested = v != null && typeof v === 'object' && Object.hasOwn(v,'child')
  const parallel = nested && Object.hasOwn(v,'parallel')
  return exact(v, 'step action before heading button' + (nested ? ' child' : '') + (parallel ? ' parallel' : '')) && (!parallel || v.parallel === true) && (!nested || v.child === true) && v.step === 'payment' && v.action === ACTION &&
    v.before === STEP && isLabel(v.heading) && isLabel(v.button) && v.button.length <= 32
}
export type Manifest = {
  payment?: PaymentPage
  format: typeof FORMAT
  id: string
  version: string
  workflow: { id: typeof WORKFLOW; label: string; register: typeof REGISTER; page: StepPage['id']; step: typeof STEP; labelStep: string }
  register: { id: typeof REGISTER; type: 'student-enrollment/1' }
  page: StepPage
  labels: Record<SourceField, string>
  requirements: Requirement[]
}

export function defaultPage(): StepPage {
  return { id: 'placementPage', step: STEP, context: 'Thông tin học viên', heading: 'Xếp lớp', order: [...fields], action: ACTION, button: 'Hoàn thành' }
}

// All operations in this first register template are built-ins. No worker installation is implicit.
export function requirementsFor(page: StepPage, payment?: PaymentPage): Requirement[] {
  const operations = ['register.enroll', ...page.order.map(() => 'form.field'), page.action]
  if (payment?.parallel) operations.push('workflow.parallel')
  if (payment?.child) operations.push('workflow.call')
  return [...new Set(operations)].sort().map((id) => ({ id, version: '1.0.0' }))
}
export const isLabel = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= 96 && !!s.trim() && /^[\p{L}\p{M}\p{N} .(),–'/-]+$/u.test(s) && !/\d{7}|www\.|\/\//i.test(s)
const exact = (v: unknown, keys: string): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(' ') === keys.split(' ').sort().join(' ') &&
  keys.split(' ').every((key) => Object.hasOwn(v, key))

export const validOrder = (items: unknown): items is FieldId[] =>
  Array.isArray(items) && items.length === fields.length && fields.every((id) => items.includes(id))

export function validLayout(v: unknown): v is PageLayout {
  const themed = !!v && typeof v === 'object' && Object.hasOwn(v,'palette')
  return exact(v, 'columns density notes'+(themed?' palette':'')) && (!themed || palettes.some(p => p === v.palette)) && (v.columns === 1 || v.columns === 2)
    && (v.density === 'normal' || v.density === 'compact') && Array.isArray(v.notes) && v.notes.length <= 4
    && v.notes.every(n => exact(n, 'section text style') && (n.section === 'context' || n.section === 'form')
      && (n.style === 'plain' || n.style === 'accent') && isLabel(n.text))
}

export function pageProblem(v: unknown): string | null {
  const event = v != null && typeof v === 'object' && Object.hasOwn(v, 'afterSubmit')
  const styled = v != null && typeof v === 'object' && Object.hasOwn(v, 'layout')
  const custom = v != null && typeof v === 'object' && Object.hasOwn(v, 'captions')
  const mobile = v != null && typeof v === 'object' && Object.hasOwn(v, 'mobileOrder')
  if (!exact(v, 'id step context heading order action button' + (custom ? ' captions' : '') + (mobile ? ' mobileOrder' : '') + (styled ? ' layout' : '') + (event ? ' afterSubmit' : '')) || v.id !== 'placementPage' || v.step !== STEP)
    return 'Trang không liên kết đúng bước xếp lớp.'
  if (event && !isDestination(v.afterSubmit)) return 'Chọn lại trang đích sau khi hoàn thành.'
  if (styled && !validLayout(v.layout)) return 'Kiểm tra bố cục và nội dung hướng dẫn. Mỗi khối cần từ 1 đến 96 ký tự hợp lệ.'
  if (v.action !== ACTION) return 'Thao tác chưa được hỗ trợ. Hãy chọn Hoàn thành trước khi xuất bản.'
  if (![v.context, v.heading, v.button].every(isLabel)) return 'Đặt tên cho hai phần và nút hoàn thành, tối đa 96 ký tự.'
  if (custom && (!v.captions || typeof v.captions !== 'object' || Array.isArray(v.captions)
      || Object.entries(v.captions).some(([id, text]) => !fields.some((f) => f === id) || !isLabel(text))))
    return 'Chỉ đặt nhãn riêng cho hai mục xếp lớp, tối đa 96 ký tự.'
  if (mobile && !validOrder(v.mobileOrder))
    return 'Chọn đủ hai mục cho điện thoại, mỗi mục một lần.'
  if (!validOrder(v.order))
    return 'Trang phải có đủ hai trường xếp lớp, mỗi trường một lần.'
  return null
}

export function manifestProblem(v: unknown): string | null {
  const hasPayment = v != null && typeof v === 'object' && Object.hasOwn(v, 'payment')
  if (!exact(v, 'format id version workflow register page labels requirements' + (hasPayment ? ' payment' : '')) || (hasPayment && !validPayment(v.payment)) || v.format !== FORMAT ||
      typeof v.id !== 'string' || !/^[a-z][a-z0-9-]{2,39}$/.test(v.id) ||
      typeof v.version !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v.version)) return 'Mã gói, cấu trúc hoặc phiên bản ứng dụng không hợp lệ.'
  const w = v.workflow
  if (!exact(w, 'id label register page step labelStep') || w.id !== WORKFLOW || !isLabel(w.label) || !isLabel(w.labelStep) ||
      w.page !== 'placementPage' || w.step !== STEP || w.register !== REGISTER ||
      !exact(v.register, 'id type') || v.register.id !== REGISTER || v.register.type !== 'student-enrollment/1')
    return 'Liên kết giữa luồng, sổ và trang không hợp lệ.'
  if (!exact(v.labels, 'title phone fee lop soBuoi') || !Object.values(v.labels).every(isLabel)) return 'Kiểm tra nhãn trường và xóa thông tin riêng.'
  const problem = pageProblem(v.page)
  if (problem) return problem
  const needs = requirementsFor(v.page as StepPage,v.payment as PaymentPage | undefined)
  const list = v.requirements
  if (!Array.isArray(list) || list.length !== needs.length || !needs.every((need) =>
    list.some((item) => exact(item, 'id version') && item.id === need.id && item.version === need.version)))
    return 'Thiếu thành phần hoặc phiên bản không tương thích. Cần ' + needs.map((r) => r.id + ' ' + r.version).join(', ')
  return null
}

export function example(): Manifest {
  const page = defaultPage()
  return { format: FORMAT, id: 'ghi-danh', version: '1.0.0', workflow: {
    id: WORKFLOW, label: 'Ghi danh học viên', register: REGISTER, page: page.id, step: STEP, labelStep: 'Xếp lớp',
  }, register: { id: REGISTER, type: 'student-enrollment/1' }, page,
    labels: { title: 'Học viên', phone: 'Điện thoại', fee: 'Học phí', lop: 'Tên lớp', soBuoi: 'Số buổi mỗi tuần' },
    requirements: requirementsFor(page) }
}
