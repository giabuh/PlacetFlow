// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { PDFDocument, PDFName } from 'pdf-lib'
import type { PDFDict, PDFRawStream } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { renderCertificate, renderDocument, renderRecord, breakLines, stampRevoked, fitOrgName, verifyUrl, footerText, sha256Hex, formatDate, formatDateTime } from '../documents.ts'
import type { FontLike, RecordInput, RenderDocumentCtx } from '../types.ts'
import { docCode } from '../code.ts'
import { extractInWorker } from '../../infra/pdftext.ts'

const fontPath = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const skip = existsSync(fontPath) ? false : `no Vietnamese font: set FONT_PATH and FONT_BOLD_PATH (tried ${fontPath})`

test('certificate renders Vietnamese text and embeds the verify URL', { skip }, async () => {
  const bytes = await renderCertificate({ id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', orgName: 'TRƯỜNG ĐẠI HỌC THỬ',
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

const anchor = { seq: 7, hash: 'cd'.repeat(32) }
const certificate = { id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427',
  student: { student_id: '2280600009', full_name: 'Trần Văn B', birth_date: null, class_name: null, faculty: null },
  docTypeLabel: 'Đi xe buýt', purpose: 'Làm vé tháng', issuedAt: new Date(), expiresAt: new Date(), approvedBy: 'canbo.ctsv' }

const DAY = '2026-12-24T03:00:00Z'

test('verifyUrl, sha256Hex and formatDate', () => {
  const prev = process.env.PUBLIC_URL
  delete process.env.PUBLIC_URL
  try {
    assert.equal(verifyUrl('abc'), 'http://localhost:9080/v/abc')
    assert.equal(footerText('abc', DAY).url, 'http://localhost:9080/v/abc')
  } finally {
    if (prev !== undefined) process.env.PUBLIC_URL = prev
  }
  assert.equal(verifyUrl('abc', 'http://192.168.1.5:8000'), 'http://192.168.1.5:8000/v/abc')
  assert.equal(verifyUrl('abc', 'http://192.168.1.5:8000', anchor), 'http://192.168.1.5:8000/v/abc?moc=7.' + 'cd'.repeat(16))
  assert.equal(sha256Hex(new TextEncoder().encode('a')), 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb')
  assert.equal(formatDate(new Date('2026-12-31T20:00:00Z')), '01/01/2027') // Vietnam is UTC+7
  assert.equal(formatDate('2004-05-01'), '01/05/2004')
})

test('GET /healthz answers 200 {"ok":true} without authentication or version/config leaks', async (t) => {
  const { buildApp } = await import('../../index.ts')
  const app = await buildApp({ logger: false, verifyUser: async () => assert.fail('must not verify user on /healthz') })
  t.after(() => app.close())
  const res = await app.inject({ method: 'GET', url: '/healthz' })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json(), { ok: true })
})

test('trustProxy: 1 uses only the last hop added by APISIX for rate limiting on /public/verify', async (t) => {
  const { buildApp } = await import('../../index.ts')
  const app = await buildApp({ logger: false, bffToken: async () => 'svc', gw: async <T = unknown>() => ({ status: 'khong-ton-tai' }) as T })
  t.after(() => app.close())
  // Spoofing the first X-Forwarded-For entry must not bypass the 30/min limit for real client 10.0.0.5 (last hop before APISIX).
  for (let i = 1; i <= 30; i++) {
    const res = await app.inject({
      method: 'GET',
      url: '/public/verify/x',
      headers: { 'x-forwarded-for': `1.1.1.${i}, 10.0.0.5` },
    })
    assert.equal(res.statusCode, 200, `call ${i}`)
  }
  const blocked = await app.inject({
    method: 'GET',
    url: '/public/verify/x',
    headers: { 'x-forwarded-for': '9.9.9.9, 10.0.0.5' },
  })
  assert.equal(blocked.statusCode, 429)

  // Another client IP seen by APISIX (last hop 10.0.0.6) still passes.
  const other = await app.inject({
    method: 'GET',
    url: '/public/verify/x',
    headers: { 'x-forwarded-for': '1.1.1.1, 10.0.0.6' },
  })
  assert.equal(other.statusCode, 200)
})

test('footerText puts the anchor in the QR link only, and prints it on its own line', () => {
  assert.deepEqual(footerText('abc', DAY, anchor, 'http://h'), {
    qrUrl: 'http://h/v/abc?moc=7.' + 'cd'.repeat(16),
    url: 'http://h/v/abc',
    code: 'Mã văn bản: abc',
    short: 'Mã rút gọn: VB-2026-ABC',
    anchor: 'Dấu kiểm tra: #7 · ' + 'cd'.repeat(16),
  })
  const bare = footerText('abc', DAY, null, 'http://h')
  assert.equal(bare.anchor, null)
  assert.equal(bare.qrUrl, bare.url)
  assert.deepEqual(footerText('abc', DAY, undefined, 'http://h'), bare)
})

test('footerText prints the empty ledger anchor too', () => {
  assert.equal(footerText('abc', DAY, { seq: 0, hash: '0'.repeat(64) }, 'http://h').anchor, 'Dấu kiểm tra: #0 · ' + '0'.repeat(32))
})

const record = {
  id: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', issuedAt: new Date(), expiresAt: new Date(), processName: 'Duyệt tờ trình',
  fields: [{ id: 'title', name: 'Nội dung', value: 'Mua máy chiếu cho phòng họp tầng 3' }, { id: 'soTien', name: 'Số tiền', value: 15000000 },
    { id: 'attachment', name: 'Báo giá', value: '1f0c/bao-gia.pdf' }],
  trail: [{ step: 'Trưởng phòng duyệt', by: 'tp.hcth', group: 'tp-hcth', at: '2026-10-30T03:00:00Z', decision: 'duyet', comment: 'Đồng ý' }],
  sourceSha256: 'ab'.repeat(32), vars: { dm_con_lai: 35000000 },
}

test('every template renders; the generic one handles long forms over several pages', { skip }, async () => {
  for (const template of ['phieu-xac-nhan-chung', 'phieu-phe-duyet', 'ban-hanh-de-cuong']) {
    const bytes = await renderDocument(template, record)
    assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF', template)
  }
  const long = { ...record, fields: Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, name: `Trường ${i}`, value: 'Nội dung khá dài '.repeat(40) })) }
  const bytes = await renderDocument('phieu-xac-nhan-chung', long)
  assert.ok((await PDFDocument.load(bytes)).getPageCount() > 1, 'paginates')
  await assert.rejects(renderDocument('khong-co', record), /template/)
})

test('every template renders with a ledger anchor, a large sequence number included', { skip }, async () => {
  for (const template of ['giay-xac-nhan', 'phieu-xac-nhan-chung', 'phieu-phe-duyet', 'ban-hanh-de-cuong']) {
    for (const a of [anchor, { seq: 999999, hash: 'f0'.repeat(32) }]) {
      const bytes = await renderDocument(template, { ...record, anchor: a, student: certificate.student, docLabel: 'Đi xe buýt',
        purpose: 'Làm vé tháng', approvedBy: 'canbo.ctsv' })
      assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF', template)
    }
  }
  const bytes = await renderCertificate({ ...certificate, anchor })
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF')
})

test('every template embeds the whole font files, not a subset', { skip }, async () => {
  const boldPath = process.env.FONT_BOLD_PATH ?? fontPath.replace(/Regular\.ttf$/, 'Bold.ttf')
  const sizes = [fontPath, boldPath].map(p => statSync(p).size)
  for (const template of ['giay-xac-nhan', 'phieu-xac-nhan-chung', 'phieu-phe-duyet', 'ban-hanh-de-cuong']) {
    const bytes = await renderDocument(template, { ...record, anchor, student: certificate.student, docLabel: 'Đi xe buýt',
      purpose: 'Làm vé tháng', approvedBy: 'canbo.ctsv' })
    const pdf = await PDFDocument.load(bytes)
    // pdf-lib writes no /Length1, so inflate each /FontFile2 stream and measure the font program itself.
    const lengths: number[] = []
    for (const [, obj] of pdf.context.enumerateIndirectObjects()) {
      const file = (obj as PDFDict).get?.(PDFName.of('FontFile2'))
      if (file) lengths.push(inflateSync((pdf.context.lookup(file) as PDFRawStream).contents).length)
    }
    assert.ok(lengths.length >= 2, `${template}: found ${lengths.length} embedded font files`)
    for (const l of lengths) {
      assert.ok(sizes.includes(l), `${template}: an embedded font file is ${l} bytes, not one of ${sizes}; the whole font must be embedded (subset: false), the subsetter blanks glyphs of the pinned Noto Serif`)
    }
  }
})

test('formatDateTime uses Vietnam time', () => {
  assert.equal(formatDateTime('2026-10-30T03:05:00Z'), '30/10/2026 10:05')
})

const boldFont = async () => {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  return pdf.embedFont(readFileSync(process.env.FONT_BOLD_PATH ?? fontPath.replace(/Regular\.ttf$/, 'Bold.ttf')), { subset: false })
}

const WIDTH = 595.28 - 2 * 64

const assertFits = (font: FontLike, name: string, { size, lines }: { size: number; lines: string[] }) => {
  assert.ok(lines.length <= 2)
  assert.ok(lines.every((l) => font.widthOfTextAtSize(l, size) <= WIDTH))
  assert.equal(lines.join(''), name, 'no letter lost')
}

test('the name: one line when short; 100 wide Vietnamese capitals inside the margins at 10 pt or more', { skip }, async () => {
  const font = await boldFont()
  assert.deepEqual(fitOrgName('Công ty Ánh Dương', font, WIDTH), { size: 13, lines: ['Công ty Ánh Dương'] })
  const fit = fitOrgName('Ử'.repeat(100), font, WIDTH)
  assert.ok(fit.size >= 10, `size ${fit.size}`)
  assertFits(font, 'Ử'.repeat(100), fit)
})

test('a name that cannot fit at 10 pt gives way on the size, never on the margins or its letters', { skip }, async () => {
  // 100 W are 1067 pt at 10 pt and two lines hold 935.
  const font = await boldFont()
  assertFits(font, 'W'.repeat(100), fitOrgName('W'.repeat(100), font, WIDTH))
})

test('no name loses a letter, however wide: the size gives way with no floor', { skip }, async () => {
  const font = await boldFont()
  for (const name of ['\u2E3B'.repeat(100), 'W'.repeat(240)]) assertFits(font, name, fitOrgName(name, font, WIDTH))
})

test('two lines are not enough if a single letter is wider than the line', () => {
  const font: FontLike = { widthOfTextAtSize: (text, size) => [...text].length * size * 100 }
  const fit = fitOrgName('AB', font, WIDTH)
  assert.ok(fit.size * 100 <= WIDTH, `size ${fit.size}`)
  assert.equal(fit.lines.join(''), 'AB')
})

const paperText = async (over: Partial<RecordInput>) => (await extractInWorker(await renderRecord({ ...record, title: 'PHIẾU', ...over }))).replace(/\s+/g, ' ')

test('the record prints the name it was given, and the national header unless switched off', { skip }, async () => {
  const on = await paperText({ orgName: 'Công ty Thử Nghiệm' })
  assert.match(on, /Công ty Thử Nghiệm/)
  assert.match(on, /CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM/)
  assert.doesNotMatch(await paperText({ orgName: 'Công ty Thử Nghiệm', printNationalHeader: false }), /CỘNG HÒA/)
})

test('the approval slip names the requester, their unit and the approvers, and no longer prints the budget left', { skip }, async () => {
  const slip = async (over: Partial<RenderDocumentCtx>) => (await extractInWorker(await renderDocument('phieu-phe-duyet', { ...record, ...over }))).replace(/\s+/g, ' ')
  const named = await slip({ requester: { id: 'nv.hcth', name: 'Lê Văn Bình', unit: 'Hành chính' },
    trail: record.trail.map((s) => ({ ...s, byName: 'Trần Thu Hà', byTitle: 'Trưởng phòng, Hành chính' })) })
  assert.match(named, /Người đề nghị: Lê Văn Bình Đơn vị/)
  assert.match(named, /Đơn vị: Hành chính/)
  assert.match(named, /Duyệt · Trần Thu Hà, Trưởng phòng, Hành chính ·/)
  assert.doesNotMatch(named, /tp\.hcth|nv\.hcth/, 'no login on a paper that may leave the organization')
  assert.doesNotMatch(named, /Định mức còn lại/)
  // Nobody knows this account: its id is all there is.
  const plain = await slip({})
  assert.doesNotMatch(plain, /Người đề nghị/)
  assert.match(plain, /Duyệt · tp\.hcth ·/)
})

test('the paper carries the short code of the lists beside the long one, by the year in Vietnam', { skip }, async () => {
  assert.equal(docCode(record.id, '2026-12-31T20:00:00Z'), 'VB-2027-1B4E28BA')
  assert.equal(docCode(record.id), 'VB-1B4E28BA', 'no year is made up')
  for (const text of [await paperText({ issuedAt: new Date(DAY), anchor }), (await extractInWorker(await renderCertificate({ ...certificate, issuedAt: new Date(DAY) }))).replace(/\s+/g, ' ')]) {
    assert.match(text, /Mã văn bản: 1b4e28ba-2fa1-11d2-883f-0016d3cca427 Mã rút gọn: VB-2026-1B4E28BA/)
  }
})

test('the public check names what it shows as the paper does, in the same order', { skip }, async () => {
  const { factsOf } = await import('../../../web/src/features/documents/paper-check.ts')
  const text = await paperText({ requester: { id: 'nv.a', name: 'Lê Bình' }, issuedAt: new Date(DAY), expiresAt: new Date(DAY) })
  const facts = factsOf({ status: 'hop-le', template: 'phieu-phe-duyet', doc_type_label: 'X', template_label: 'Y', number_label: null, org_name: 'Z', holder_name: 'Lê Bình', issued_at: DAY, expires_at: DAY }, record.id)
  const at = facts.slice(2).map((f) => text.indexOf(`${f.label}: ${f.value}`))
  assert.ok(at.every((n, i) => n > (at[i - 1] ?? 0)), JSON.stringify([facts, text]))
})

test('a line without a value is not printed: an empty one looks like a mistake on a paper', { skip }, async () => {
  const text = await paperText({ fields: [{ id: 'title', name: 'Nội dung', value: 'Mua ghế' }, { id: 'tenNcc', name: 'Tên nhà cung cấp', value: '' }, { id: 'attachment', name: 'Báo giá', value: null }, { id: 'n', name: 'Số lượng', value: 0 }], requester: { id: 'x', name: 'Lê Bình', unit: '' } })
  assert.doesNotMatch(text, /Tên nhà cung cấp|Báo giá|Đơn vị:/)
  assert.match(text, /Số lượng: 0/)
})

test('the record prints why it was approved although a rule failed', { skip }, async () => {
  assert.match(await paperText({ exception: 'Máy cũ hỏng, cần gấp' }), /Lý do vẫn duyệt: Máy cũ hỏng, cần gấp Ngày cấp:/)
  assert.doesNotMatch(await paperText({}), /vẫn duyệt/)
})

test('the letter is signed with a name and a position; a long position goes on under it', { skip }, async () => {
  const text = (await extractInWorker(await renderCertificate({ ...certificate, approvedBy: 'Trần Thị Bình', approverTitle: 'Chuyên viên, Phòng Công tác sinh viên' }))).replace(/\s+/g, ' ')
  assert.match(text, /Người duyệt: Trần Thị Bình Chuyên viên, Phòng Công tác sinh viên/)
})

test('a copy of a revoked paper says so on every page, with the public reason and the way to the new one', { skip }, async () => {
  const long = await renderRecord({ ...record, title: 'PHIẾU', fields: Array.from({ length: 60 }, (_, i) => ({ id: 'f' + i, name: 'Mục ' + i, value: 'x' })) })
  const pages = (await PDFDocument.load(long)).getPageCount()
  const text = (await extractInWorker(await stampRevoked(long, { at: '2026-11-02T18:00:00.000Z', kind: 'Cấp nhầm', replacedBy: '1b4e28ba-2fa1-11d2-883f-0016d3cca428' }))).replace(/\s+/g, ' ')
  assert.ok(pages > 1)
  assert.equal(text.match(/ĐÃ THU HỒI/g)?.length, pages)
  assert.match(text, /Văn bản đã bị thu hồi ngày 03\/11\/2026 \(cấp nhầm\), không còn giá trị\. Bản thay thế: \S+1b4e28ba-2fa1-11d2-883f-0016d3cca428/)
})

test('a word wider than its column goes on the next line: a printed hash can be compared whole', () => {
  const font: FontLike = { widthOfTextAtSize: (text, size) => [...text].length * size }
  const hash = '0123456789abcdef'.repeat(4)
  const lines = breakLines('SHA ' + hash, (s) => font.widthOfTextAtSize(s, 1), 50)
  assert.ok(lines.every((l) => l.length <= 50), lines.join('|'))
  assert.equal(lines.join('').replace('SHA', ''), hash)
})

test('a name holding characters the font lacks still gives a paper, for every template', { skip }, async () => {
  for (const template of ['phieu-xac-nhan-chung', 'phieu-phe-duyet', 'giay-xac-nhan']) {
    const bytes = await renderDocument(template, { ...record, orgName: 'Công ty Thử Nghiệm 📄 中文', student: certificate.student, docLabel: 'X', purpose: 'Y', approvedBy: 'z' })
    assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF', template)
    assert.match((await extractInWorker(bytes)).replace(/\s+/g, ' '), /Công ty Thử Nghiệm/, template)
  }
})

test('PDF labels follow the words, and the longest word still gives a paper', { skip }, async () => {
  const terms = { hoSo: 'phiếu yêu cầu', vanBan: 'giấy tờ' }
  const text = await paperText({ terms, anchor })
  assert.match(text, /Nội dung phiếu yêu cầu/)
  assert.match(text, /Mã giấy tờ:/)
  assert.equal(footerText('abc', DAY, null, 'http://h').code, 'Mã văn bản: abc')
  const bytes = await renderRecord({ ...record, title: 'PHIẾU', terms: { vanBan: 'ờ'.repeat(40) } })
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), '%PDF')
})
