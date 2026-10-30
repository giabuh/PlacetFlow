// SPDX-License-Identifier: Apache-2.0
// Public verification page: no framework, no login. Text is always set with textContent.
import './style.css'

const STATUS = {
  'hop-le': 'HỢP LỆ',
  'het-han': 'HẾT HẠN',
  'da-thu-hoi': 'ĐÃ THU HỒI',
  'khong-ton-tai': 'KHÔNG TỒN TẠI',
}
const MISSING = 'Mã văn bản không có trong sổ ghi của trường. Hãy kiểm tra lại mã hoặc mã QR.'
const DAY = { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }
const date = (v) => new Intl.DateTimeFormat('en-GB', DAY).format(new Date(v))
const dateTime = (v) => new Intl.DateTimeFormat('en-GB', { ...DAY, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(v))
const NO_HASH = 'Đối chiếu file cần HTTPS hoặc mở trên chính máy chủ (localhost)'

// A file dropped anywhere must never replace the page (the browser default is to open it).
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault())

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
  // Staff holders are shown by name; students only by abbreviated name and the last digits of their id.
  const holder = doc.holder_name ? [['Người nhận', doc.holder_name]]
    : [['Sinh viên', doc.name_short], ['Mã số sinh viên', `******${doc.student_tail}`]]
  const rows = [
    ['Loại văn bản', doc.doc_type_label],
    ...holder,
    ['Trường', doc.school_name],
    ['Ngày cấp', date(doc.issued_at)],
    ['Hạn dùng', date(doc.expires_at)],
    ...(doc.revoked_at ? [['Thu hồi lúc', dateTime(doc.revoked_at)]] : []),
  ]
  const dl = el('dl', { className: 'details' })
  for (const [k, v] of rows) dl.append(el('dt', { textContent: k }), el('dd', { textContent: v }))
  out.append(dl, checker([doc.pdf_sha256, doc.source_sha256].filter(Boolean)))
  return out
}

// The file never leaves the browser: only its SHA-256 is compared with the ledger. expected[0] is the issued PDF,
// expected[1] (when present) the original file the process approved.
function checker(expected) {
  const result = el('p', { className: 'status', role: 'status' })
  // crypto.subtle only exists in a secure context (HTTPS or localhost), not on a LAN http:// address.
  if (!globalThis.crypto?.subtle) {
    result.textContent = NO_HASH
    return el('div', { className: 'assist' }, result)
  }
  const compare = async (file) => {
    if (!file) return
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    const match = expected.includes(hex)
    result.textContent = match ? (hex === expected[0] ? 'Khớp với bản gốc' : 'Khớp với tệp gốc đã được ban hành') : 'File đã bị thay đổi'
    result.className = match ? 'match ok' : 'match bad'
  }
  const input = el('input', { type: 'file', id: 'pdf' })
  input.addEventListener('change', () => compare(input.files[0]))
  const zone = el('div', { className: 'assist drop' }, el('label', { htmlFor: 'pdf', textContent: 'Thả văn bản PDF hoặc tệp gốc vào đây hoặc chọn file để đối chiếu' }), input, result)
  // The whole page is the drop target, so a file that misses the box is still checked.
  window.addEventListener('dragover', () => zone.classList.add('over'))
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) zone.classList.remove('over') })
  window.addEventListener('drop', (e) => {
    zone.classList.remove('over')
    compare(e.dataTransfer?.files[0])
  })
  return zone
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
