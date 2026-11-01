// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { selectText, readAttachment, extractInWorker } from './pdftext.js'
import { HttpError } from './forms.js'
import { textToPdf } from '../eval/make-pdf.js'

const fontPath = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const skip = existsSync(fontPath) ? false : `no Vietnamese font: set FONT_PATH (tried ${fontPath})`
const UUID = '0b6f3c1e-8f1a-4c0e-9d33-1f2a3b4c5d6e'
const KEY = `${UUID}/de-cuong.pdf`
const pdfResponse = async () => new Response('%PDF-1.7 not parsed by the fake extract')
const body = (n) => 'Nội dung chi tiết của bài học. '.repeat(n)

test('text that fits is returned whole', () => {
  assert.equal(selectText('1. Mục tiêu\nNgắn', 6000), '1. Mục tiêu\nNgắn')
})

test('a section at the end of a long document survives, with every heading', () => {
  const doc = ['1. Mục tiêu học phần', body(5), '2. Nội dung chi tiết', body(2000), '3. Phương pháp đánh giá', 'Giữa kỳ 30%, cuối kỳ 70%'].join('\n')
  const out = selectText(doc, 6000)
  assert.ok(out.length <= 6000, String(out.length))
  assert.match(out, /1\. Mục tiêu học phần/)
  assert.match(out, /2\. Nội dung chi tiết/)
  assert.match(out, /3\. Phương pháp đánh giá\nGiữa kỳ 30%, cuối kỳ 70%/)
  assert.match(out, /\[…\]/)
})

test('a short section leaves its share to the long ones', () => {
  const doc = ['1. Một', 'ngắn', '2. Hai', body(1000), '3. Ba', body(1000)].join('\n')
  const out = selectText(doc, 6000)
  assert.ok(out.length <= 6000 && out.length > 5500, String(out.length))
})

test('fewer than three headings falls back to the head and the tail', () => {
  const doc = `ĐẦU TỆP ${body(1000)} CUỐI TỆP`
  const out = selectText(doc, 6000)
  assert.ok(out.length <= 6000)
  assert.ok(out.startsWith('ĐẦU TỆP'))
  assert.ok(out.endsWith('CUỐI TỆP'))
  assert.match(out, /\[…\]/)
})

test('one giant line, all capitals or too many headings stay within the limit and keep both ends', () => {
  const docs = [
    `ĐẦU ${'x'.repeat(50000)} CUỐI`,
    Array.from({ length: 2000 }, () => 'NỘI DUNG VIẾT HOA').join('\n'),
    Array.from({ length: 800 }, (_, i) => `${i + 1}. Mục số ${i + 1} có tên khá dài để vượt ngân sách`).join('\n'),
  ]
  for (const doc of docs) {
    const out = selectText(doc, 6000)
    assert.ok(out.length <= 6000, String(out.length))
    assert.ok(out.startsWith(doc.slice(0, 3)))
    assert.ok(out.endsWith(doc.slice(-3)))
  }
})

test('decomposed diacritics are read like composed ones', () => {
  const doc = ['CHƯƠNG 1', body(1000), 'Phần hai', body(1000), 'Bài ba', 'Kết thúc'].join('\n').normalize('NFD')
  const out = selectText(doc, 6000)
  assert.match(out, /Bài ba\nKết thúc/)
})

test('keys outside <uuid>/<name> are refused without touching storage', async () => {
  for (const key of ['documents/abc.pdf', '../x/y.pdf', `${UUID}/..`, `${UUID}/a/b.pdf`, UUID, '', undefined, 42]) {
    const out = await readAttachment(key, { getFile: async () => assert.fail('no fetch'), extract: async () => assert.fail('no extract') })
    assert.ok(out.unreadable, String(key))
  }
})

test('a missing file is unreadable; storage being down is not the file\'s fault', async () => {
  const missing = await readAttachment(KEY, { getFile: async () => { throw new HttpError(404, 'Không tìm thấy tệp') } })
  assert.ok(missing.unreadable)
  await assert.rejects(readAttachment(KEY, { getFile: async () => { throw new Error('S3 get: HTTP 500') } }), /S3 get/)
})

test('the format is read from the bytes, not the declared type', async () => {
  const getFile = async () => new Response('PNG not a pdf', { headers: { 'Content-Type': 'application/pdf' } })
  const out = await readAttachment(KEY, { getFile, extract: async () => assert.fail('no extract') })
  assert.match(out.unreadable, /không phải tệp PDF/)
})

test('a failed extraction and an almost empty text are unreadable', async () => {
  const failed = await readAttachment(KEY, { getFile: pdfResponse, extract: async () => { throw new Error('bad') } })
  assert.ok(failed.unreadable)
  const scanned = await readAttachment(KEY, { getFile: pdfResponse, extract: async () => '  trang 1 \n trang 2 ' })
  assert.match(scanned.unreadable, /bản scan/)
})

test('readable text comes back in full', async () => {
  const text = 'chữ '.repeat(200)
  assert.deepEqual(await readAttachment(KEY, { getFile: pdfResponse, extract: async () => text }), { text })
})

test('a real PDF is read in a worker thread, Vietnamese intact', { skip }, async () => {
  const bytes = await textToPdf('ĐỀ CƯƠNG HỌC PHẦN\n1. Mục tiêu học phần\nSinh viên vận dụng được kỹ thuật.\n2. Phương pháp đánh giá\nGiữa kỳ 30%, cuối kỳ 70%')
  const text = await extractInWorker(bytes)
  assert.match(text, /Phương pháp đánh giá/)
  assert.match(text, /vận dụng được kỹ thuật/)
})

test('only the first 50 pages are read', { skip }, async () => {
  const bytes = await textToPdf(`${Array.from({ length: 3000 }, (_, i) => `Dòng ${i}`).join('\n')}\nTRANG_CUOI`)
  assert.doesNotMatch(await extractInWorker(bytes), /TRANG_CUOI/)
})

test('a file that only claims to be a PDF is refused by the parser', async () => {
  await assert.rejects(extractInWorker(new Uint8Array(Buffer.from('%PDF-1.4\n% nothing\n'))))
  const out = await readAttachment(KEY, { getFile: async () => new Response('%PDF-1.4\n% nothing\n') })
  assert.ok(out.unreadable)
})

test('a worker that hangs is killed, one that dies is reported', async () => {
  const bytes = new Uint8Array(1)
  await assert.rejects(extractInWorker(bytes, { timeoutMs: 50, workerUrl: new URL('data:text/javascript,setInterval(()=>{},1000)') }), /timed out/)
  await assert.rejects(extractInWorker(bytes, { workerUrl: new URL('data:text/javascript,process.exit(3)') }), /exited/)
})
