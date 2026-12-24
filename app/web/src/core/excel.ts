// SPDX-License-Identifier: Apache-2.0
// The first sheet of an .xlsx file as text cells, the way a person reads them there: 31/12/2026, 0,5. Read in the browser, so the
// server keeps taking plain text only. fflate opens the zip; the rest of the format we need is small enough to stand here.
import { strFromU8, unzipSync } from 'fflate'

type Parse = (xml: string) => Document
const UNREADABLE = 'Không đọc được tệp Excel này. Mở tệp trong Excel, chọn Tệp › Lưu thành › Sổ làm việc Excel (.xlsx) rồi chọn lại.'
const MAX_XML = 50 * 1024 * 1024
const PARTS = /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/

const all = (from: Document | Element, name: string): Element[] => Array.from(from.getElementsByTagNameNS('*', name))
const text = (from: Element): string => all(from, 't').filter((t) => (t.parentNode as Element).localName !== 'rPh').map((t) => t.textContent).join('')

// Excel's own numbers for dates, and a format of the person's own that names a day, month, year or hour outside quotes and brackets.
const BUILT_IN = (id: number) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)
const isDate = (id: number, format: string) => (format ? /[dmyhs]/i.test(format.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) : BUILT_IN(id))
const DAY = 86_400_000
function dateText(serial: number, from1904: boolean): string {
  const at = new Date(Date.UTC(1899, 11, from1904 ? 30 + 1462 : 30) + Math.round(serial * DAY / 60_000) * 60_000).toISOString()
  const [y, m, d] = at.slice(0, 10).split('-')
  return `${d}/${m}/${y}${serial % 1 ? ` ${at.slice(11, 16)}` : ''}`
}
// 15 digits is what Excel keeps: more is noise of the computer's own counting.
const numberText = (n: number) => Number(n.toPrecision(15)).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 15 }).replace('.', ',')

export function readExcel(bytes: Uint8Array, parse: Parse = (xml) => new DOMParser().parseFromString(xml, 'text/xml')): string[][] {
  let files: Record<string, Uint8Array>
  let large = false
  try {
    files = unzipSync(bytes, { filter: ({ name, originalSize }) => { const take = PARTS.test(name); if (take && originalSize > MAX_XML) large = true; return take && !large } })
  } catch { throw new Error(UNREADABLE) }
  if (large) throw new Error('Tệp Excel này quá lớn. Chép phần cần dùng sang một tệp mới rồi chọn lại.')
  const xml = (name: string) => (files[name] ? parse(strFromU8(files[name]!)) : null)
  const book = xml('xl/workbook.xml'), rels = xml('xl/_rels/workbook.xml.rels')
  const sheet = book && all(book, 'sheet').find((s) => !s.getAttribute('state')?.toLowerCase().includes('hidden'))
  const id = sheet && Array.from(sheet.attributes).find((a) => a.localName === 'id' && a.name !== 'id')?.value
  const target = rels && all(rels, 'Relationship').find((r) => r.getAttribute('Id') === id)?.getAttribute('Target')
  const page = target ? xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`) : null
  if (!page) throw new Error(UNREADABLE)

  const from1904 = ['1', 'true'].includes(all(book!, 'workbookPr')[0]?.getAttribute('date1904') ?? '')
  const strings = xml('xl/sharedStrings.xml'), styles = xml('xl/styles.xml')
  const shared = strings ? all(strings, 'si').map(text) : []
  const formats = new Map(styles ? all(styles, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']) : [])
  const looks = styles ? all(styles, 'cellXfs').flatMap((x) => all(x, 'xf')).map((x) => { const n = Number(x.getAttribute('numFmtId')); return { n, format: formats.get(n) ?? '' } }) : []

  function shown(c: Element): string {
    const type = c.getAttribute('t'), v = all(c, 'v')[0]?.textContent ?? ''
    if (type === 'inlineStr') return text(c)
    if (type === 's') return shared[Number(v)] ?? ''
    if (type === 'b') return v === '1' ? 'Có' : 'Không'
    if (type === 'e') return ''
    if ((type && type !== 'n') || !v || !Number.isFinite(Number(v))) return v
    const look = looks[Number(c.getAttribute('s') ?? 0)]
    if (look && isDate(look.n, look.format)) return dateText(Number(v), from1904)
    // A tax code kept as a number, shown with the zero it starts with.
    return look && /^0{2,}$/.test(look.format) ? v.padStart(look.format.length, '0') : numberText(Number(v))
  }
  const out: string[][] = []
  for (const row of all(page, 'row')) {
    const at = Number(row.getAttribute('r')) || out.length + 1
    while (out.length < at) out.push([])
    const line = out[at - 1]!
    for (const c of all(row, 'c')) {
      const letters = /^[A-Z]+/.exec(c.getAttribute('r') ?? '')?.[0]
      const col = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : line.length
      while (line.length < col) line.push('')
      line[col] = shown(c).trim()
    }
  }
  return out
}

// The table on a sheet: from the row of its column names (the first with two filled cells) down, without blank rows and empty edges.
// rows: where each line stands in Excel, so that a message can name the row the person sees.
export function tableOf(cells: string[][]): { lines: string[][]; rows: number[] } {
  const filled = cells.map((c, i) => ({ c, row: i + 1 })).filter(({ c }) => c.some(Boolean))
  const kept = filled.slice(Math.max(0, filled.findIndex(({ c }) => c.filter(Boolean).length > 1)))
  const used = kept.flatMap(({ c }) => c.flatMap((v, i) => (v ? [i] : [])))
  const from = used.reduce((a, b) => Math.min(a, b), Infinity), to = used.reduce((a, b) => Math.max(a, b), -1)
  return { lines: kept.map(({ c }) => Array.from({ length: to - from + 1 }, (_, i) => c[from + i] ?? '')), rows: kept.map(({ row }) => row) }
}

// One line of text is one row for the server, so a line break inside a cell becomes a space.
export const toCsv = (lines: string[][]): string => lines.map((line) => line.map((v) => {
  const one = v.replace(/\s*[\r\n]+\s*/g, ' ')
  return /[",;\t]/.test(one) ? `"${one.replaceAll('"', '""')}"` : one
}).join(',')).join('\r\n')

// What a person picked, as CSV text. rows: where each line of it stands in their file, for messages that name a line.
const MAX_FILE = 10 * 1024 * 1024
export async function readTable(file: Pick<File, 'name' | 'size' | 'text' | 'arrayBuffer'>): Promise<{ text: string; rows: number[] }> {
  if (/\.(xls|ods)$/i.test(file.name)) throw new Error('Tệp này không phải kiểu .xlsx. Mở tệp, chọn Tệp › Lưu thành › Sổ làm việc Excel (.xlsx), rồi chọn tệp mới.')
  if (!/\.(xlsx|xlsm|csv|tsv|txt)$/i.test(file.name)) throw new Error('Chỉ đọc được tệp Excel (.xlsx) hoặc CSV.')
  if (file.size > MAX_FILE) throw new Error('Tệp lớn hơn 10 MB. Chép phần cần dùng sang một tệp mới rồi chọn lại.')
  if (/\.xls[xm]$/i.test(file.name)) {
    const { lines, rows } = tableOf(readExcel(new Uint8Array(await file.arrayBuffer())))
    if (!lines.length) throw new Error('Trang tính đầu tiên của tệp này đang trống.')
    return { text: toCsv(lines), rows }
  }
  const text = await file.text()
  return { text, rows: text.split(/\r\n|\r|\n/).flatMap((l, i) => (l.replace(/[;,\t]/g, '').trim() ? [i + 1] : [])) }
}
