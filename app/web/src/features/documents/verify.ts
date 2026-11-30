// SPDX-License-Identifier: Apache-2.0
// Public verification page: no framework, no login. Text is always set with textContent.
// The public page renders in the body font only: Be Vietnam Pro.
import '@fontsource/be-vietnam-pro/vietnamese-400.css'
import '@fontsource/be-vietnam-pro/vietnamese-500.css'
import '@fontsource/be-vietnam-pro/vietnamese-600.css'
import '@fontsource/be-vietnam-pro/vietnamese-700.css'
import '@fontsource/be-vietnam-pro/latin-400.css'
import '@fontsource/be-vietnam-pro/latin-500.css'
import '@fontsource/be-vietnam-pro/latin-600.css'
import '@fontsource/be-vietnam-pro/latin-700.css'
import '../../theme.css'
import type { VerifyDocumentResponse } from '../../../../server/documents/types.ts'
import { date, dateTime } from '../../core/format.ts'
import { toneOf } from '../../ui/status.ts'
import { readMemory, writeMemory, forgetMemory, verifyQuery, nextMemory, shownAnchor, type AnchorMemory } from './anchor-memory.ts'
import { docCode } from './thu-hoi.ts'

type VerifyDoc = VerifyDocumentResponse & {
  template_label?: string | null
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
type VerifyCtx = { sent: AnchorMemory | null; moc: string | null; forget: () => void }

// Token classes for the nodes built below (Tailwind reads them from this file).
const CLS = {
  card: 'flex flex-col gap-4 rounded-lg border border-ash bg-canvas p-4.5',
  banner: 'rounded-card border px-4 py-5 text-center text-stat font-semibold tracking-stat',
  tone: {
    good: 'border-green-tint bg-green-tint text-green',
    wait: 'border-amber-tint bg-amber-tint text-amber',
    bad: 'border-red-tint bg-red-tint text-red-deep',
  } as Record<string, string>,
  template: 'text-title font-semibold',
  note: 'text-fog',
  details: 'grid gap-x-6 gap-y-1 sm:grid-cols-3 sm:gap-y-2.5',
  dt: 'text-small text-fog',
  dd: 'mb-2 font-medium wrap-anywhere sm:col-span-2 sm:mb-0',
  zone: 'flex flex-col gap-2 rounded-card border border-dashed border-smoke bg-paper-soft p-4',
  zoneOver: 'flex flex-col gap-2 rounded-card border border-blue bg-blue-tint p-4',
  label: 'text-small font-medium',
  file: 'w-full text-small file:mr-3 file:h-9 file:cursor-pointer file:rounded-button file:border file:border-ash file:bg-canvas file:px-3.5 file:text-body file:font-medium',
  forget: 'h-9 w-fit cursor-pointer rounded-button border border-ash bg-canvas px-3.5 text-body font-medium transition-colors hover:bg-paper',
  reason: 'flex flex-col items-start gap-3',
  ok: 'font-semibold text-green',
  bad: 'font-semibold text-red',
  error: 'rounded-button border-l-3 border-red bg-red-tint px-3.5 py-2.5 text-red-deep',
  link: 'font-mono text-blue hover:underline',
}

const STATUS: Record<string, string> = {
  'hop-le': 'HỢP LỆ',
  'het-han': 'HẾT HẠN',
  'da-thu-hoi': 'ĐÃ THU HỒI',
  'khong-xac-minh': 'KHÔNG XÁC MINH ĐƯỢC',
  'khong-ton-tai': 'KHÔNG TỒN TẠI',
}
const MISSING = 'Mã văn bản không có trong sổ ghi của đơn vị cấp. Hãy kiểm tra lại mã hoặc mã QR.'
const NO_HASH = 'Đối chiếu file cần HTTPS hoặc mở trên chính máy chủ (localhost)'

// The file box on screen, if any. The window listeners below are added once and look it up, so a screen that replaces
// another (the forget button runs main() again) never leaves behaviour of the old one behind.
let dropTarget: { zone: HTMLElement; compare: (file: File | undefined) => Promise<void> } | null = null
// A file dropped anywhere must never replace the page (the browser default is to open it).
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault())
window.addEventListener('dragover', () => { if (dropTarget) dropTarget.zone.className = CLS.zoneOver })
window.addEventListener('dragleave', (e) => { if (dropTarget && !e.relatedTarget) dropTarget.zone.className = CLS.zone })
// The whole page is the drop target, so a file that misses the box is still checked.
window.addEventListener('drop', (e) => {
  if (!dropTarget) return
  dropTarget.zone.className = CLS.zone
  dropTarget.compare(e.dataTransfer?.files[0])
})

const root = document.getElementById('result')
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...kids)
  return node
}

// Why the ledger could not be verified: one paragraph per anchor that did not match. `sent` is the memory that was
// actually sent with the request, `moc` the paper anchor of the address when it has exactly one.
function mismatch(doc: VerifyDoc, { sent, moc, forget }: VerifyCtx): HTMLElement {
  const tone = toneOf('document', 'khong-xac-minh')
  const out = el('section', { className: CLS.card }, el('div', { className: `${CLS.banner} ${CLS.tone[tone]}`, textContent: STATUS['khong-xac-minh'] }))
  out.dataset.status = doc.status
  out.dataset.tone = tone
  for (const which of doc.khong_khop ?? []) {
    if (which === 'moc') {
      out.append(el('p', { className: CLS.note, textContent: `Sổ ghi của đơn vị cấp không khớp với mốc in trên giấy (${shownAnchor(moc)}). Hãy so với dòng "Mốc sổ ghi" in trên giấy. Nếu giống nhau, sổ đã bị thay đổi sau khi in giấy: đề nghị liên hệ đơn vị cấp.` }))
    } else if (which === 'nho') {
      const where = sent ? ` (#${sent.seq}, lúc ${dateTime(sent.at)})` : ''
      const button = el('button', { type: 'button', className: CLS.forget, textContent: 'Quên mốc đã nhớ trên máy này' })
      // Two steps and no browser dialog (window.confirm can silently return false in in-app browsers): the first press
      // only explains what forgetting costs and offers the button that really does it.
      button.addEventListener('click', () => {
        const confirm = el('button', { type: 'button', className: CLS.forget, textContent: 'Xóa mốc và kiểm tra lại' })
        confirm.addEventListener('click', forget)
        button.replaceWith(
          el('p', { className: CLS.note, textContent: 'Sau khi xóa, máy này không còn so được với lần kiểm tra trước: nếu sổ thật sự đã bị thay đổi, trang có thể báo Hợp lệ. Chỉ xóa khi đơn vị cấp xác nhận đã cài lại hệ thống.' }),
          confirm)
        confirm.focus()
      })
      out.append(el('div', { className: CLS.reason }, el('p', { className: CLS.note, textContent: `Sổ ghi khác với lần kiểm tra trước trên máy này${where}. Sổ có thể đã bị thay đổi: đề nghị liên hệ đơn vị cấp.` }), button))
    }
  }
  return out
}

function render(doc: VerifyDoc, ctx: VerifyCtx): HTMLElement {
  dropTarget = null
  if (doc.status === 'khong-xac-minh') return mismatch(doc, ctx)
  const known = doc.status !== 'khong-ton-tai'
  const tone = toneOf('document', doc.status)
  const banner = el('div', { className: `${CLS.banner} ${CLS.tone[tone] ?? CLS.tone.bad}`, textContent: STATUS[doc.status] ?? doc.status })
  const out = el('section', { className: CLS.card }, banner)
  // The kind of document (its template), right under the status, only when the ledger knows it.
  if (doc.template_label) out.append(el('p', { className: CLS.template, textContent: doc.template_label }))
  out.dataset.status = doc.status
  out.dataset.tone = tone
  if (!known) {
    out.append(el('p', { className: CLS.note, textContent: MISSING }))
    return out
  }
  // Staff holders are shown by name; students only by abbreviated name and the last digits of their id;
  // any other recipient has no public details.
  const holder: [string, string][] = doc.holder_name ? [['Người nhận', doc.holder_name]]
    : doc.name_short ? [['Người nhận', doc.name_short], ['Mã người nhận', `******${doc.student_tail}`]]
    : [['Người nhận', 'Không có thông tin']]
  const rows: [string, string][] = [
    ['Loại văn bản', doc.doc_type_label!],
    ...holder,
    ['Đơn vị cấp', doc.org_name!],
    ['Ngày cấp', date(doc.issued_at)],
    ['Hạn dùng', date(doc.expires_at)],
    ['Sổ ghi', ledgerNote(doc, ctx.moc)],
    ...(doc.revoked_at ? [['Thu hồi lúc', dateTime(doc.revoked_at)] as [string, string]] : []),
  ]
  const dl = el('dl', { className: CLS.details })
  for (const [k, v] of rows) dl.append(el('dt', { className: CLS.dt, textContent: k }), el('dd', { className: CLS.dd, textContent: v }))
  // The revocation's kind only (the note stays inside), and the paper that replaced this one or that this one replaced.
  if (doc.revoke_kind) dl.append(el('dt', { className: CLS.dt, textContent: 'Lý do thu hồi' }), el('dd', { className: CLS.dd, textContent: doc.revoke_kind }))
  for (const [k, id] of [['Thay bằng', doc.replaced_by], ['Cấp lại thay cho', doc.replaces]] as [string, string | null | undefined][]) {
    if (id) dl.append(el('dt', { className: CLS.dt, textContent: k }), el('dd', { className: CLS.dd }, el('a', { href: `/v/${id}`, className: CLS.link, textContent: `${docCode(id, doc.issued_at)} →` })))
  }
  out.append(dl, checker([doc.pdf_sha256, doc.source_sha256].filter(Boolean) as string[]))
  return out
}

// The "Sổ ghi" row: what the paper anchor and the remembered one said about the ledger.
function ledgerNote(doc: VerifyDoc, moc: string | null): string {
  const paper = doc.moc_khop ? `Khớp mốc trên giấy (#${moc!.split('.')[0]})` : 'Đường dẫn không kèm mốc sổ ghi, chỉ kiểm được trạng thái'
  return doc.nho_khop ? `${paper} · khớp lần kiểm tra trước trên máy này` : paper
}

// The file never leaves the browser: only its SHA-256 is compared with the ledger. expected[0] is the issued PDF,
// expected[1] (when present) the original file the process approved.
function checker(expected: string[]): HTMLElement {
  const result = el('p', { className: CLS.note, role: 'status' })
  // crypto.subtle only exists in a secure context (HTTPS or localhost), not on a LAN http:// address.
  if (!globalThis.crypto?.subtle) {
    result.textContent = NO_HASH
    return el('div', { className: CLS.zone }, result)
  }
  const compare = async (file: File | undefined) => {
    if (!file) return
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    const match = expected.includes(hex)
    result.textContent = match ? (hex === expected[0] ? 'Khớp với bản gốc' : 'Khớp với tệp gốc đã được ban hành') : 'File đã bị thay đổi'
    result.className = match ? CLS.ok : CLS.bad
  }
  const input = el('input', { type: 'file', id: 'pdf', className: CLS.file })
  input.addEventListener('change', () => compare(input.files![0]))
  const zone = el('div', { className: CLS.zone }, el('label', { htmlFor: 'pdf', className: CLS.label, textContent: 'Thả văn bản PDF hoặc tệp gốc vào đây hoặc chọn file để đối chiếu' }), input, result)
  dropTarget = { zone, compare }
  return zone
}

const storageOf = () => {
  try { return window.localStorage } catch { return null }
}
// Answers of a check that a newer one has overtaken (the forget button) are dropped.
let latest = 0

async function main() {
  const mine = ++latest
  const id = location.pathname.split('/').filter(Boolean).pop() ?? ''
  const storage = storageOf()
  const sent = readMemory(storage)
  const mocs = new URLSearchParams(location.search).getAll('moc')
  try {
    const res = await fetch(`/public/verify/${encodeURIComponent(id)}${verifyQuery(location.search, sent)}`)
    if (res.status === 429) throw new Error('Bạn kiểm tra quá nhanh, hãy thử lại sau một phút.')
    if (!res.ok) throw new Error('Không kiểm tra được lúc này, hãy thử lại sau.')
    const result = await res.json() as VerifyDoc
    if (mine !== latest) return
    // verify.html says PlacetFlow until the answer names who issued this paper.
    if (result.org_name) document.title = `Kiểm tra văn bản · ${result.org_name}`
    // Another tab may have written since the read above: look again right before writing, and never write on a mismatch.
    const next = nextMemory(readMemory(storage), result, new Date())
    if (next) writeMemory(storage, next)
    root!.replaceChildren(render(result, { sent, moc: mocs.length === 1 ? mocs[0] : null, forget: () => { forgetMemory(storage); main() } }))
  } catch (e) {
    if (mine !== latest) return
    dropTarget = null
    root!.replaceChildren(el('p', { className: CLS.error, role: 'alert', textContent: (e as Error).message }))
  }
}

main()
