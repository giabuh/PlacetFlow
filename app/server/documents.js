// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import QRCode from 'qrcode'
import { formatAnchor } from './anchors.js'

const FONT_PATH = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const FONT_BOLD_PATH = process.env.FONT_BOLD_PATH ?? FONT_PATH.replace(/Regular\.ttf$/, 'Bold.ttf')
export const DEMO_DATA = process.env.DEMO_DATA !== 'false'
export const ORG_NAME = process.env.ORG_NAME || process.env.SCHOOL_NAME || (DEMO_DATA ? 'TRƯỜNG ĐẠI HỌC DX-OS (BẢN DEMO)' : '')
const TIME_ZONE = 'Asia/Ho_Chi_Minh'
const PAGE = { width: 595.28, height: 841.89 } // A4 in points
const MARGIN = 64

// `anchor` ({ seq, hash }) is the ledger line the paper was issued against; the QR link carries it as ?moc=.
export const verifyUrl = (id, publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:8000', anchor = null) =>
  `${publicUrl}/v/${id}${anchor ? `?moc=${formatAnchor(anchor)}` : ''}`

// What the footer says: the QR link (with the anchor), the printed link (without it, easier to read and type),
// the document code and, when there is an anchor, its human-readable line.
export function footerText(id, anchor = null, publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:8000') {
  const [seq, hash] = anchor ? formatAnchor(anchor).split('.') : []
  return {
    qrUrl: verifyUrl(id, publicUrl, anchor),
    url: verifyUrl(id, publicUrl),
    code: `Mã văn bản: ${id}`,
    anchor: anchor ? `Mốc sổ ghi: #${seq} · ${hash}` : null,
  }
}

export const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex')

// A 'YYYY-MM-DD' string is a calendar date; a Date is an instant shown in Vietnam time.
export function formatDate(value) {
  if (typeof value === 'string') return value.slice(0, 10).split('-').reverse().join('/')
  return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' }).format(value)
}

function wrap(text, font, size, maxWidth) {
  const lines = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && font.widthOfTextAtSize(next, size) > maxWidth) {
      lines.push(line)
      line = word
    } else line = next
  }
  return [...lines, line]
}

// Whole fonts, not subsets: the subsetter drops glyphs from the pinned Noto Serif, and a person has to read this paper.
const embedFonts = async pdf => Promise.all([FONT_PATH, FONT_BOLD_PATH].map(async p => pdf.embedFont(await readFile(p), { subset: false })))

export async function renderCertificate({ id, orgName = ORG_NAME, student, docTypeLabel, purpose, issuedAt, expiresAt, approvedBy, anchor }) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await embedFonts(pdf)
  const page = pdf.addPage([PAGE.width, PAGE.height])
  const center = (text, y, size, font = regular) =>
    page.drawText(text, { x: (PAGE.width - font.widthOfTextAtSize(text, size)) / 2, y, size, font })
  const contentWidth = PAGE.width - 2 * MARGIN

  center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 780, 12, bold)
  center('Độc lập - Tự do - Hạnh phúc', 763, 12, bold)
  page.drawLine({ start: { x: 215, y: 756 }, end: { x: 380, y: 756 }, thickness: 0.7 })
  center(orgName, 725, 13, bold)
  center('GIẤY XÁC NHẬN SINH VIÊN', 670, 18, bold)
  center(docTypeLabel, 648, 12)

  let y = 600
  const row = (label, value) => {
    page.drawText(label, { x: MARGIN, y, size: 12, font: regular })
    // CSV-imported students may lack class, faculty or birth date: print an empty value.
    const lines = wrap(String(value ?? ''), bold, 12, contentWidth - 150)
    lines.forEach((l, i) => page.drawText(l, { x: MARGIN + 150, y: y - i * 17, size: 12, font: bold }))
    y -= 24 + (lines.length - 1) * 17
  }
  page.drawText(`${orgName} xác nhận:`, { x: MARGIN, y: y + 6, size: 12, font: regular })
  y -= 22
  row('Họ và tên:', student.full_name)
  row('Mã số sinh viên:', student.student_id)
  row('Ngày sinh:', student.birth_date && formatDate(student.birth_date))
  row('Lớp:', student.class_name)
  row('Khoa:', student.faculty)
  page.drawText('Hiện là sinh viên của trường.', { x: MARGIN, y, size: 12, font: regular })
  y -= 24
  row('Mục đích:', purpose)
  row('Ngày cấp:', formatDate(issuedAt))
  row('Có giá trị đến hết ngày:', formatDate(expiresAt))
  y -= 10
  page.drawText('Người duyệt:', { x: PAGE.width - MARGIN - 160, y, size: 12, font: regular })
  page.drawText(approvedBy, { x: PAGE.width - MARGIN - 160, y: y - 20, size: 12, font: bold })

  await drawQrFooter(pdf, page, regular, bold, id, anchor)

  return pdf.save()
}

const DATE_TIME = { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
export const formatDateTime = (value) => new Intl.DateTimeFormat('en-GB', DATE_TIME).format(new Date(value)).replace(',', '')

const MAX_VALUE = 500
const DECISIONS = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }

async function drawQrFooter(pdf, page, regular, bold, id, anchor) {
  const text = footerText(id, anchor)
  const qr = await pdf.embedPng(await QRCode.toBuffer(text.qrUrl, { margin: 1, width: 320, errorCorrectionLevel: 'M' }))
  const qrSize = 110
  page.drawImage(qr, { x: MARGIN, y: MARGIN, width: qrSize, height: qrSize })
  const textX = MARGIN + qrSize + 14
  page.drawText('Kiểm tra tính xác thực tại:', { x: textX, y: MARGIN + 80, size: 10, font: regular })
  wrap(text.url, regular, 10, PAGE.width - MARGIN - textX).forEach((l, i) =>
    page.drawText(l, { x: textX, y: MARGIN + 64 - i * 13, size: 10, font: bold, color: rgb(0.1, 0.2, 0.6) }))
  // With an anchor the code moves up one line to make room; every line stays within the QR's height.
  page.drawText(text.code, { x: textX, y: MARGIN + (text.anchor ? 28 : 14), size: 9, font: regular })
  if (text.anchor) page.drawText(text.anchor, { x: textX, y: MARGIN + 14, size: 9, font: regular })
}

// Any process: every start-form field in BPMN order, the approval trail and the QR. No per-process code.
// shortcut: characters outside Noto Serif (emoji, CJK) print as boxes; add a fallback font if users need them.
export async function renderRecord({ id, orgName = ORG_NAME, title, processName, fields, trail, sourceSha256, issuedAt, expiresAt, extra = [], anchor }) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await embedFonts(pdf)
  let page = pdf.addPage([PAGE.width, PAGE.height])
  const center = (text, y, size, font = regular) =>
    page.drawText(text, { x: (PAGE.width - font.widthOfTextAtSize(text, size)) / 2, y, size, font })
  center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 780, 12, bold)
  center('Độc lập - Tự do - Hạnh phúc', 763, 12, bold)
  page.drawLine({ start: { x: 215, y: 756 }, end: { x: 380, y: 756 }, thickness: 0.7 })
  center(orgName, 725, 13, bold)
  center(title, 680, 16, bold)
  center(processName, 660, 12)

  let y = 620
  const labelWidth = 170
  const valueWidth = PAGE.width - 2 * MARGIN - labelWidth
  // The QR footer needs the bottom of the last page; start a new page instead of writing into it.
  const room = (lines) => {
    if (y - lines * 17 >= MARGIN + 130) return
    page = pdf.addPage([PAGE.width, PAGE.height])
    y = PAGE.height - MARGIN
  }
  const row = (label, value) => {
    const text = String(value ?? '')
    const lines = wrap(text.length > MAX_VALUE ? `${text.slice(0, MAX_VALUE)}…` : text, bold, 11, valueWidth)
    room(lines.length)
    page.drawText(label, { x: MARGIN, y, size: 11, font: regular })
    lines.forEach((l, i) => page.drawText(l, { x: MARGIN + labelWidth, y: y - i * 15, size: 11, font: bold }))
    y -= 20 + (lines.length - 1) * 15
  }
  const heading = (text) => { room(2); y -= 6; page.drawText(text, { x: MARGIN, y, size: 12, font: bold }); y -= 22 }

  heading('Nội dung hồ sơ')
  for (const f of fields) row(`${f.name}:`, f.id === 'attachment' ? String(f.value).split('/').pop() : f.value)
  if (sourceSha256) row('Mã băm tệp gốc (SHA-256):', sourceSha256)
  for (const [label, value] of extra) row(label, value)
  heading('Các cấp đã duyệt')
  for (const t of trail) row(`${t.step}:`, `${DECISIONS[t.decision] ?? t.decision} · ${t.by}${t.group ? ` (${t.group})` : ''} · ${formatDateTime(t.at)}${t.comment ? ` · ${t.comment}` : ''}`)
  row('Ngày cấp:', formatDate(issuedAt))
  row('Có giá trị đến hết ngày:', formatDate(expiresAt))

  await drawQrFooter(pdf, page, regular, bold, id, anchor)
  return pdf.save()
}

const TITLES = {
  'phieu-xac-nhan-chung': 'PHIẾU XÁC NHẬN KẾT QUẢ XỬ LÝ',
  'ban-hanh-de-cuong': 'PHIẾU BAN HÀNH ĐỀ CƯƠNG HỌC PHẦN',
  'phieu-phe-duyet': 'PHIẾU PHÊ DUYỆT TỜ TRÌNH',
}
// What each template is called where people read it: the catalog and the public verification page.
export const TEMPLATE_LABEL = {
  'giay-xac-nhan': 'Giấy xác nhận sinh viên',
  'phieu-xac-nhan-chung': 'Phiếu xác nhận kết quả xử lý',
  'ban-hanh-de-cuong': 'Phiếu ban hành đề cương học phần',
  'phieu-phe-duyet': 'Phiếu phê duyệt tờ trình',
}

export async function renderDocument(template, ctx) {
  if (template === 'giay-xac-nhan') {
    return renderCertificate({ id: ctx.id, student: ctx.student, docTypeLabel: ctx.docLabel, purpose: ctx.purpose,
      issuedAt: ctx.issuedAt, expiresAt: ctx.expiresAt, approvedBy: ctx.approvedBy, anchor: ctx.anchor })
  }
  if (!TITLES[template]) throw new Error(`unknown document template ${template}`)
  const extra = template === 'phieu-phe-duyet' && ctx.vars?.dm_con_lai !== undefined
    ? [['Định mức còn lại lúc duyệt:', `${Number(ctx.vars.dm_con_lai).toLocaleString('vi-VN')} đ`]] : []
  return renderRecord({ ...ctx, title: TITLES[template], extra })
}
