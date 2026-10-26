// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import QRCode from 'qrcode'

const FONT_PATH = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const FONT_BOLD_PATH = process.env.FONT_BOLD_PATH ?? FONT_PATH.replace(/Regular\.ttf$/, 'Bold.ttf')
export const SCHOOL_NAME = process.env.SCHOOL_NAME ?? 'TRƯỜNG ĐẠI HỌC DX-OS (BẢN DEMO)'
const TIME_ZONE = 'Asia/Ho_Chi_Minh'
const PAGE = { width: 595.28, height: 841.89 } // A4 in points
const MARGIN = 64

export const verifyUrl = (id, publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:8000') => `${publicUrl}/v/${id}`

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

export async function renderCertificate({ id, schoolName = SCHOOL_NAME, student, docTypeLabel, purpose, issuedAt, expiresAt, approvedBy }) {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const [regular, bold] = await Promise.all([
    pdf.embedFont(await readFile(FONT_PATH), { subset: true }),
    pdf.embedFont(await readFile(FONT_BOLD_PATH), { subset: true })
  ])
  const page = pdf.addPage([PAGE.width, PAGE.height])
  const center = (text, y, size, font = regular) =>
    page.drawText(text, { x: (PAGE.width - font.widthOfTextAtSize(text, size)) / 2, y, size, font })
  const contentWidth = PAGE.width - 2 * MARGIN

  center('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 780, 12, bold)
  center('Độc lập - Tự do - Hạnh phúc', 763, 12, bold)
  page.drawLine({ start: { x: 215, y: 756 }, end: { x: 380, y: 756 }, thickness: 0.7 })
  center(schoolName, 725, 13, bold)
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
  page.drawText(`${schoolName} xác nhận:`, { x: MARGIN, y: y + 6, size: 12, font: regular })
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

  const url = verifyUrl(id)
  const qr = await pdf.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 320, errorCorrectionLevel: 'M' }))
  const qrSize = 110
  page.drawImage(qr, { x: MARGIN, y: MARGIN, width: qrSize, height: qrSize })
  const textX = MARGIN + qrSize + 14
  page.drawText('Kiểm tra tính xác thực tại:', { x: textX, y: MARGIN + 80, size: 10, font: regular })
  wrap(url, regular, 10, PAGE.width - MARGIN - textX).forEach((l, i) =>
    page.drawText(l, { x: textX, y: MARGIN + 64 - i * 13, size: 10, font: bold, color: rgb(0.1, 0.2, 0.6) }))
  page.drawText(`Mã giấy: ${id}`, { x: textX, y: MARGIN + 14, size: 9, font: regular })

  return pdf.save()
}
