// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { promisify } from 'node:util'
import { deflateSync } from 'node:zlib'
import { selectText, readAttachment, extractInWorker, QueueFullError } from '../pdftext.ts'
import { HttpError } from '../../errors.ts'
import { textToPdf } from '../../../eval/make-pdf.ts'

const fontPath = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const skip = existsSync(fontPath) ? false : `no Vietnamese font: set FONT_PATH (tried ${fontPath})`
const UUID = '0b6f3c1e-8f1a-4c0e-9d33-1f2a3b4c5d6e'
const KEY = `${UUID}/de-cuong.pdf`
const pdfResponse = async () => new Response('%PDF-1.7 not parsed by the fake extract')
const body = (n: number): string => 'Nội dung chi tiết của bài học. '.repeat(n)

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
  assert.match(out.unreadable!, /không phải tệp PDF/)
})

test('a failed extraction and an almost empty text are unreadable', async () => {
  const failed = await readAttachment(KEY, { getFile: pdfResponse, extract: async () => { throw new Error('bad') } })
  assert.ok(failed.unreadable)
  const scanned = await readAttachment(KEY, { getFile: pdfResponse, extract: async () => '  trang 1 \n trang 2 ' })
  assert.match(scanned.unreadable!, /bản scan/)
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

// A minimal PDF with one page per stream, written by hand so a test controls exactly what the parser has to inflate.
function handmadePdf(streams: { data: Buffer; filter?: string }[]): Uint8Array {
  const pages = streams.map((_, i) => 4 + i * 2)
  const objects = [
    Buffer.from('<< /Type /Catalog /Pages 2 0 R >>'),
    Buffer.from(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((n) => `${n} 0 R`).join(' ')}] >>`),
    Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    ...streams.flatMap(({ data, filter }, i) => [
      Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pages[i] + 1} 0 R >>`),
      Buffer.concat([Buffer.from(`<< /Length ${data.length}${filter ? ` /Filter /${filter}` : ''} >>\nstream\n`), data, Buffer.from('\nendstream')]),
    ]),
  ]
  const parts = [Buffer.from('%PDF-1.7\n')]
  let at = parts[0].length
  const offsets = objects.map((body, i) => {
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from('\nendobj\n')])
    parts.push(chunk)
    const own = at
    at += chunk.length
    return own
  })
  const entries = offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`))
  return new Uint8Array(Buffer.concat(parts))
}
const textStream = (text: string) => ({ data: Buffer.from(`BT /F1 1 Tf 10 10 Td (${text}) Tj ET`) })
// Blanks inflate to nothing a reader would see, and compress about 1000 to 1.
const MB = 1024 * 1024
const bombStream = (mb: number) => ({ data: deflateSync(Buffer.alloc(mb * MB, ' '), { level: 1 }), filter: 'FlateDecode' })
const BOMB_MB = 600
const BUDGET_MB = 160
// pdf.js and what it loads stay in the process after the first worker. On a dev machine with the optional canvas package
// that is over 300 MB, which a lowered budget would blame on the file under test.
const warmUp = () => extractInWorker(handmadePdf([textStream('x')]))
// glibc keeps a dead thread's freed memory in its arenas, so rss stays high on a dev machine. The image's musl gives it
// back at once (measured: 92 MB after each of 8 kills of a 10 GB bomb, under a 2 GB container limit), so only there can
// a test demand it.
const returnsFreedMemory = !(process.report.getReport() as { header: { glibcVersionRuntime?: string } }).header.glibcVersionRuntime

test('a Flate bomb is killed on the memory budget, memory comes back and the file reads as unreadable', async () => {
  await warmUp()
  const bytes = handmadePdf([bombStream(BOMB_MB)])
  assert.ok(bytes.length < 10 * MB, 'small enough for the upload limit')
  const extract = (b: Uint8Array) => extractInWorker(b, { memoryBudgetMb: BUDGET_MB })
  const before = process.memoryUsage.rss()
  let peak = before
  const watch = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss()) }, 10)
  await assert.rejects(extract(bytes), /memory budget/)
  clearInterval(watch)
  assert.ok(peak - before < BOMB_MB * MB, `stopped well before the file was inflated: grew ${Math.round((peak - before) / MB)} MB`)
  if (returnsFreedMemory) assert.ok(process.memoryUsage.rss() - before < BUDGET_MB * MB, 'the buffers went with the worker')
  const out = await readAttachment(KEY, { getFile: async () => new Response(bytes as BodyInit), extract })
  assert.equal(out.unreadable, 'tệp hỏng hoặc đọc quá lâu')
})

test('text stops at a million characters: the pages after that are not read', async () => {
  await warmUp()
  // The second page would pass the budget if it were read. pdf.js cuts one very long string, so many short ones.
  const lines = Array.from({ length: 1100 }, () => `BT /F1 1 Tf 10 10 Td (${'a'.repeat(1000)}) Tj ET`).join('\n')
  const bytes = handmadePdf([{ data: Buffer.from(lines) }, bombStream(BOMB_MB)])
  const text = await extractInWorker(bytes, { memoryBudgetMb: BUDGET_MB })
  assert.equal(text.length, 1_000_000)
})

const script = (code: string): URL => new URL(`data:text/javascript,${encodeURIComponent(`import { parentPort } from 'node:worker_threads'\n${code}`)}`)
const answers = (text: string): URL => script(`parentPort.postMessage(${JSON.stringify(text)})`)
const hangs = script('setInterval(() => {}, 1000)')
const one = new Uint8Array(1)
// Under load a worker thread can take seconds to start: any worker that must answer gets this long. Only a worker that
// hangs on purpose times out, and a test always waits for everything it started, so one failure stays one failure.
const PATIENT_MS = 15_000
const drain = (...started: (Promise<unknown> | Promise<unknown>[])[]) => Promise.allSettled(started.flat())

test('one extraction runs at a time, and the wait does not count against the time limit', async () => {
  const order: string[] = []
  const track = <T>(name: string, p: Promise<T>): Promise<T> => p.then((v) => { order.push(name); return v }, (e) => { order.push(name); throw e })
  const first = track('first', extractInWorker(one, { timeoutMs: 1500, workerUrl: hangs }))
  // Shorter than the first one's whole life: this limit would have passed already if the wait counted.
  const second = track('second', extractInWorker(one, { timeoutMs: 1000, workerUrl: script('setTimeout(() => parentPort.postMessage("hai"), 20)') }))
  const third = track('third', extractInWorker(one, { timeoutMs: PATIENT_MS, workerUrl: answers('ba') }))
  try {
    await assert.rejects(first, /timed out/)
    assert.equal(await second, 'hai')
    assert.equal(await third, 'ba')
    assert.deepEqual(order, ['first', 'second', 'third'])
  } finally {
    await drain(first, second, third)
  }
})

test('at most two wait: a further call is refused at once, which is not the file\'s fault', async () => {
  const first = extractInWorker(one, { timeoutMs: 1000, workerUrl: hangs })
  const waiting = [extractInWorker(one, { timeoutMs: PATIENT_MS, workerUrl: answers('hai') }), extractInWorker(one, { timeoutMs: PATIENT_MS, workerUrl: answers('ba') })]
  let refused = false
  const over = extractInWorker(one, { workerUrl: answers('bon') })
  over.catch(() => { refused = true })
  try {
    await new Promise((r) => setImmediate(r))
    assert.equal(refused, true, 'rejected before the running extraction ended')
    await assert.rejects(over, QueueFullError)
    await assert.rejects(readAttachment(KEY, { getFile: pdfResponse }), QueueFullError)
    // A failure whose message merely sounds like it is still the file's: the mark decides, not the words.
    const lookalike = await readAttachment(KEY, { getFile: pdfResponse, extract: async () => { throw new Error('pdf extraction queue is full') } })
    assert.equal(lookalike.unreadable, 'tệp hỏng hoặc đọc quá lâu')
    await assert.rejects(first, /timed out/)
    assert.deepEqual(await Promise.all(waiting), ['hai', 'ba'])
  } finally {
    await drain(first, waiting, over)
  }
})

test('a job that fails in any way does not stall the next', async () => {
  for (const failing of [
    { workerUrl: script('process.exit(3)') },
    { workerUrl: script('throw new Error("hỏng")') },
    { workerUrl: 'not a url' },
    { timeoutMs: 50, workerUrl: hangs },
    { memoryBudgetMb: 0, workerUrl: hangs },
  ]) {
    const failed = extractInWorker(one, failing)
    const next = extractInWorker(one, { timeoutMs: PATIENT_MS, workerUrl: answers('sau') })
    try {
      await assert.rejects(failed)
      assert.equal(await next, 'sau')
    } finally {
      await drain(failed, next)
    }
  }
})

test('the parent\'s flags do not reach the worker', async () => {
  const pdf = Buffer.from(handmadePdf([textStream('doc duoc')])).toString('base64')
  const code = `import { extractInWorker } from ${JSON.stringify(new URL('../pdftext.ts', import.meta.url).href)}
    console.log(await extractInWorker(new Uint8Array(Buffer.from('${pdf}', 'base64'))))`
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code])
  assert.equal(stdout.trim(), 'doc duoc')
})
