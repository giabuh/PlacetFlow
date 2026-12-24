// SPDX-License-Identifier: Apache-2.0
// The decision of a review step as buttons (D48): the choices are those of the process's own form, each with the texts that go with it.
import { t, T } from '../../core/terms.ts'
import type { ButtonVariant } from '../../ui/UiButton.vue'
import type { FormFieldView } from './Fields.vue'
import type { Lead } from './review-points.ts'

export type Choice = { id: string; name: string; kind: 'approve' | 'ask' | 'refuse' | 'other' }
const KIND: Record<string, Choice['kind']> = { duyet: 'approve', 'dong-y': 'approve', 'ap-dung': 'approve', 'bo-sung': 'ask', 'tu-choi': 'refuse', 'khong-phai': 'refuse' }

export const decisionField = (form: FormFieldView[]): FormFieldView | undefined => form.find((f) => f.id === 'decision' && f.writable)
export const choicesOf = (form: FormFieldView[]): Choice[] => (decisionField(form)?.enumValues ?? []).map(({ id, name }) => ({ id, name: name || id, kind: KIND[id] ?? 'other' }))

export type BarButton = { choice: Choice; variant: ButtonVariant }
// Up to three choices are buttons, the refusal first and the main one last. Of more, the first two; the rest is behind "Quyết định khác".
// lead: 'ask' when the case had better go back, 'none' when it must be read closely first: then no button invites. The order stays, for the
// hand that knows it.
export function barOf(choices: Choice[], lead: Lead = 'approve'): { buttons: BarButton[]; more: Choice[] } {
  const some = choices.length > 3 ? choices.slice(0, 2) : choices
  const yes = some.find((c) => c.kind === 'approve') ?? some[0]
  const main = lead === 'approve' ? yes : lead === 'ask' ? some.find((c) => c.kind === 'ask') : undefined
  const place = (c: Choice) => (c === yes ? 2 : c.kind === 'refuse' ? 0 : 1)
  return {
    buttons: [...some].sort((a, b) => place(a) - place(b)).map((choice) => ({ choice, variant: choice === main ? 'primary' : choice.kind === 'refuse' && some.length > 1 ? 'quiet-danger' : 'secondary' })),
    more: choices.length > 3 ? choices.slice(2) : [],
  }
}

// Fields that belong to a decision and not to the page.
const TEXTS = ['comment', 'yKien', 'lyDo']
const PICKS = ['ungVien', 'giaTriDung']
const OWN = new Set(['decision', 'exceptionNote', ...TEXTS, ...PICKS])
// confirmation: a step of the data confirmations, which has no sender and names its texts itself (server/ekg/lien-thong.ts check).
export const pageFields = (form: FormFieldView[]): FormFieldView[] => form.filter((f) => f.writable && !OWN.has(f.id))

export function fieldsOf(form: FormFieldView[], choice: Choice, { failed, confirmation }: { failed: boolean; confirmation: boolean }): FormFieldView[] {
  const of = (id: string, more: Partial<FormFieldView>): FormFieldView[] => form.filter((f) => f.id === id && f.writable).map((f) => ({ ...f, ...more }))
  if (confirmation) {
    return [
      ...(choice.id === 'tu-choi' ? of('lyDo', { name: 'Lý do không đồng ý', required: true }) : choice.id === 'chap-nhan' ? of('lyDo', { name: 'Vì sao giá trị của phòng bạn là đúng?', required: true }) : []),
      ...(choice.id === 'tra-lai' ? of('yKien', { name: 'Lý do trả lại', required: true }) : of('yKien', { name: 'Ý kiến (không bắt buộc)' })),
    ]
  }
  const read = `${T('nguoiGui')} sẽ đọc ${choice.kind === 'ask' ? 'câu này' : 'lý do này'}.`
  return [
    // Only a case that failed its rules needs a word on why it is approved all the same.
    ...(failed && choice.kind === 'approve' ? of('exceptionNote', { name: 'Vì sao vẫn duyệt?', required: true, hint: `${T('hoSo')} không đạt quy tắc của ${t('quyTrinh')}. Lý do được lưu cùng quyết định.` }) : []),
    ...(choice.kind === 'ask' ? of('comment', { name: `Bạn cần ${t('nguoiGui')} bổ sung gì?`, required: true, hint: read })
      : choice.kind === 'refuse' ? of('comment', { name: 'Lý do từ chối', required: true, hint: read })
        : form.filter((f) => f.id === 'comment' && f.writable).map((f) => ({ ...f, name: f.required ? 'Ý kiến' : 'Ý kiến (không bắt buộc)' }))),
  ]
}

// What has to be chosen on the page before this decision can be sent; '' when nothing is missing.
export function missingPick(choice: Choice, proposal: { loai?: string; master?: unknown } | null, values: Record<string, unknown>): string {
  if (proposal?.loai === 'gop' && choice.id === 'dong-y' && !values.ungVien) return 'Hãy chọn đúng nhà cung cấp trước.'
  if (proposal?.loai === 'xung-dot' && choice.id === 'da-sua' && !proposal.master && !values.giaTriDung) return 'Hãy chọn giá trị đúng trước.'
  return ''
}

export const sendWord = (choice: Choice): string => (choice.kind === 'ask' ? 'Gửi yêu cầu' : choice.name)
// What is said once it is done: the verb, the name of the case, and what follows for its sender. Where it goes next is in DoneNote.vue.
export function saidDone(choice: Choice, title: string): { text: string; detail: string } {
  const it = `“${title}”`
  if (choice.id === 'duyet') return { text: `Đã duyệt ${it}`, detail: `${T('nguoiGui')} thấy điều này ở ${T('deNghi')} của tôi.` }
  if (choice.id === 'tu-choi') return { text: `Đã từ chối ${it}`, detail: `${T('nguoiGui')} đọc được lý do của bạn ở ${T('deNghi')} của tôi.` }
  if (choice.kind === 'ask') return { text: `Đã gửi yêu cầu bổ sung ${it}`, detail: `${T('nguoiGui')} sẽ nhận được câu hỏi của bạn.` }
  return { text: `Đã ghi “${choice.name}” cho ${it}`, detail: '' }
}
