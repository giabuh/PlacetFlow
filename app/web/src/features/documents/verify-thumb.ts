// SPDX-License-Identifier: Apache-2.0
// First-page thumbnail of a PDF the visitor holds. pdf.js is loaded only when a PDF is given; the caller treats any
// rejection as "no thumbnail" (the verdict never depends on it).
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type PdfThumb = { canvas: HTMLCanvasElement; pages: number }

export async function renderPdfThumb(file: File, cssWidth = 140): Promise<PdfThumb> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  try {
    const pdf = await loading.promise
    const page = await pdf.getPage(1)
    const viewport = page.getViewport({ scale: (cssWidth * 2) / page.getViewport({ scale: 1 }).width })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({ canvas, viewport }).promise
    return { canvas, pages: pdf.numPages }
  } finally {
    void loading.destroy()
  }
}
