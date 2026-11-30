// SPDX-License-Identifier: Apache-2.0
// Text to a real PDF with the image's Vietnamese font, so eval fixtures and tests take the real extraction path.
// Usage: node eval/make-pdf.ts <text-file> > out.pdf
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { PDFDocument } from 'pdf-lib'
import type { PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'

const FONT_PATH = process.env.FONT_PATH ?? '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf'
const SIZE = 11
const LEADING = 16
const MARGIN = 50
const PAGE: [number, number] = [595, 842]

function wrap(line: string, font: PDFFont, width: number): string[] {
  const out: string[] = []
  let current = ''
  for (const word of line.split(' ')) {
    const next = current ? `${current} ${word}` : word
    if (current && font.widthOfTextAtSize(next, SIZE) > width) { out.push(current); current = word } else current = next
  }
  out.push(current)
  return out
}

export async function textToPdf(text: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  // Whole font: the subsetter drops glyphs from the pinned Noto Serif (see documents.ts).
  const font = await pdf.embedFont(await readFile(FONT_PATH), { subset: false })
  const width = PAGE[0] - 2 * MARGIN
  let page = pdf.addPage(PAGE)
  let y = PAGE[1] - MARGIN
  for (const line of text.split(/\r?\n/).flatMap((l) => wrap(l, font, width))) {
    if (y < MARGIN) { page = pdf.addPage(PAGE); y = PAGE[1] - MARGIN }
    if (line) page.drawText(line, { x: MARGIN, y, size: SIZE, font })
    y -= LEADING
  }
  return pdf.save()
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.stdout.write(Buffer.from(await textToPdf(await readFile(process.argv[2], 'utf8'))))
}
