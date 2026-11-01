// SPDX-License-Identifier: Apache-2.0
// Public verification page: no framework, no login. Text is always set with textContent.
import '@fontsource-variable/inter'
import './theme.css'

// Token classes for the nodes built below (Tailwind reads them from this file).
const CLS = {
  card: 'flex flex-col gap-4 rounded-lg border border-ash bg-canvas p-4',
  banner: 'rounded-card px-4 py-5 text-center text-stat font-semibold tracking-stat',
  tone: { 'hop-le': 'bg-green-tint text-green', 'het-han': 'bg-amber-tint text-amber', 'da-thu-hoi': 'bg-red-tint text-red-deep', 'khong-ton-tai': 'bg-red-tint text-red-deep' },
  template: 'text-title font-semibold',
  note: 'text-fog',
  details: 'grid gap-x-6 gap-y-1 sm:grid-cols-3 sm:gap-y-2.5',
  dt: 'text-small text-fog',
  dd: 'mb-2 font-medium wrap-anywhere sm:col-span-2 sm:mb-0',
  zone: 'flex flex-col gap-2 rounded-card border border-dashed border-smoke p-4',
  zoneOver: 'flex flex-col gap-2 rounded-card border border-blue bg-blue-tint p-4',
  label: 'text-small font-medium',
  file: 'w-full text-small file:mr-3 file:h-9 file:cursor-pointer file:rounded-button file:border file:border-ash file:bg-canvas file:px-3.5 file:text-body file:font-medium',
  ok: 'font-semibold text-green',
  bad: 'font-semibold text-red',
  error: 'rounded-button border-l-3 border-red bg-red-tint px-3.5 py-2.5 text-red-deep',
}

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
  const banner = el('div', { className: `${CLS.banner} ${CLS.tone[doc.status] ?? CLS.tone['khong-ton-tai']}`, textContent: STATUS[doc.status] ?? doc.status })
  const out = el('section', { className: CLS.card }, banner)
  // The kind of document (its template), right under the status, only when the ledger knows it.
  if (doc.template_label) out.append(el('p', { className: CLS.template, textContent: doc.template_label }))
  out.dataset.status = doc.status
  if (!known) {
    out.append(el('p', { className: CLS.note, textContent: MISSING }))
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
  const dl = el('dl', { className: CLS.details })
  for (const [k, v] of rows) dl.append(el('dt', { className: CLS.dt, textContent: k }), el('dd', { className: CLS.dd, textContent: v }))
  out.append(dl, checker([doc.pdf_sha256, doc.source_sha256].filter(Boolean)))
  return out
}

// The file never leaves the browser: only its SHA-256 is compared with the ledger. expected[0] is the issued PDF,
// expected[1] (when present) the original file the process approved.
function checker(expected) {
  const result = el('p', { className: CLS.note, role: 'status' })
  // crypto.subtle only exists in a secure context (HTTPS or localhost), not on a LAN http:// address.
  if (!globalThis.crypto?.subtle) {
    result.textContent = NO_HASH
    return el('div', { className: CLS.zone }, result)
  }
  const compare = async (file) => {
    if (!file) return
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    const match = expected.includes(hex)
    result.textContent = match ? (hex === expected[0] ? 'Khớp với bản gốc' : 'Khớp với tệp gốc đã được ban hành') : 'File đã bị thay đổi'
    result.className = match ? CLS.ok : CLS.bad
  }
  const input = el('input', { type: 'file', id: 'pdf', className: CLS.file })
  input.addEventListener('change', () => compare(input.files[0]))
  const zone = el('div', { className: CLS.zone }, el('label', { htmlFor: 'pdf', className: CLS.label, textContent: 'Thả văn bản PDF hoặc tệp gốc vào đây hoặc chọn file để đối chiếu' }), input, result)
  // The whole page is the drop target, so a file that misses the box is still checked.
  window.addEventListener('dragover', () => { zone.className = CLS.zoneOver })
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) zone.className = CLS.zone })
  window.addEventListener('drop', (e) => {
    zone.className = CLS.zone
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
    root.replaceChildren(el('p', { className: CLS.error, role: 'alert', textContent: e.message }))
  }
}

main()
