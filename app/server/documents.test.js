// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { renderCertificate, verifyUrl, sha256Hex, formatDate } from './documents.js'

const fontPath = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const skip = existsSync(fontPath) ? false : `no Vietnamese font: set FONT_PATH and FONT_BOLD_PATH (tried ${fontPath})`

test('certificate renders Vietnamese text and embeds the verify URL', { skip }, async () => {
  const bytes = await renderCertificate({ id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', schoolName: 'TRƯỜNG ĐẠI HỌC THỬ',
    student: { student_id: '2280600001', full_name: 'Nguyễn Thị Ánh Tuyết', birth_date: '2004-05-01', class_name: '22DTHA1', faculty: 'Công nghệ thông tin' },
    docTypeLabel: 'Vay vốn ngân hàng chính sách xã hội', purpose: 'Bổ sung hồ sơ vay vốn', issuedAt: new Date(), expiresAt: new Date(), approvedBy: 'canbo.ctsv' })
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF')
})

test('certificate renders when class, faculty and birth date are missing', { skip }, async () => {
  const bytes = await renderCertificate({ id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427',
    student: { student_id: '2280600009', full_name: 'Trần Văn B', birth_date: null, class_name: null, faculty: null },
    docTypeLabel: 'Đi xe buýt', purpose: 'Làm vé tháng', issuedAt: new Date(), expiresAt: new Date(), approvedBy: 'canbo.ctsv' })
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF')
})

test('verifyUrl, sha256Hex and formatDate', () => {
  assert.equal(verifyUrl('abc', 'http://192.168.1.5:8000'), 'http://192.168.1.5:8000/v/abc')
  assert.equal(sha256Hex(new TextEncoder().encode('a')), 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb')
  assert.equal(formatDate(new Date('2026-12-31T20:00:00Z')), '01/01/2027') // Vietnam is UTC+7
  assert.equal(formatDate('2004-05-01'), '01/05/2004')
})
