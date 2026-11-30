// SPDX-License-Identifier: Apache-2.0
// The text of an attached PDF for the screening step. The file is the submitter's, so nothing about it is trusted:
// not its key, not its declared type, not its structure.
import { Worker } from 'node:worker_threads'
import { HttpError } from '../errors.ts'
import { getFile as storedFile } from './platform.ts'

// /api/files writes <uuid>/<sanitized name>. Issued certificates share the bucket under documents/, and the key is a
// string the submitter sends, so anything else must not reach storage.
export const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?!\.+$)[\p{L}\p{N}._-]+$/iu
const WORKER = new URL('./pdftext-worker.ts', import.meta.url)
const TIME_LIMIT_MS = 20_000
const HEAP_MB = 256
const MAX_PAGES = 50
const MAX_TEXT = 1_000_000
const MIN_TEXT = 200
// pdf.js inflates streams into buffers outside the worker's heap limit: a 10 MB file can ask for 10 GB, and the kernel
// then kills the whole BFF. Measured on the image on 2026-11-01: a 50-page text PDF adds about 50 MB; this budget stops a
// 10 GB bomb near 600 MB, with the process back at its starting size once the thread is gone.
const MEMORY_BUDGET_MB = 512
const MEMORY_POLL_MS = 100
const MAX_WAITING = 2
// A killed thread normally exits at once. If it ever does not, the queue must still move on.
const EXIT_GRACE_MS = 5000

export type ExtractOptions = {
  timeoutMs?: number
  workerUrl?: URL | string
  memoryBudgetMb?: number
}

export type ReadAttachmentOptions = {
  getFile?: (key: string) => Promise<Response>
  extract?: (bytes: Uint8Array) => Promise<string>
}

export type ReadAttachmentResult =
  | { text: string; unreadable?: undefined }
  | { unreadable: string; text?: undefined }

function runWorker(bytes: Uint8Array, { timeoutMs = TIME_LIMIT_MS, workerUrl = WORKER, memoryBudgetMb = MEMORY_BUDGET_MB }: ExtractOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerUrl, {
      workerData: { bytes, maxPages: MAX_PAGES, maxText: MAX_TEXT },
      // Not inherited: a parent's flag such as --input-type would make every file fail as unreadable.
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: HEAP_MB },
      // pdf.js warns about the canvas package it does not need here: keep that out of the BFF's log.
      stdout: true,
      stderr: true,
    })
    let settle: (() => void) | undefined
    let grace: ReturnType<typeof setTimeout> | undefined
    // Settling waits for the thread to be gone, so the next job starts only after this one's buffers are freed.
    const stop = <T>(done: (value: T) => void, value: T): void => {
      if (settle) return
      settle = () => done(value)
      clearTimeout(timer)
      clearInterval(watch)
      grace = setTimeout(settle, EXIT_GRACE_MS)
      worker.terminate()
    }
    const timer = setTimeout(() => stop(reject, new Error('pdf extraction timed out')), timeoutMs)
    // rss because it is the only process-wide figure that includes those buffers; the worker cannot report them itself
    // while parsing synchronously. Other work in the BFF counts too, and at worst that makes one file read as unreadable.
    const start = process.memoryUsage.rss()
    const watch = setInterval(() => {
      if (process.memoryUsage.rss() - start > memoryBudgetMb * 1024 * 1024) stop(reject, new Error('pdf extraction passed its memory budget'))
    }, MEMORY_POLL_MS)
    worker.once('message', (text: string) => stop(resolve, text))
    worker.once('error', (e: Error) => stop(reject, e))
    worker.once('exit', (code: number) => {
      stop(reject, new Error(`pdf worker exited with ${code}`))
      clearTimeout(grace)
      settle!()
    })
  })
}

// A full queue says nothing about the file: the caller reports the AI as unavailable, as when storage is down.
export class QueueFullError extends Error {}

// One at a time, or concurrent uploads add up past any single budget. The time limit starts when a job's worker starts.
let running = false
const waiting: (() => void)[] = []

function startNext(): void {
  const next = waiting.shift()
  running = Boolean(next)
  next?.()
}

export function extractInWorker(bytes: Uint8Array, options?: ExtractOptions): Promise<string> {
  if (running && waiting.length >= MAX_WAITING) return Promise.reject(new QueueFullError('pdf extraction queue is full'))
  return new Promise((resolve, reject) => {
    const job = () => { runWorker(bytes, options).then(resolve, reject).finally(startNext) }
    if (running) waiting.push(job)
    else { running = true; job() }
  })
}

export async function readAttachment(key: unknown, { getFile = storedFile, extract = extractInWorker }: ReadAttachmentOptions = {}): Promise<ReadAttachmentResult> {
  if (typeof key !== 'string' || !KEY.test(key)) return { unreadable: 'mã tệp không hợp lệ' }
  let res: Response
  try {
    res = await getFile(key)
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return { unreadable: 'không tìm thấy tệp' }
    throw e // Storage being down is not the file's fault: the caller reports the AI as unavailable.
  }
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') return { unreadable: 'không phải tệp PDF' }
  let text: string
  try {
    text = await extract(bytes)
  } catch (e) {
    if (e instanceof QueueFullError) throw e
    return { unreadable: 'tệp hỏng hoặc đọc quá lâu' }
  }
  if (text.replace(/\s/g, '').length < MIN_TEXT) return { unreadable: 'không trích được chữ, có thể là bản scan' }
  return { text }
}

const MARK = ' […]'
const GAP = '\n[…]\n'
const NUMBERED = /^(?:\d+(?:\.\d+)*[.)]?|[IVXLC]+[.)])\s+\S/u
const NAMED = /^(?:chương|phần|mục|bài)\s+\S/iu

function isHeading(line: string): boolean {
  const t = line.trim()
  const length = [...t].length
  if (!t || length > 100) return false
  if (NUMBERED.test(t) || NAMED.test(t)) return true
  return length <= 80 && (t.match(/\p{L}/gu) ?? []).length >= 2 && t === t.toLocaleUpperCase('vi')
}

function headAndTail(text: string, limit: number): string {
  const room = limit - GAP.length
  const head = Math.floor((room * 2) / 3)
  return `${text.slice(0, head)}${GAP}${text.slice(-(room - head))}`
}

// Even shares; a short section's unused share passes to the longer ones.
function shares(lengths: number[], budget: number): number[] {
  const out = lengths.map(() => 0)
  let left = budget
  const order = lengths.map((_, i) => i).sort((a, b) => lengths[a] - lengths[b])
  order.forEach((i, rank) => {
    out[i] = Math.min(lengths[i], Math.floor(left / (order.length - rank)))
    left -= out[i]
  })
  return out
}

// Evaluation methods often sit at the end of a syllabus, so the first N characters would call long ones incomplete:
// every section keeps its heading and a fair part of its body.
export function selectText(raw: string, limit = 6000): string {
  const text = raw.normalize('NFC')
  if (text.length <= limit) return text
  const sections: { heading: string; lines: string[] }[] = [{ heading: '', lines: [] }]
  for (const line of text.split('\n')) {
    if (isHeading(line)) sections.push({ heading: line.trim(), lines: [] })
    else sections.at(-1)!.lines.push(line)
  }
  const bodies = sections.map((s) => s.lines.join('\n').trim())
  const reserved = sections.reduce((sum, s) => sum + s.heading.length + 1 + MARK.length + 1, 0)
  if (sections.length - 1 < 3 || reserved >= limit) return headAndTail(text, limit)
  const budget = shares(bodies.map((b) => b.length), limit - reserved)
  return sections.map((s, i) => {
    const cut = bodies[i].length > budget[i]
    return [s.heading, bodies[i].slice(0, budget[i]) + (cut ? MARK : '')].filter(Boolean).join('\n')
  }).filter(Boolean).join('\n')
}
