// SPDX-License-Identifier: Apache-2.0
// Public verification page: no framework, no login. Text is always set with textContent.
import './style.css'

const STATUS = {
  'hop-le': 'HỢP LỆ',
  'het-han': 'HẾT HẠN',
  'da-thu-hoi': 'ĐÃ THU HỒI',
  'khong-ton-tai': 'KHÔNG TỒN TẠI',
}
const MISSING = 'Mã giấy không có trong sổ ghi của trường. Hãy kiểm tra lại mã hoặc mã QR.'
const date = (v) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(v))

const root = document.getElementById('result')
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...kids)
  return node
}

function render(doc) {
  const known = doc.status !== 'khong-ton-tai'
  const banner = el('div', { className: 'verdict', textContent: STATUS[doc.status] ?? doc.status })
  const out = el('section', {}, banner)
  out.dataset.status = doc.status
  if (!known) {
    out.append(el('p', { className: 'status', textContent: MISSING }))
    return out
  }
  const rows = [
    ['Loại giấy', doc.doc_type_label],
    ['Sinh viên', doc.name_short],
    ['Mã số sinh viên', `******${doc.student_tail}`],
    ['Trường', doc.school_name],
    ['Ngày cấp', date(doc.issued_at)],
    ['Hạn dùng', date(doc.expires_at)],
    ...(doc.revoked_at ? [['Thu hồi lúc', date(doc.revoked_at)]] : []),
  ]
  const dl = el('dl', { className: 'details' })
  for (const [k, v] of rows) dl.append(el('dt', { textContent: k }), el('dd', { textContent: v }))
  out.append(dl, checker(doc.pdf_sha256))
  return out
}

// The file never leaves the browser: only its SHA-256 is compared with the ledger.
function checker(expected) {
  const result = el('p', { className: 'status', role: 'status' })
  const input = el('input', { type: 'file', id: 'pdf', accept: 'application/pdf' })
  input.addEventListener('change', async () => {
    const file = input.files[0]
    if (!file) return
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    const match = hex === expected
    result.textContent = match ? 'Khớp với bản gốc' : 'File đã bị thay đổi'
    result.className = match ? 'match ok' : 'match bad'
  })
  return el('div', { className: 'assist' }, el('label', { htmlFor: 'pdf', textContent: 'Thả file PDF để đối chiếu' }), input, result)
}

async function main() {
  const id = location.pathname.split('/').filter(Boolean).pop() ?? ''
  try {
    const res = await fetch(`/public/verify/${encodeURIComponent(id)}`)
    if (res.status === 429) throw new Error('Bạn kiểm tra quá nhanh, hãy thử lại sau một phút.')
    if (!res.ok) throw new Error('Không kiểm tra được lúc này, hãy thử lại sau.')
    root.replaceChildren(render(await res.json()))
  } catch (e) {
    root.replaceChildren(el('p', { className: 'error', textContent: e.message }))
  }
}

main()
