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
import { fileKind, fingerprintGroups, formatSize, isPdf } from './verify-format.ts'
import { renderPdfThumb, type PdfThumb } from './verify-thumb.ts'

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
type Tn = 'good' | 'wait' | 'bad' | 'neutral'
type VerifyCtx = { id: string; sent: AnchorMemory | null; moc: string | null; forget: () => void }
const NS = 'http://www.w3.org/2000/svg'

// Token classes for the nodes built below (Tailwind reads them from this file).
const TONE: Record<Tn, { text: string; badge: string; box: string; line: string; knot: string; edge: string }> = {
  good: { text: 'text-green', badge: 'bg-green-tint text-green', box: 'bg-green-tint text-green', line: 'bg-green/40', knot: 'border-green bg-green text-canvas', edge: 'border-green/40' },
  wait: { text: 'text-amber', badge: 'bg-amber-tint text-amber', box: 'bg-amber-tint text-amber', line: 'bg-amber/40', knot: 'border-amber bg-amber text-canvas', edge: 'border-amber/40' },
  bad: { text: 'text-red-deep', badge: 'bg-red-tint text-red', box: 'bg-red-tint text-red-deep', line: 'bg-red/40', knot: 'border-red bg-red text-canvas', edge: 'border-red/40' },
  neutral: { text: 'text-slate', badge: 'bg-paper text-fog', box: 'bg-paper text-steel', line: 'bg-ash', knot: 'border-ash bg-canvas text-silver', edge: 'border-card-border' },
}
const CLS = {
  shell: 'flex flex-col gap-5',
  title: 'text-heading font-semibold md:text-page md:tracking-page',
  codeLine: 'mt-1 flex flex-wrap items-center gap-2.5 text-fog',
  chip: 'rounded-button bg-paper px-2 py-px font-mono text-small text-charcoal wrap-anywhere',
  verdict: 'grid divide-y divide-ash overflow-hidden rounded-card border bg-canvas md:grid-cols-2 md:divide-x md:divide-y-0',
  verdictCell: 'flex items-start gap-3.5 px-4 py-3.5 md:px-5.5 md:py-4.5',
  badge: 'grid size-10 shrink-0 place-items-center rounded-md',
  vk: 'text-micro text-fog',
  vt: 'text-title font-bold md:text-heading',
  vs: 'text-small text-steel',
  cols: 'flex flex-col md:flex-row md:items-stretch',
  pane: 'flex min-w-0 flex-col gap-4 rounded-card border bg-canvas p-4 shadow-lift md:flex-1 md:basis-0 md:p-5.5',
  paneHead: 'flex min-h-9 items-center justify-between gap-3',
  paneTitle: 'flex items-center gap-2.25 text-title font-semibold',
  paneSrc: 'text-micro text-fog',
  join: 'relative flex h-9 shrink-0 items-center justify-center md:h-auto md:w-14',
  joinLine: 'absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 md:inset-x-0 md:inset-y-auto md:top-1/2 md:left-0 md:h-0.5 md:w-auto md:translate-x-0 md:-translate-y-1/2',
  knot: 'relative grid size-8 place-items-center rounded-pill border-2 md:size-10',
  details: 'grid grid-cols-3 gap-x-3.5 gap-y-2',
  dt: 'text-small text-fog',
  dd: 'col-span-2 font-medium wrap-anywhere',
  fp: 'flex flex-col gap-2 rounded-md border border-grid-line bg-paper-soft px-3.5 py-3',
  fpHead: 'flex flex-wrap items-center justify-between gap-x-3 text-micro text-fog',
  fpRow: 'flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2.5',
  fpLabel: 'text-small text-steel',
  hash: 'font-mono text-small tracking-wide whitespace-nowrap tabular-nums',
  same: 'text-green',
  diff: 'bg-red-tint text-red',
  ellipsis: 'text-silver',
  zone: 'flex flex-1 flex-col items-center justify-center gap-2.5 rounded-card border-2 border-dashed border-smoke bg-paper-soft px-4 py-5.5 text-center md:min-h-75 md:px-6 md:py-7',
  zoneOver: 'flex flex-1 flex-col items-center justify-center gap-2.5 rounded-card border-2 border-dashed border-blue bg-blue-tint px-4 py-5.5 text-center md:min-h-75 md:px-6 md:py-7',
  zoneOff: 'flex flex-1 flex-col items-center justify-center gap-2.5 rounded-card border-2 border-dashed border-smoke bg-paper-soft px-4 py-5.5 text-center text-fog md:min-h-30',
  zoneIcon: 'grid size-13 place-items-center rounded-md bg-blue-tint text-blue',
  zoneIconOff: 'grid size-13 place-items-center rounded-md bg-paper text-fog',
  zoneTitle: 'text-title font-semibold md:text-heading',
  zoneText: 'max-w-xs text-steel',
  hint: 'hidden text-micro text-fog md:block',
  primary: 'inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-button bg-blue px-4 text-title font-semibold text-canvas shadow-press transition-colors hover:bg-blue-deep md:h-10 md:w-auto md:text-body',
  secondary: 'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-button border border-smoke bg-canvas px-3 text-small font-medium shadow-press-neutral transition-colors hover:bg-paper',
  forget: 'h-9 w-fit cursor-pointer rounded-button border border-ash bg-canvas px-3.5 text-body font-medium transition-colors hover:bg-paper',
  privacy: 'flex items-start gap-2 text-small text-steel',
  file: 'flex items-start gap-3.5 md:gap-4.5',
  thumb: 'w-21 shrink-0 md:w-33',
  thumbCanvas: 'block h-auto w-full rounded-button border border-ash bg-canvas shadow-subtle',
  tile: 'relative grid aspect-5/6 w-full place-items-center rounded-card border border-ash bg-paper-soft text-steel',
  tileExt: 'absolute bottom-2 rounded-button bg-blue px-1.5 text-micro font-bold text-canvas',
  fname: 'text-title font-semibold wrap-anywhere',
  fmeta: 'mt-0.5 text-small text-fog',
  res: 'flex items-start gap-2.5 rounded-md px-3.5 py-3',
  resTitle: 'text-title font-semibold',
  resText: 'mt-0.5 text-small',
  bar: 'h-1.5 overflow-hidden rounded-pill bg-grid-line',
  barFill: 'h-full w-full animate-pulse rounded-pill bg-blue',
  note: 'text-fog',
  noteSmall: 'text-small text-steel',
  steps: 'flex flex-col gap-2 text-small text-slate',
  step: 'flex items-start gap-2.5',
  stepNo: 'grid size-5 shrink-0 place-items-center rounded-pill bg-paper text-micro font-semibold text-slate',
  stepsHead: 'mb-2 text-small font-semibold',
  alert: 'flex items-start gap-3 rounded-card border border-red/40 bg-canvas p-4 md:p-5',
  error: 'flex items-start gap-3 rounded-card border border-red/40 bg-red-tint px-4 py-3.5 text-red-deep',
  reason: 'flex flex-col items-start gap-3',
  card: 'flex flex-col gap-4 rounded-card border border-card-border bg-canvas p-4 shadow-lift md:p-5.5',
  link: 'font-mono text-blue underline underline-offset-3 hover:text-blue-deep',
  ok: 'text-green',
  gone: 'text-red-deep',
  desk: 'hidden md:inline',
  mob: 'md:hidden',
}

// Lucide-style icons: static markup only, never data.
const ICON: Record<string, string> = {
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/>',
  swap: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  circleAlert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
}
ICON.shieldCheck = ICON.shield + '<path d="m9 12 2 2 4-4"/>'
ICON.shieldX = ICON.shield + '<path d="m14.5 9.5-5 5"/><path d="m9.5 9.5 5 5"/>'
ICON.shieldAlert = ICON.shield + '<path d="M12 8v4"/><path d="M12 16h.01"/>'

const STATUS_WORD: Record<string, string> = { 'hop-le': 'Hợp lệ', 'het-han': 'Hết hạn', 'da-thu-hoi': 'Đã thu hồi', 'khong-xac-minh': 'Không xác minh được' }
const STATUS_ICON: Record<string, string> = { 'hop-le': 'shieldCheck', 'het-han': 'clock', 'da-thu-hoi': 'shieldX', 'khong-xac-minh': 'shieldAlert' }
const NO_REF = 'Văn bản này chưa có dấu vân tay trong sổ ghi để đối chiếu.'

type FileState =
  | { phase: 'none' }
  | { phase: 'hashing'; file: File }
  | { phase: 'done'; file: File; hex: string; match: 'pdf' | 'source' | null; thumb: Promise<PdfThumb | null> | null }
type DropTarget = { over: (on: boolean) => void; compare: (file: File | undefined) => Promise<void> }

// The file box on screen, if any. The window listeners below are added once and look it up, so a screen that replaces
// another (the forget button runs main() again) never leaves behaviour of the old one behind.
let dropTarget: DropTarget | null = null
// A file dropped anywhere must never replace the page (the browser default is to open it).
for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => e.preventDefault())
window.addEventListener('dragover', () => dropTarget?.over(true))
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) dropTarget?.over(false) })
// The whole page is the drop target, so a file that misses the box is still checked.
window.addEventListener('drop', (e) => {
  if (!dropTarget) return
  dropTarget.over(false)
  dropTarget.compare(e.dataTransfer?.files[0])
})

const root = document.getElementById('result')
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...kids)
  return node
}
const box = (className: string, ...kids: (Node | string)[]) => el('div', { className }, ...kids)
const text = (className: string, value: string) => el('p', { className, textContent: value })
function icon(name: string, size: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: `shrink-0 ${size}` })) svg.setAttribute(k, v)
  svg.innerHTML = ICON[name]
  return svg
}
// Wide screens and phones read different words in the same place.
const both = (desk: string, mob: string): Node[] => [el('span', { className: CLS.desk, textContent: desk }), el('span', { className: CLS.mob, textContent: mob })]
const toneName = (status: string): Tn => { const t = toneOf('document', status); return t === 'good' || t === 'wait' || t === 'bad' ? t : 'neutral' }
const setOrg = (name: string | null | undefined) => { const org = document.getElementById('org'); if (org) org.textContent = name ? `Đơn vị cấp: ${name}` : '' }

function heading(title: string, label: string, code: string | null): HTMLElement {
  const h = el('div', {}, el('h1', { className: CLS.title, textContent: title }))
  if (code) h.append(box(CLS.codeLine, el('span', { textContent: label }), el('span', { className: CLS.chip, textContent: code })))
  return h
}
function verdictCell(tone: Tn, iconName: string, label: string, title: string, sub: (Node | string)[]): HTMLElement {
  return box(CLS.verdictCell,
    el('span', { className: `${CLS.badge} ${TONE[tone].badge}` }, icon(iconName, 'size-5.5')),
    box('min-w-0', text(CLS.vk, label), text(`${CLS.vt} ${TONE[tone].text}`, title), el('p', { className: CLS.vs }, ...sub)))
}
function steps(title: string, items: string[]): HTMLElement {
  const ol = el('ol', { className: CLS.steps })
  items.forEach((s, i) => ol.append(el('li', { className: CLS.step }, el('span', { className: CLS.stepNo, textContent: String(i + 1) }), el('span', { textContent: s }))))
  return box('', text(CLS.stepsHead, title), ol)
}

// One hash on screen: four groups, the middle elided. flags (per group) tint it green or red; the full value is the tooltip.
function hashEl(hex: string, flags: (boolean | null)[] | null = null, tone = ''): HTMLElement {
  const g = fingerprintGroups(hex)
  const group = (i: number) => el('span', { className: flags?.[i] === true ? CLS.same : flags?.[i] === false ? CLS.diff : tone, textContent: g[i] })
  return el('span', { className: CLS.hash, title: hex }, group(0), ' ', group(1), ' ', el('span', { className: CLS.ellipsis, textContent: '…' }), ' ', group(2), ' ', group(3))
}

// Why the ledger could not be verified: one paragraph per anchor that did not match. sent is the memory that was
// actually sent with the request, moc the paper anchor of the address when it has exactly one.
function mismatch(doc: VerifyDoc, { sent, moc, forget }: VerifyCtx): HTMLElement {
  const tone = toneOf('document', 'khong-xac-minh')
  const out = el('section', { className: CLS.shell })
  out.dataset.status = doc.status
  out.dataset.tone = tone
  const card = box(CLS.card)
  for (const which of doc.khong_khop ?? []) {
    if (which === 'moc') {
      card.append(text(CLS.note, `Sổ ghi của đơn vị cấp không khớp với mốc in trên giấy (${shownAnchor(moc)}). Hãy so với dòng "Mốc sổ ghi" in trên giấy. Nếu giống nhau, sổ đã bị thay đổi sau khi in giấy: đề nghị liên hệ đơn vị cấp.`))
    } else if (which === 'nho') {
      const where = sent ? ` (#${sent.seq}, lúc ${dateTime(sent.at)})` : ''
      const button = el('button', { type: 'button', className: CLS.forget, textContent: 'Quên mốc đã nhớ trên máy này' })
      // Two steps and no browser dialog (window.confirm can silently return false in in-app browsers): the first press
      // only explains what forgetting costs and offers the button that really does it.
      button.addEventListener('click', () => {
        const confirm = el('button', { type: 'button', className: CLS.forget, textContent: 'Xóa mốc và kiểm tra lại' })
        confirm.addEventListener('click', forget)
        button.replaceWith(
          text(CLS.note, 'Sau khi xóa, máy này không còn so được với lần kiểm tra trước: nếu sổ thật sự đã bị thay đổi, trang có thể báo Hợp lệ. Chỉ xóa khi đơn vị cấp xác nhận đã cài lại hệ thống.'),
          confirm)
        confirm.focus()
      })
      card.append(box(CLS.reason, text(CLS.note, `Sổ ghi khác với lần kiểm tra trước trên máy này${where}. Sổ có thể đã bị thay đổi: đề nghị liên hệ đơn vị cấp.`), button))
    }
  }
  const strip = box(`${CLS.verdict} ${TONE.bad.edge}`, verdictCell('bad', STATUS_ICON['khong-xac-minh'], 'Trong sổ ghi của đơn vị cấp', STATUS_WORD['khong-xac-minh'], ['Chưa thể xác nhận văn bản này.']))
  out.append(heading('Kiểm tra văn bản', '', null), strip, card)
  return out
}

function missing(id: string): HTMLElement {
  const out = el('section', { className: CLS.shell })
  out.dataset.status = 'khong-ton-tai'
  out.dataset.tone = toneOf('document', 'khong-ton-tai')
  out.append(
    heading('Kiểm tra văn bản', 'Mã', id),
    box(CLS.alert,
      el('span', { className: `${CLS.badge} ${TONE.bad.badge}` }, icon('circleAlert', 'size-5.5')),
      box('', text(`${CLS.vt} ${TONE.bad.text}`, 'Không có trong sổ ghi'), text('mt-1 text-steel', 'Mã này không có trong sổ ghi của đơn vị nào trên hệ thống.'))),
    box(CLS.card, steps('Kiểm tra lại', ['So mã trên giấy với mã ở trên, từng ký tự.', 'Quét lại mã QR thay vì gõ tay đường dẫn.', 'Vẫn không thấy: giấy có thể là giả, hãy hỏi đơn vị cấp.'])),
    text(CLS.noteSmall, 'Không có gì để đối chiếu file, nên khung tải file không hiện.'))
  return out
}

// The "Sổ ghi" row: what the paper anchor and the remembered one said about the ledger.
function ledgerNote(doc: VerifyDoc, moc: string | null): string {
  const paper = doc.moc_khop ? `Khớp mốc trên giấy${moc ? ` (#${moc.split('.')[0]})` : ''}` : 'Đường dẫn không kèm mốc sổ ghi, chỉ kiểm được trạng thái'
  return doc.nho_khop ? `${paper} · khớp lần kiểm tra trước trên máy này` : paper
}
// The verdict's sub line under the status word.
function statusSub(doc: VerifyDoc): string {
  const anchor = doc.moc_khop ? 'khớp mốc in trên giấy' : 'chỉ kiểm được trạng thái'
  if (doc.status === 'da-thu-hoi') return `Thu hồi lúc ${dateTime(doc.revoked_at)}${doc.replaced_by ? ' · đã có bản thay thế' : ''}`
  if (doc.status === 'het-han') return `Hết hạn từ ${date(doc.expires_at)} · ${anchor}`
  return `${doc.expires_at ? `Còn hạn đến ${date(doc.expires_at)}` : 'Không đặt hạn'} · ${anchor}`
}

// What the right half of the page says for the file in its current state.
type FileView = { tone: Tn; icon: string; title: string; sub: Node[]; join: Tn; knot: string; pane: Tn; edge: Tn; res: { title: string; sub: Node[] } | null }
const words = (s: string): Node[] => [document.createTextNode(s)]
function fileView(doc: VerifyDoc, s: FileState, live: boolean, canCompare: boolean): FileView {
  const idle = (sub: Node[]): FileView => ({ tone: 'neutral', icon: 'file', title: 'Chưa đối chiếu', sub, join: 'neutral', knot: 'swap', pane: 'neutral', edge: 'neutral', res: null })
  if (s.phase === 'hashing') return { ...idle(words('Đang tính dấu vân tay của file.')), title: 'Đang đối chiếu' }
  if (s.phase === 'none') {
    if (!canCompare) return idle(words('Không đối chiếu được file trên địa chỉ này.'))
    return idle(both('Thả file vào khung bên phải để biết file có bị sửa không', 'Chọn file ở cuối trang nếu bạn nhận được bản PDF'))
  }
  if (s.match === null) {
    return { tone: 'bad', icon: 'x', title: 'Đã bị thay đổi', sub: words('Không giống bản nào đơn vị cấp đã ghi vào sổ'), join: 'bad', knot: 'x', pane: 'bad', edge: 'bad',
      res: { title: 'File đã bị thay đổi', sub: words('Chỉ cần sửa một chữ, dấu vân tay đã khác hoàn toàn.') } }
  }
  const what = s.match === 'pdf' ? 'bản đã cấp' : 'tệp gốc đã duyệt'
  if (live) {
    return { tone: 'good', icon: 'check', title: `Trùng khớp ${what}`, join: 'good', knot: 'check', pane: 'good', edge: 'good',
      sub: words(s.match === 'pdf' ? 'Từng byte giống bản PDF đơn vị cấp đã ghi vào sổ' : 'Từng byte giống tệp gốc mà quy trình đã duyệt'),
      res: { title: s.match === 'pdf' ? 'Trùng khớp bản PDF đã cấp' : 'Trùng khớp tệp gốc đã duyệt', sub: words(s.match === 'pdf' ? 'Dấu vân tay giống hệt dòng “Bản PDF đã cấp” trong sổ ghi.' : 'Đây là tệp quy trình đã phê duyệt trước khi in thành PDF.') } }
  }
  const gone = doc.status === 'da-thu-hoi' ? 'đã bị thu hồi' : 'đã hết hạn'
  const next: Node[] = doc.replaced_by
    ? [...words('Hãy dùng bản thay thế '), el('a', { href: `/v/${doc.replaced_by}`, className: CLS.link, textContent: docCode(doc.replaced_by, doc.issued_at) }), ...words('.')]
    : words('Hãy liên hệ đơn vị cấp để có bản còn giá trị.')
  return { tone: 'wait', icon: 'alert', title: `Đúng ${what}, nhưng hết giá trị`, join: 'good', knot: 'check', pane: 'neutral', edge: toneName(doc.status),
    sub: words(`File không bị sửa, nhưng văn bản này ${gone}`), res: { title: `Đúng ${what}, nhưng ${gone}`, sub: next } }
}

const sha256 = async (file: File): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')

// Answer for a document the ledger knows (hop-le, het-han, da-thu-hoi): the ledger record on the left, the visitor's
// file on the right. The file never leaves the browser: only its SHA-256 is compared with the ledger.
function render(doc: VerifyDoc, ctx: VerifyCtx): HTMLElement {
  dropTarget = null
  setOrg(null)
  if (doc.status === 'khong-xac-minh') return mismatch(doc, ctx)
  if (doc.status === 'khong-ton-tai') return missing(ctx.id)
  setOrg(doc.org_name)
  const live = doc.status === 'hop-le'
  const pdf = doc.pdf_sha256 ?? null
  const source = doc.source_sha256 ?? null
  // crypto.subtle only exists in a secure context (HTTPS or localhost), not on a LAN http:// address.
  const canHash = !!globalThis.crypto?.subtle
  const comparable = canHash && !!(pdf || source)

  const out = el('section', { className: CLS.shell })
  out.dataset.status = doc.status
  out.dataset.tone = toneOf('document', doc.status)

  // Verdict strip: the ledger on the left, the file on the right (a status region, so a verdict is announced).
  const rightCell = box('')
  rightCell.setAttribute('role', 'status')
  const strip = box(`${CLS.verdict} ${TONE.neutral.edge}`,
    verdictCell(toneName(doc.status), STATUS_ICON[doc.status], 'Trong sổ ghi của đơn vị cấp', STATUS_WORD[doc.status] ?? doc.status, [statusSub(doc)]), rightCell)

  // Left pane: the ledger record.
  const holder: [string, string][] = doc.holder_name ? [['Người nhận', doc.holder_name]]
    : doc.name_short ? [['Người nhận', doc.name_short], ['Mã người nhận', `******${doc.student_tail}`]]
    : [['Người nhận', 'Không có thông tin']]
  const dl = el('dl', { className: CLS.details })
  const row = (k: string, v: Node | string, cls = '') => dl.append(el('dt', { className: CLS.dt, textContent: k }), el('dd', { className: `${CLS.dd} ${cls}` }, v))
  row('Loại văn bản', doc.doc_type_label!)
  for (const [k, v] of holder) row(k, v)
  row('Đơn vị cấp', doc.org_name!)
  row('Ngày cấp', date(doc.issued_at))
  row('Hạn dùng', date(doc.expires_at))
  row('Sổ ghi', ledgerNote(doc, ctx.moc), doc.moc_khop ? CLS.ok : '')
  if (doc.revoked_at) row('Thu hồi lúc', dateTime(doc.revoked_at), CLS.gone)
  // The revocation's kind only (the note stays inside), and the paper that replaced this one or that this one replaced.
  if (doc.revoke_kind) row('Lý do thu hồi', doc.revoke_kind)
  for (const [k, id] of [['Thay bằng', doc.replaced_by], ['Cấp lại thay cho', doc.replaces]] as [string, string | null | undefined][]) {
    if (id) row(k, el('a', { href: `/v/${id}`, className: CLS.link, textContent: `${docCode(id, doc.issued_at)} →` }))
  }
  // The fingerprints the ledger holds; the row the file matched turns green.
  const ledgerHashes = (match: 'pdf' | 'source' | null): HTMLElement => {
    const rows: [string, string, 'pdf' | 'source'][] = []
    if (pdf) rows.push(['Bản PDF đã cấp', pdf, 'pdf'])
    if (source) rows.push(['Tệp gốc đã duyệt', source, 'source'])
    const fp = box(CLS.fp, box(CLS.fpHead, el('span', { textContent: 'Dấu vân tay đã ghi trong sổ (SHA-256)' }), match ? el('span', { className: CLS.ok, textContent: 'khớp với file của bạn' }) : ''))
    for (const [label, hex, key] of rows) {
      const hit = match === key
      fp.append(box(CLS.fpRow, el('span', { className: hit ? `${CLS.fpLabel} ${CLS.ok}` : CLS.fpLabel, textContent: label }), hashEl(hex, null, hit ? CLS.ok : '')))
    }
    return fp
  }
  let ledgerBox = ledgerHashes(null)
  const leftPane = el('section', { className: `${CLS.pane} ${TONE.neutral.edge}` },
    box(CLS.paneHead, box(CLS.paneTitle, icon('book', 'size-4.5 text-steel'), 'Sổ ghi của đơn vị cấp'), ctx.moc ? el('span', { className: CLS.paneSrc, textContent: 'từ mã QR' }) : ''),
    dl, ...(pdf || source ? [ledgerBox] : []))

  // Connector between the panes.
  const line = el('span', { className: `${CLS.joinLine} ${TONE.neutral.line}` })
  const knot = el('span', { className: `${CLS.knot} ${TONE.neutral.knot}` })
  const join = box(CLS.join, line, knot)

  // Right pane: the visitor's file. The input stays; only the body below it is redrawn.
  const input = el('input', { type: 'file', id: 'pdf', className: 'sr-only', tabIndex: -1 })
  const choose = () => input.click()
  const changeSlot = el('span')
  const body = box('flex flex-1 flex-col gap-4')
  const privacy = el('span')
  const rightPane = el('section', { className: `${CLS.pane} ${TONE.neutral.edge}` },
    box(CLS.paneHead, box(CLS.paneTitle, icon('file', 'size-4.5 text-steel'), 'File bạn đang có'), changeSlot), body,
    box(CLS.privacy, icon('lock', 'mt-0.5 size-3.5 text-green'), privacy), input)

  let zone: HTMLElement | null = null
  let zoneTitle: HTMLElement | null = null
  let state: FileState = { phase: 'none' }
  let token = 0

  const tile = (name: string): HTMLElement => {
    const { ext } = fileKind(name)
    return box(CLS.tile, icon('file', 'size-8'), ext ? el('span', { className: CLS.tileExt, textContent: ext }) : '')
  }
  const fileRow = (file: File, extra: (Node | string)[]): { row: HTMLElement; meta: HTMLElement } => {
    const meta = text(CLS.fmeta, [fileKind(file.name).label, formatSize(file.size)].filter(Boolean).join(' · '))
    return { meta, row: box(CLS.file, box(CLS.thumb, tile(file.name)), box('min-w-0 flex-1', text(CLS.fname, file.name), meta, ...extra)) }
  }
  const dropZone = (): HTMLElement => {
    zoneTitle = el('span', { className: CLS.desk, textContent: 'Kéo file PDF vào đây' })
    const button = el('button', { type: 'button', className: CLS.primary }, icon('upload', 'size-4'), ...both('Chọn file', 'Chọn file từ máy'))
    button.addEventListener('click', choose)
    zone = box(CLS.zone,
      el('span', { className: CLS.zoneIcon }, icon('upload', 'size-6')),
      el('p', { className: CLS.zoneTitle }, zoneTitle, el('span', { className: CLS.mob, textContent: 'Bạn nhận được bản PDF?' })),
      el('p', { className: CLS.zoneText }, ...both('Bản PDF bạn nhận được qua email, Zalo… hoặc tệp gốc đơn vị đã duyệt.', 'Chọn file để kiểm tra file có bị sửa sau khi cấp không.')),
      button, text(CLS.hint, 'hoặc thả ở bất kỳ đâu trên trang'))
    return zone
  }
  const disabledZone = (title: string, why: (Node | string)[]): HTMLElement[] => [
    box(CLS.zoneOff, el('span', { className: CLS.zoneIconOff }, icon('lock', 'size-6')), text('font-semibold', title)),
    el('p', { className: CLS.noteSmall }, ...why)]

  const paint = (s: FileState) => {
    state = s
    zone = null
    zoneTitle = null
    const v = fileView(doc, s, live, comparable)
    strip.className = `${CLS.verdict} ${TONE[v.edge].edge}`
    rightCell.replaceChildren(verdictCell(v.tone, v.icon, 'File bạn đang có', v.title, v.sub))
    line.className = `${CLS.joinLine} ${TONE[v.join].line}`
    knot.className = `${CLS.knot} ${TONE[v.join].knot}`
    knot.replaceChildren(icon(v.knot, v.knot === 'swap' ? 'size-4.5' : 'size-5'))
    rightPane.className = `${CLS.pane} ${TONE[v.pane].edge}`
    changeSlot.replaceChildren()
    privacy.textContent = s.phase === 'none' ? 'File chỉ được đọc ngay trên máy bạn để tính dấu vân tay, không tải lên máy chủ.' : 'File không rời máy bạn.'
    const nextLedger = ledgerHashes(s.phase === 'done' ? s.match : null)
    ledgerBox.replaceWith(nextLedger)
    ledgerBox = nextLedger

    if (s.phase === 'none') {
      if (!canHash) body.replaceChildren(...disabledZone('Chưa đối chiếu được trên địa chỉ này', ['Trình duyệt chỉ cho tính dấu vân tay khi trang mở bằng ', el('span', { className: CLS.chip, textContent: 'https://' }), '. Hãy quét lại mã QR, hoặc mở đúng đường dẫn in trên giấy.']))
      else if (!comparable) body.replaceChildren(...disabledZone('Chưa đối chiếu được', [NO_REF]))
      else body.replaceChildren(dropZone())
      return
    }
    const change = el('button', { type: 'button', className: CLS.secondary }, icon('swap', 'size-3.5'), 'Đổi file')
    change.addEventListener('click', choose)
    changeSlot.append(change)
    if (s.phase === 'hashing') {
      body.replaceChildren(fileRow(s.file, []).row, box('', text('mb-1.5 text-micro text-fog', 'Đang tính dấu vân tay…'), box(CLS.bar, box(CLS.barFill))), text(CLS.noteSmall, 'Trang vẫn dùng được trong lúc chờ. Kết luận chỉ hiện khi tính xong.'))
      return
    }
    const r = v.res!
    const resBox = box(`${CLS.res} ${TONE[v.tone].box}`, icon(v.icon, 'mt-0.5 size-4.5'), box('min-w-0', text(CLS.resTitle, r.title), el('p', { className: CLS.resText }, ...r.sub)))
    const { row, meta } = fileRow(s.file, [box('mt-3.5', resBox)])
    const slot = row.firstElementChild as HTMLElement
    // The thumbnail replaces the tile when pdf.js is done (never, when it fails: the verdict does not depend on it).
    s.thumb?.then((t) => {
      if (!t || state !== s) return
      t.canvas.className = CLS.thumbCanvas
      slot.replaceChildren(t.canvas)
      meta.textContent = [fileKind(s.file.name).label, formatSize(s.file.size), `${t.pages} trang`].filter(Boolean).join(' · ')
    })
    // Groups of the file's hash are compared with the ledger row it matched (on a mismatch, the first ledger row).
    const ref = fingerprintGroups((s.match === 'source' ? source : pdf ?? source)!)
    const flags = fingerprintGroups(s.hex).map((g, i) => g === ref[i])
    const mine = box(CLS.fp,
      box(CLS.fpHead, el('span', { textContent: 'Dấu vân tay của file này' }), el('span', { className: s.match ? CLS.ok : TONE.bad.text, textContent: s.match ? 'giống sổ ghi' : 'khác sổ ghi' })),
      box(CLS.fpRow, el('span', { className: CLS.fpLabel, textContent: 'SHA-256' }), hashEl(s.hex, flags)))
    body.replaceChildren(row, mine)
    if (!s.match) body.append(steps('Nên làm gì tiếp', ['Xin người gửi bản PDF tải trực tiếp từ hệ thống, không qua chỉnh sửa hay in lại.', `Nếu vẫn khác, liên hệ ${doc.org_name} và đọc mã ${docCode(ctx.id, doc.issued_at)}.`]))
  }

  const compare = async (file: File | undefined) => {
    if (!file || !file.size || !comparable) return // nothing, an empty file or a dropped non-file: ignored
    const mine = ++token
    const prev: FileState = state.phase === 'hashing' ? { phase: 'none' } : state
    paint({ phase: 'hashing', file })
    // A PDF also gets a first-page thumbnail; it never blocks or changes the verdict.
    const thumb = isPdf(file.name) ? renderPdfThumb(file).catch(() => null) : null
    try {
      const hex = await sha256(file)
      if (mine !== token) return // a newer file overtook this one: only the latest result shows
      paint({ phase: 'done', file, hex, match: hex === pdf ? 'pdf' : hex === source ? 'source' : null, thumb })
    } catch {
      if (mine === token) paint(prev) // unreadable (a folder, a file that vanished): back to what was shown
    }
  }
  input.addEventListener('change', () => { void compare(input.files?.[0]); input.value = '' })
  if (comparable) {
    dropTarget = {
      compare,
      over: (on) => {
        if (!zone || !zoneTitle) return
        zone.className = on ? CLS.zoneOver : CLS.zone
        zoneTitle.textContent = on ? 'Thả file để đối chiếu' : 'Kéo file PDF vào đây'
      },
    }
  }

  paint(state)
  out.append(heading(doc.template_label || doc.doc_type_label || 'Kiểm tra văn bản', 'Mã văn bản', docCode(ctx.id, doc.issued_at)), strip, box(CLS.cols, leftPane, join, rightPane))
  return out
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
    root!.replaceChildren(render(result, { id, sent, moc: mocs.length === 1 ? mocs[0] : null, forget: () => { forgetMemory(storage); main() } }))
  } catch (e) {
    if (mine !== latest) return
    dropTarget = null
    setOrg(null)
    root!.replaceChildren(box(CLS.error, icon('circleAlert', 'mt-0.5 size-4.5'), el('p', { role: 'alert', textContent: (e as Error).message })))
  }
}

main()
