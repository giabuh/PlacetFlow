// SPDX-License-Identifier: Apache-2.0
// The words of the public page that checks a paper: one sentence per state that says what to do, the facts to compare with the
// paper in hand, and what a compared file means. The page knows the ledger, never who tampered with what: no sentence accuses.
// The words are fixed here on purpose: whoever reads this page does not know the organization's own words. Only what names a line of the
// paper says it as the paper does.
import type { VerifyDocumentResponse } from '../../../../server/documents/types.ts'
import { date, dateTime } from '../../core/format.ts'
import { t } from '../../core/terms.ts'
import { BAD_ANCHOR, shownAnchor, type AnchorMemory } from './anchor-memory.ts'
import { docCode } from './thu-hoi.ts'

export type VerifyDoc = VerifyDocumentResponse & {
  template?: string
  template_label?: string | null
  number_label?: string | null
  holder_name?: string | null
  name_short?: string | null
  student_tail?: string | null
  doc_type_label?: string
  org_name?: string | null
  issued_at?: string | null
  expires_at?: string | null
  revoked_at?: string | null
  revoke_kind?: string | null
  replaced_by?: string | null
  replaces?: string | null
  pdf_sha256?: string | null
  source_sha256?: string | null
  moc_khop?: boolean
  nho_khop?: boolean
  khong_khop?: string[]
}
export type PaperState = { tone: 'good' | 'wait' | 'bad'; icon: string; title: string; text: string }
export type Fact = { label: string; value: string; note?: string; href?: string }

// `moc`: the anchor of the address when it has exactly one.
export function stateOf(doc: VerifyDoc, moc: string | null): PaperState {
  const issuer = doc.org_name || 'Đơn vị cấp'
  if (doc.status === 'hop-le') return { tone: 'good', icon: 'circle-check', title: 'Còn hiệu lực', text: `${issuer} đã cấp văn bản này và nó còn hiệu lực. Hãy so từng dòng dưới đây với tờ giấy bạn đang cầm: phải giống nhau.` }
  if (doc.status === 'het-han') return { tone: 'wait', icon: 'clock', title: 'Hết hạn', text: `${issuer} có cấp văn bản này, nhưng nó đã hết hạn từ ${date(doc.expires_at)}. Hãy yêu cầu bản mới.` }
  if (doc.status === 'da-thu-hoi') return { tone: 'bad', icon: 'circle-alert', title: 'Đã thu hồi', text: `${issuer} đã thu hồi văn bản này ngày ${date(doc.revoked_at)}. ${doc.replaced_by ? 'Đừng dùng tờ giấy này nữa, hãy dùng bản thay thế.' : 'Đừng dùng tờ giấy này nữa.'}` }
  if (doc.status === 'khong-ton-tai') return { tone: 'wait', icon: 'circle-help', title: 'Không tìm thấy', text: 'Trong sổ không có văn bản nào mang mã này. Hãy so lại mã dưới đây với tờ giấy, sửa chỗ sai rồi kiểm tra lại. Nếu mã đúng, hãy hỏi đơn vị ghi trên giấy trước khi chấp nhận.' }
  // A QR read badly or an address copied in part says nothing about the paper.
  if (doc.khong_khop?.includes('moc') && shownAnchor(moc) === BAD_ANCHOR) return { tone: 'wait', icon: 'circle-help', title: 'Đường dẫn chưa đủ', text: 'Đường dẫn bạn mở bị thiếu hoặc sai một phần. Hãy quét lại mã QR trên giấy, hoặc nhập mã văn bản ở cuối trang này.' }
  return { tone: 'bad', icon: 'triangle-alert', title: 'Chưa xác minh được', text: 'Sổ của đơn vị cấp không khớp với lần ghi trước, nên trang này chưa kết luận được. Hãy gọi cho đơn vị cấp trước khi chấp nhận tờ giấy.' }
}

// Staff holders are shown by name; students only by abbreviated name and the last digits of their id; any other recipient has no
// public details.
function holderOf(doc: VerifyDoc): Fact[] {
  const name = doc.template === 'giay-xac-nhan' ? 'Họ và tên' : `Người ${t('deNghi')}`
  if (doc.holder_name) return [{ label: name, value: doc.holder_name }]
  if (!doc.name_short) return [{ label: name, value: 'Không có thông tin' }]
  return [{ label: name, value: doc.name_short, note: 'Tên được viết tắt để giữ kín thông tin cá nhân.' }, { label: doc.number_label ?? 'Mã người nhận', value: `******${doc.student_tail}` }]
}

// The lines of the paper (server/documents/documents.ts), by the same names and from its top to its bottom.
export function factsOf(doc: VerifyDoc, id: string): Fact[] {
  const kind = doc.doc_type_label ?? '', template = doc.template_label
  // By its long code: the year in the short one is that of the other paper, which this answer does not hold.
  const linked = (label: string, other: string | null | undefined): Fact[] => (other ? [{ label, value: other, href: `/v/${other}` }] : [])
  return [
    ...linked('Bản thay thế', doc.replaced_by),
    { label: 'Đơn vị cấp', value: doc.org_name ?? '', note: 'In ở đầu tờ giấy.' },
    { label: 'Loại văn bản', value: template && !kind.includes(template) ? `${template} · ${kind}` : kind, note: 'Là tên của tờ giấy.' },
    ...holderOf(doc),
    { label: 'Ngày cấp', value: date(doc.issued_at) },
    { label: 'Có giá trị đến hết ngày', value: date(doc.expires_at) },
    { label: `Mã ${t('vanBan')}`, value: id },
    { label: 'Mã rút gọn', value: docCode(id, doc.issued_at), note: 'Giấy cấp trước đây không in dòng này.' },
    ...(doc.revoked_at ? [{ label: 'Thu hồi lúc', value: dateTime(doc.revoked_at) }] : []),
    ...(doc.revoke_kind ? [{ label: 'Lý do thu hồi', value: doc.revoke_kind }] : []),
    ...linked('Cấp lại thay cho', doc.replaces),
  ].filter((f) => f.value)
}

// What the ledger said, for whoever wants to know how the page came to its answer.
export function ledgerNotes(doc: VerifyDoc, moc: string | null, sent: AnchorMemory | null): string[] {
  if (doc.status === 'khong-xac-minh') return (doc.khong_khop ?? []).map((which) => (which === 'moc'
    ? `Dấu kiểm tra trên đường dẫn không khớp với sổ của đơn vị cấp: ${shownAnchor(moc)}. Hãy so với dòng "Dấu kiểm tra" in trên giấy (giấy cấp trước đây ghi "Mốc sổ ghi"). Nếu giống nhau, sổ đã thay đổi sau khi in giấy.`
    : `Sổ ghi khác với lần kiểm tra trước trên máy này${sent ? ` (#${sent.seq}, lúc ${dateTime(sent.at)})` : ''}. Sổ có thể đã thay đổi, hoặc đơn vị cấp đã cài lại hệ thống.`))
  if (doc.status === 'khong-ton-tai') return []
  return [
    doc.moc_khop && moc ? `Dấu kiểm tra in trên giấy khớp với sổ của đơn vị cấp (#${moc.split('.')[0]}).` : 'Đường dẫn bạn mở không kèm dấu kiểm tra in trên giấy, nên trang chỉ xem được tờ giấy còn hiệu lực hay không. Quét mã QR trên giấy để so cả dấu đó.',
    ...(doc.nho_khop ? ['Sổ khớp với lần kiểm tra trước trên máy này.'] : []),
  ]
}

// expected: the issued PDF first, then (when present) the original file the process approved.
export function compared(hex: string, doc: VerifyDoc): { tone: 'good' | 'wait'; text: string } {
  if (hex === doc.pdf_sha256) return { tone: 'good', text: 'Tệp này đúng là bản đã cấp, không khác một chữ.' }
  if (hex === doc.source_sha256) return { tone: 'good', text: 'Tệp này đúng là tệp gốc đã được duyệt, không khác một chữ.' }
  return { tone: 'wait', text: 'Tệp này không phải bản đã cấp. Có thể bạn chọn nhầm tệp, hoặc tệp đã được lưu lại sau khi cấp. Bản quét và ảnh chụp không so được bằng cách này. Nếu cần chắc chắn, hãy hỏi đơn vị cấp.' }
}

export const TEXT = {
  title: 'Kiểm tra văn bản',
  compareFacts: 'So với tờ giấy',
  facts: 'Thông tin văn bản',
  another: 'Kiểm tra văn bản khác',
  correct: 'Sửa lại mã',
  // D66: neither is public, so a changed amount must not pass as checked.
  notShown: 'Trang này không hiện số tiền và người duyệt. Cần chắc về những điều đó, hãy so tệp PDF ở ngay dưới đây hoặc hỏi đơn vị cấp.',
  compare: 'Bạn có tệp PDF? Xem tệp có đúng bản đã cấp không',
  compareHow: 'Chọn tệp hoặc thả tệp vào trang. Tệp không được gửi đi đâu, việc so sánh diễn ra trên máy bạn.',
  insecure: 'Trình duyệt chỉ so được tệp khi địa chỉ trang bắt đầu bằng https.',
  unreadable: 'Chưa đọc được tệp này. Hãy chọn lại.',
  forget: 'Sau khi xóa, máy này không còn so được với lần kiểm tra trước: nếu sổ thật sự đã thay đổi, trang có thể báo Còn hiệu lực. Chỉ xóa khi đơn vị cấp xác nhận đã cài lại hệ thống.',
}

export const loadProblem = (status?: number): string => (status === 429 ? 'Bạn vừa kiểm tra nhiều lần liên tiếp. Hãy chờ một phút rồi thử lại.'
  : status ? 'Máy chủ chưa trả lời được. Hãy thử lại sau ít phút.' : 'Chưa kết nối được. Hãy kiểm tra mạng rồi thử lại.')
