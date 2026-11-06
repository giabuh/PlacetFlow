// SPDX-License-Identifier: Apache-2.0
// What the internal-regulations screen shows, as plain functions of the BFF answers (GET /api/quy-che, /api/quy-che/:ma,
// /api/quy-che/:ma/so-sanh, POST /api/quy-che).

// A link's chip: the person's confirmation, or what the clause or the rule did since.
export function linkChip(link) {
  if (link.trangThai === 'tu-choi') return { text: 'Đã từ chối', tone: 'neutral' }
  if (link.trangThai !== 'dong-y') return { text: 'Đề xuất', tone: 'info' }
  if (link.tinhTrang === 'mat') return { text: 'Dòng luật không còn', tone: 'bad' }
  if (link.tinhTrang === 'xem-lai') return { text: 'Cần xem lại', tone: 'wait' }
  return { text: 'Đã xác nhận', tone: 'good' }
}

export const STATUS_LABEL = { them: 'Thêm mới', bo: 'Đã bỏ', doi: 'Đã đổi', giu: 'Giữ nguyên' }
const STATUS_TONE = { them: 'good', bo: 'bad', doi: 'wait', giu: 'neutral' }
const STATUS_VERB = { them: 'thêm mới', bo: 'đã bỏ', doi: 'đã đổi', giu: 'giữ nguyên' }
export const statusLabel = (s) => STATUS_LABEL[s] ?? String(s ?? '')
export const statusTone = (s) => STATUS_TONE[s] ?? 'neutral'

// "Điều 4 đã đổi → Đề nghị mua sắm (3 đang chạy), Tạm ứng (1 đang chạy)"; `anhHuong` is [{ name, dangChay }].
export function compareLine(d) {
  const verb = `${d.ref} ${STATUS_VERB[d.status] ?? d.status}`
  const hit = (d.anhHuong ?? []).map((p) => `${p.name} (${p.dangChay} đang chạy)`)
  return hit.length ? `${verb} → ${hit.join(', ')}` : verb
}

// The clauses a new version touched, in order, and how many it left alone.
export const changedOf = (dieu) => dieu.filter((d) => d.status !== 'giu')
export const keptCount = (dieu) => dieu.length - changedOf(dieu).length

export function unenforcedText(soDieu, chua) {
  const all = `${soDieu} điều`
  return chua > 0 ? `${all}, ${chua} điều chưa có luật thực thi` : `${all}, đều đã có luật thực thi`
}

// Links worth a row on a clause: a refused proposal is history, not state.
export const shownLinks = (links) => links.filter((l) => l.trangThai !== 'tu-choi')
// A confirmed link whose clause or rule moved since needs a person again.
export const needsConfirm = (link) => link.trangThai === 'de-xuat' || (link.trangThai === 'dong-y' && link.tinhTrang === 'xem-lai')

// The body of POST /api/quy-che: a chosen file wins over pasted text; ma is only sent when the form has one.
export function registerBody({ ten, ma, text, fileKey }) {
  const body = { ten: String(ten ?? '').trim() }
  if (String(ma ?? '').trim()) body.ma = ma.trim()
  if (fileKey) body.fileKey = fileKey
  else body.text = text
  return body
}
export const registerGap = ({ ten, text, hasFile }) => (!String(ten ?? '').trim() ? 'Hãy nhập tên quy chế' : !hasFile && !String(text ?? '').trim() ? 'Hãy dán nội dung hoặc chọn tệp PDF' : '')
