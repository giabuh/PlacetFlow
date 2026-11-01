// SPDX-License-Identifier: Apache-2.0
// Runs in a worker thread (pdftext.js), so a hostile PDF can be killed without touching the BFF's event loop.
// isEvalSupported: false closes pdf.js's font-code evaluation (CVE-2024-4367); nothing here needs fonts or a canvas.
import { parentPort, workerData } from 'node:worker_threads'

const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
const pdf = await getDocument({ data: workerData.bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise
let text = ''
for (let i = 1; i <= Math.min(pdf.numPages, workerData.maxPages); i++) {
  const content = await (await pdf.getPage(i)).getTextContent()
  for (const item of content.items) text += (item.str ?? '') + (item.hasEOL ? '\n' : '')
  text += '\n'
}
parentPort.postMessage(text)
