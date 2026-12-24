// SPDX-License-Identifier: Apache-2.0
// A workbook as Excel saves it, read into the cells a person saw there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { DOMParser } from '@xmldom/xmldom'
import { readExcel, tableOf, toCsv } from '../excel.ts'

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
type Book = { rows: string; shared?: string; styles?: string; sheets?: string; rels?: string; pr?: string }
export const workbook = ({ rows, shared = '', styles = '', sheets = '<sheet name="Trang 1" sheetId="1" r:id="rId1"/>', rels = '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/>', pr = '' }: Book) => zipSync({
  'xl/workbook.xml': strToU8(`<workbook ${NS}>${pr}<sheets>${sheets}</sheets></workbook>`),
  'xl/_rels/workbook.xml.rels': strToU8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`),
  'xl/worksheets/sheet1.xml': strToU8(`<worksheet ${NS}><sheetData>${rows}</sheetData></worksheet>`),
  'xl/worksheets/sheet2.xml': strToU8(`<worksheet ${NS}><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Trang hai</t></is></c></row></sheetData></worksheet>`),
  ...(shared && { 'xl/sharedStrings.xml': strToU8(`<sst ${NS}>${shared}</sst>`) }),
  ...(styles && { 'xl/styles.xml': strToU8(`<styleSheet ${NS}>${styles}</styleSheet>`) }),
})
const parse = (xml: string) => new DOMParser().parseFromString(xml, 'text/xml') as unknown as Document
const read = (book: Book) => readExcel(workbook(book), parse)

test('text, numbers and gaps: a decimal has a comma, a long account number keeps every digit, formatted runs are one text', () => {
  const cells = read({
    shared: '<si><t>Mã số thuế</t></si><si><r><t>Công ty </t></r><r><t>An Phát</t></r><rPh><t>x</t></rPh></si>',
    rows: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3"><v>190355550777123</v></c><c r="B3"><v>0.30000000000000004</v></c><c r="C3" t="b"><v>1</v></c><c r="D3" t="e"><v>#N/A</v></c><c r="E3" t="str"><f>A1</f><v>kết quả</v></c><c r="F3"><v>1.2E+3</v></c></row>',
  })
  assert.deepEqual(cells, [['Mã số thuế', '', 'Công ty An Phát'], [], ['190355550777123', '0,3', 'Có', '', 'kết quả', '1200']])
})

test('a date cell reads as day/month/year, also with a format of its own and in a 1904 workbook; zeros of a format stay', () => {
  const styles = '<numFmts><numFmt numFmtId="164" formatCode="[$-42A]dd&quot; tháng &quot;mm"/><numFmt numFmtId="165" formatCode="0000000000"/><numFmt numFmtId="166" formatCode="#,##0&quot; đ&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="166"/></cellXfs>'
  const rows = '<row r="1"><c r="A1" s="1"><v>46387</v></c><c r="B1" s="2"><v>46387.5</v></c><c r="C1" s="3"><v>312000777</v></c><c r="D1" s="4"><v>1200</v></c><c r="E1" s="0"><v>46387</v></c></row>'
  assert.deepEqual(read({ rows, styles }), [['31/12/2026', '31/12/2026 12:00', '0312000777', '1200', '46387']])
  assert.deepEqual(read({ rows: rows.replaceAll('<c ', '<c t="n" '), styles }), read({ rows, styles }), 'LibreOffice and others say that a number is one')
  assert.equal(read({ rows, styles, pr: '<workbookPr date1904="1"/>' })[0]![0], '01/01/2031')
})

test('the first sheet a person sees is read, wherever the workbook keeps it', () => {
  const book = { rows: '<row><c t="inlineStr"><is><t>ẩn</t></is></c></row>', sheets: '<sheet name="a" sheetId="1" state="hidden" r:id="rId1"/><sheet name="b" sheetId="2" r:id="rId2"/>',
    rels: '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/>' }
  assert.deepEqual(read(book), [['Trang hai']])
})

test('the table starts at its column names; a title above it, blank rows and empty edges go, each line keeps its row in Excel', () => {
  const t = tableOf([['DANH SÁCH NHÀ CUNG CẤP'], [], ['', 'Mã', 'Tên', ''], ['', 'A1', 'An Phát'], [], ['', 'A2', 'Bình\nMinh "mẫu"', '']])
  assert.deepEqual(t, { lines: [['Mã', 'Tên'], ['A1', 'An Phát'], ['A2', 'Bình\nMinh "mẫu"']], rows: [3, 4, 6] })
  assert.equal(toCsv(t.lines), 'Mã,Tên\r\nA1,An Phát\r\nA2,"Bình Minh ""mẫu"""')
  assert.deepEqual(tableOf([['Mã'], ['A1']]).rows, [1, 2], 'a table of one column')
  assert.deepEqual(tableOf([[], ['']]), { lines: [], rows: [] })
})

test('a file that is no workbook, or one that would fill the memory, is refused in a sentence', () => {
  assert.throws(() => readExcel(strToU8('không phải zip'), parse), /Không đọc được tệp Excel này/)
  assert.throws(() => readExcel(zipSync({ 'a.txt': strToU8('x') }), parse), /Không đọc được tệp Excel này/)
  assert.throws(() => read({ rows: '<row/>'.repeat(9_000_000) }), /quá lớn/)
})
