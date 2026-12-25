// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto'
import type { BinaryLike } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PDFDocument, degrees, rgb } from 'pdf-lib'
import type { PDFFont, PDFPage } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import QRCode from 'qrcode'
import { formatAnchor } from './anchors.ts'
import { docCode } from './code.ts'
import { templateNumber, templateTitle } from '../workflow/templates.ts'
import { ORG_NAME } from '../org/config.ts'
import { DEFAULT_TERMS, t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import type { CertificateInput, FontLike, FooterText, LedgerAnchor, RecordInput, RenderDocumentCtx } from './types.ts'

const FONT_PATH = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const FONT_BOLD_PATH = process.env.FONT_BOLD_PATH ?? FONT_PATH.replace(/Regular\.ttf$/, 'Bold.ttf')
const TIME_ZONE = 'Asia/Ho_Chi_Minh'
const PAGE = { width: 595.28, height: 841.89 } // A4 in points
const MARGIN = 64

// `anchor` ({ seq, hash }) is the ledger line the paper was issued against; the QR link carries it as ?moc=.
export const verifyUrl = (id: string, publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:9080', anchor: LedgerAnchor | null = null): string =>
  `${publicUrl}/v/${id}${anchor ? `?moc=${formatAnchor(anchor)}` : ''}`

// What the footer says: the QR link (with the anchor), the printed link (without it, easier to read and type),
// the long code the check asks for, the short one the lists show and, when there is an anchor, its human-readable line.
export function footerText(id: string, issuedAt: string | Date, anchor: LedgerAnchor | null = null, publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:9080', terms: Partial<Terms> = DEFAULT_TERMS): FooterText {
  const [seq, hash] = anchor ? formatAnchor(anchor).split('.') : []
  return {
    qrUrl: verifyUrl(id, publicUrl, anchor),
    url: verifyUrl(id, publicUrl),
    code: `Mã ${t(terms, 'vanBan')}: ${id}`,
    short: `Mã rút gọn: ${docCode(id, issuedAt)}`,
    anchor: anchor ? `Dấu kiểm tra: #${seq} · ${hash}` : null,
  }
}

export const sha256Hex = (bytes: BinaryLike): string => createHash('sha256').update(bytes).digest('hex')

// A 'YYYY-MM-DD' string is a calendar date; a Date is an instant shown in Vietnam time.
export function formatDate(value: string | Date): string {
  if (typeof value === 'string') return value.slice(0, 10).split('-').reverse().join('/')
  return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' }).format(value)
}

const wrap = (text: string, font: FontLike, size: number, maxWidth: number): string[] => breakLines(text, (s) => font.widthOfTextAtSize(s, size), maxWidth)

// Whole fonts, not subsets: the subsetter drops glyphs from the pinned Noto Serif, and a person has to read this paper.
const embedFonts = async (pdf: PDFDocument): Promise<PDFFont[]> => Promise.all([FONT_PATH, FONT_BOLD_PATH].map(async p => pdf.embedFont(await readFile(p), { subset: false })))

const NAME_SIZE = 13
const graphemes = new Intl.Segmenter('vi', { granularity: 'grapheme' })

// Words, and inside a word too long for a line, letters: a name need not have spaces, a hash has none.
export function breakLines(text: string, widthOf: (s: string) => number, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (widthOf(next) <= maxWidth) { line = next; continue }
    if (line) lines.push(line)
    line = ''
    if (widthOf(word) <= maxWidth) { line = word; continue }
    for (const { segment } of graphemes.segment(word)) {
      if (line && widthOf(line + segment) > maxWidth) { lines.push(line); line = '' }
      line += segment
    }
  }
  return [...lines, line]
}

// At most 2 lines inside the margins, lowering the size only as far as that needs: 10 pt is enough for any 100 letters
// of Vietnamese. Letters such as 100 W need less (1067 pt at 10 pt, two lines hold 935), and for a name sealed on a paper
// leaving the page or losing letters is worse than small print, so there is no floor. Widths scale with the size, so this
// ends for any name: below a quarter point the size halves, because a fixed step would reach zero.
export function fitOrgName(name: string, font: FontLike, maxWidth: number): { size: number; lines: string[] } {
  for (let size = NAME_SIZE; ; size = size > 0.25 ? size - 0.25 : size / 2) {
    const widthOf = (s: string) => font.widthOfTextAtSize(s, size)
    const lines = breakLines(name, widthOf, maxWidth)
    // Every line too: a single letter wider than the line stays on it whole.
    if (lines.length <= 2 && lines.every((line) => widthOf(line) <= maxWidth)) return { size, lines }
  }
}

const NAME_LINES_Y = [725, 708]

function drawOrgName(page: PDFPage, font: PDFFont, name: string): void {
  const { size, lines } = fitOrgName(name, font, PAGE.width - 2 * MARGIN)
  lines.forEach((line, i) => page.drawText(line, { x: (PAGE.width - font.widthOfTextAtSize(line, size)) / 2, y: NAME_LINES_Y[i], size, font }))
}

export async function renderCertificate({ id, orgName = ORG_NAME, terms = DEFAULT_TERMS, student, docTypeLabel, purpose, issuedAt, expiresAt, approvedBy, approverTitle, anchor }: CertificateInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await embedFonts(pdf)
  const page = pdf.addPage([PAGE.width, PAGE.height])
  const center = (text: string, y: number, size: number, font = regular) =>
    page.drawText(text, { x: (PAGE.width - font.widthOfTextAtSize(text, size)) / 2, y, size, font })
  const contentWidth = PAGE.width - 2 * MARGIN

  center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 780, 12, bold)
  center('Độc lập - Tự do - Hạnh phúc', 763, 12, bold)
  page.drawLine({ start: { x: 215, y: 756 }, end: { x: 380, y: 756 }, thickness: 0.7 })
  drawOrgName(page, bold, orgName)
  center('GIẤY XÁC NHẬN SINH VIÊN', 670, 18, bold)
  center(docTypeLabel, 648, 12)

  let y = 600
  const row = (label: string, value: unknown) => {
    page.drawText(label, { x: MARGIN, y, size: 12, font: regular })
    // CSV-imported students may lack class, faculty or birth date: print an empty value.
    const lines = wrap(String(value ?? ''), bold, 12, contentWidth - 150)
    lines.forEach((l, i) => page.drawText(l, { x: MARGIN + 150, y: y - i * 17, size: 12, font: bold }))
    y -= 24 + (lines.length - 1) * 17
  }
  page.drawText(`${orgName} xác nhận:`, { x: MARGIN, y: y + 6, size: 12, font: regular })
  y -= 22
  row('Họ và tên:', student.full_name)
  row(`${templateNumber('giay-xac-nhan')}:`, student.student_id)
  row('Ngày sinh:', student.birth_date && formatDate(student.birth_date))
  row('Lớp:', student.class_name)
  row('Khoa:', student.faculty)
  page.drawText('Hiện là sinh viên của trường.', { x: MARGIN, y, size: 12, font: regular })
  y -= 24
  row('Mục đích:', purpose)
  row('Ngày cấp:', formatDate(issuedAt))
  row('Có giá trị đến hết ngày:', formatDate(expiresAt))
  y -= 10
  page.drawText(`${T(terms, 'nguoiDuyet')}:`, { x: PAGE.width - MARGIN - 160, y, size: 12, font: regular })
  y -= 20
  for (const [text, size, font] of [[approvedBy, 12, bold], [approverTitle ?? '', 11, regular]] as const) {
    for (const line of text ? wrap(text, font, size, 160) : []) { page.drawText(line, { x: PAGE.width - MARGIN - 160, y, size, font }); y -= 15 }
  }

  await drawQrFooter(pdf, page, regular, bold, id, issuedAt, anchor, terms)

  return pdf.save()
}

const DATE_TIME: Intl.DateTimeFormatOptions = { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
export const formatDateTime = (value: string | number | Date): string => new Intl.DateTimeFormat('en-GB', DATE_TIME).format(new Date(value)).replace(',', '')

const MAX_VALUE = 500
const DECISIONS: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }

async function drawQrFooter(pdf: PDFDocument, page: PDFPage, regular: PDFFont, bold: PDFFont, id: string, issuedAt: string | Date, anchor: LedgerAnchor | null | undefined, terms: Partial<Terms>): Promise<void> {
  const text = footerText(id, issuedAt, anchor, undefined, terms)
  const qr = await pdf.embedPng(await QRCode.toBuffer(text.qrUrl, { margin: 1, width: 320, errorCorrectionLevel: 'M' }))
  const qrSize = 110
  page.drawImage(qr, { x: MARGIN, y: MARGIN, width: qrSize, height: qrSize })
  const textX = MARGIN + qrSize + 14
  page.drawText('Kiểm tra tính xác thực tại:', { x: textX, y: MARGIN + 97, size: 10, font: regular })
  wrap(text.url, regular, 10, PAGE.width - MARGIN - textX).forEach((l, i) =>
    page.drawText(l, { x: textX, y: MARGIN + 82 - i * 12, size: 10, font: bold, color: rgb(0.1, 0.2, 0.6) }))
  // Every line stays within the QR's height, also under an address of three lines.
  // A 40-character word beside a 36-character code would leave the page.
  const codeSize = Math.min(9, 9 * (PAGE.width - MARGIN - textX) / regular.widthOfTextAtSize(text.code, 9))
  page.drawText(text.code, { x: textX, y: MARGIN + 40, size: codeSize, font: regular })
  page.drawText(text.short, { x: textX, y: MARGIN + 26, size: 9, font: regular })
  if (text.anchor) page.drawText(text.anchor, { x: textX, y: MARGIN + 12, size: 9, font: regular })
}

// Any process: every start-form field in BPMN order, the approval trail and the QR. No per-process code.
// shortcut: characters outside Noto Serif (emoji, CJK) print as boxes; add a fallback font if users need them.
export async function renderRecord({ id, orgName = ORG_NAME, printNationalHeader = true, terms = DEFAULT_TERMS, title, processName, fields, trail, exception, sourceSha256, issuedAt, expiresAt, requester, anchor }: RecordInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await embedFonts(pdf)
  let page = pdf.addPage([PAGE.width, PAGE.height])
  const center = (text: string, y: number, size: number, font = regular) =>
    page.drawText(text, { x: (PAGE.width - font.widthOfTextAtSize(text, size)) / 2, y, size, font })
  if (printNationalHeader) {
    center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 780, 12, bold)
    center('Độc lập - Tự do - Hạnh phúc', 763, 12, bold)
    page.drawLine({ start: { x: 215, y: 756 }, end: { x: 380, y: 756 }, thickness: 0.7 })
  }
  drawOrgName(page, bold, orgName)
  center(title, 680, 16, bold)
  center(processName, 660, 12)

  let y = 620
  const labelWidth = 170
  const valueWidth = PAGE.width - 2 * MARGIN - labelWidth
  // The QR footer needs the bottom of the last page; start a new page instead of writing into it.
  const room = (lines: number) => {
    if (y - lines * 17 >= MARGIN + 130) return
    page = pdf.addPage([PAGE.width, PAGE.height])
    y = PAGE.height - MARGIN
  }
  const row = (label: string, value: unknown) => {
    const text = String(value ?? '').trim()
    if (!text) return // a line without a value looks like a mistake on a paper
    const lines = wrap(text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text, bold, 11, valueWidth)
    room(lines.length)
    page.drawText(label, { x: MARGIN, y, size: 11, font: regular })
    lines.forEach((l, i) => page.drawText(l, { x: MARGIN + labelWidth, y: y - i * 15, size: 11, font: bold }))
    y -= 20 + (lines.length - 1) * 15
  }
  const heading = (text: string) => { room(2); y -= 6; page.drawText(text, { x: MARGIN, y, size: 12, font: bold }); y -= 22 }

  if (requester) {
    row(`Người ${t(terms, 'deNghi')}:`, requester.name)
    row(`${T(terms, 'donVi')}:`, requester.unit)
  }
  heading(`Nội dung ${t(terms, 'hoSo')}`)
  for (const f of fields) row(`${f.name}:`, f.id === 'attachment' ? String(f.value ?? '').split('/').pop() : f.value)
  if (sourceSha256) row('Mã băm tệp gốc (SHA-256):', sourceSha256)
  heading('Các cấp đã duyệt')
  for (const s of trail) {
    const who = [s.byName || s.by, s.byTitle].filter(Boolean).join(', ')
    row(`${s.step}:`, `${DECISIONS[s.decision] ?? s.decision} · ${who} · ${formatDateTime(s.at)}${s.comment ? ` · ${s.comment}` : ''}`)
  }
  if (exception) row('Lý do vẫn duyệt:', exception)
  row('Ngày cấp:', formatDate(issuedAt))
  row('Có giá trị đến hết ngày:', formatDate(expiresAt))

  await drawQrFooter(pdf, page, regular, bold, id, issuedAt, anchor, terms)
  return pdf.save()
}

// A copy of a revoked paper says so on every page: whoever is handed it may never open the address under the QR. The stored file keeps the bytes
// the ledger sealed. kind: the public part of the reason (routes.ts LOAI_THU_HOI).
export async function stampRevoked(bytes: ArrayBuffer | Uint8Array, { at, kind, replacedBy, terms = DEFAULT_TERMS }: { at: string | Date; kind?: string | null; replacedBy?: string | null; terms?: Partial<Terms> }): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes)
  pdf.registerFontkit(fontkit)
  const [, bold] = await embedFonts(pdf)
  const red = rgb(0.75, 0.1, 0.1)
  const line = `${T(terms, 'vanBan')} đã bị thu hồi ngày ${formatDate(new Date(at))}${kind ? ` (${kind.toLocaleLowerCase('vi')})` : ''}, không còn giá trị.${replacedBy ? ` Bản thay thế: ${verifyUrl(replacedBy)}` : ''}`
  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize()
    page.drawText('ĐÃ THU HỒI', { x: width / 2 - 165, y: height / 2 - 165, size: 78, font: bold, color: red, opacity: 0.22, rotate: degrees(45) })
    wrap(line, bold, 9, width - 2 * MARGIN).forEach((text, i) => page.drawText(text, { x: MARGIN, y: height - 22 - i * 12, size: 9, font: bold, color: red }))
  }
  return pdf.save()
}

export async function renderDocument(template: string, ctx: RenderDocumentCtx): Promise<Uint8Array> {
  if (template === 'giay-xac-nhan') {
    return renderCertificate({ id: ctx.id, orgName: ctx.orgName, terms: ctx.terms, student: ctx.student!, docTypeLabel: ctx.docLabel!, purpose: ctx.purpose!,
      issuedAt: ctx.issuedAt, expiresAt: ctx.expiresAt, approvedBy: ctx.approvedBy!, approverTitle: ctx.approverTitle, anchor: ctx.anchor })
  }
  if (!templateTitle(template)) throw new Error(`unknown document template ${template}`)
  return renderRecord({ ...ctx, title: templateTitle(template)! })
}
