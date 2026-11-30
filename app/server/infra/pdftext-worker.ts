// SPDX-License-Identifier: Apache-2.0
// Runs in a worker thread (pdftext.ts), so a hostile PDF can be killed without touching the BFF's event loop.
// isEvalSupported: false closes pdf.js's font-code evaluation (CVE-2024-4367); nothing here needs fonts or a canvas.
import { parentPort, workerData } from 'node:worker_threads'

type WorkerInput = { bytes: Uint8Array; maxPages: number; maxText: number }

const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
const pdf = await getDocument({ data: (workerData as WorkerInput).bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 } as Parameters<typeof getDocument>[0]).promise
const { maxPages, maxText } = workerData as WorkerInput
let text = ''
// The main thread runs regexes over the whole result: a tiny-font file with megabytes of text would stall its event loop.
for (let i = 1; i <= Math.min(pdf.numPages, maxPages) && text.length <= maxText; i++) {
  const content = await (await pdf.getPage(i)).getTextContent()
  for (const item of content.items as { str?: string; hasEOL?: boolean }[]) text += (item.str ?? '') + (item.hasEOL ? '\n' : '')
  text += '\n'
}
parentPort!.postMessage(text.slice(0, maxText))
