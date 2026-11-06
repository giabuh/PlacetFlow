// SPDX-License-Identifier: Apache-2.0
// Pure policy module: clause splitter, version diff, link candidates from the real DMN, keyword and AI proposals, link state.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bamOf, splitClauses, diffVersions, candidatesOf, keywordProposals, createQuyCheAi, linkState } from '../quy-che.js'

const DMN = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.cap-duyet.dmn', import.meta.url), 'utf8')
const PINNED = DMN.replace('id="muaSam_capDuyet"', 'id="muaSam_capDuyet__0123456789abcdef0123456789abcdef"')

const TEXT = `QUY CHẾ CHI TIÊU
Căn cứ Luật Doanh nghiệp.

Điều 1. Phạm vi
Quy chế này áp dụng cho mọi đơn vị.
Điều 4. Thẩm quyền phê duyệt
Mọi đề nghị chi phải được duyệt.
1. Trưởng phòng duyệt đề nghị đến
5 triệu đồng.
2.   Vượt ngưỡng Trưởng phòng
thì chuyển Ban giám đốc.
Điều 9
Điều 10: Hồ sơ chứng từ
Phải có   hóa đơn.`

test('bamOf is an md5 of the folded text, blind to case, accents and spacing', () => {
  assert.match(bamOf('Hóa đơn'), /^[0-9a-f]{32}$/)
  assert.equal(bamOf('Hóa  đơn'), bamOf('hoa don'))
  assert.notEqual(bamOf('hoa don'), bamOf('hoa don 2'))
})

test('splitClauses: headings with and without title, khoản, preamble dropped, PDF line breaks, Điều 10 after Điều 9', () => {
  const c = splitClauses(TEXT)
  assert.deepEqual(c.map((x) => x.ref), ['Điều 1', 'Điều 4', 'Điều 4.1', 'Điều 4.2', 'Điều 9', 'Điều 10'])
  assert.deepEqual(c.map((x) => x.thu_tu), [1, 2, 3, 4, 5, 6])
  assert.equal(c[0].tieu_de, 'Phạm vi')
  assert.equal(c[0].noi_dung, 'Quy chế này áp dụng cho mọi đơn vị.')
  assert.equal(c[1].noi_dung, 'Mọi đề nghị chi phải được duyệt.') // only the text before the first khoản
  assert.equal(c[2].noi_dung, 'Trưởng phòng duyệt đề nghị đến 5 triệu đồng.')
  assert.equal(c[3].noi_dung, 'Vượt ngưỡng Trưởng phòng thì chuyển Ban giám đốc.')
  assert.equal(c[4].tieu_de, '')
  assert.equal(c[5].tieu_de, 'Hồ sơ chứng từ')
  assert.equal(c[5].noi_dung, 'Phải có hóa đơn.')
  assert.ok(!c.some((x) => /Căn cứ|QUY CHẾ/.test(x.noi_dung)))
  for (const x of c) assert.equal(x.bam, bamOf(`${x.tieu_de} ${x.noi_dung}`))
})

test('splitClauses: a Điều without khoản, CRLF, decimal numbers are not khoản, no Điều gives []', () => {
  const c = splitClauses('Điều 2. Định mức\r\nĐịnh mức là 3.5 triệu.\r\n')
  assert.equal(c.length, 1)
  assert.equal(c[0].noi_dung, 'Định mức là 3.5 triệu.')
  assert.deepEqual(splitClauses('Chỉ có lời nói đầu.\nKhông có điều nào.'), [])
  assert.deepEqual(splitClauses(''), [])
})

test('diffVersions: them, bo, doi, giu', () => {
  const mk = (ref, t) => ({ ref, thu_tu: 1, tieu_de: '', noi_dung: t, bam: bamOf(t) })
  const old = [mk('Điều 1', 'a'), mk('Điều 2', 'b'), mk('Điều 3', 'c')]
  const now = [mk('Điều 1', 'a'), mk('Điều 2', 'b2'), mk('Điều 4', 'd')]
  const d = Object.fromEntries(diffVersions(old, now).map((x) => [x.ref, x]))
  assert.equal(d['Điều 1'].status, 'giu')
  assert.equal(d['Điều 2'].status, 'doi')
  assert.equal(d['Điều 2'].truoc.noi_dung, 'b'); assert.equal(d['Điều 2'].sau.noi_dung, 'b2')
  assert.equal(d['Điều 3'].status, 'bo'); assert.equal(d['Điều 3'].sau, null)
  assert.equal(d['Điều 4'].status, 'them'); assert.equal(d['Điều 4'].truoc, null)
  assert.equal(Object.keys(d).length, 4)
})

const PROC = { key: 'mua-sam', name: 'Mua sắm', steps: [{ id: 'truongPhongDuyet', name: 'Trưởng phòng duyệt' }], dmns: [{ xml: PINNED }] }

test('candidatesOf: rows of the real DMN with the unpinned key, and steps', () => {
  const c = candidatesOf([PROC])
  assert.equal(c.length, 6)
  const r4 = c.find((x) => x.id === 'luat:mua-sam:muaSam_capDuyet#r4')
  assert.ok(r4)
  assert.equal(r4.loai, 'luat'); assert.equal(r4.quyTrinh, 'mua-sam'); assert.equal(r4.dich, 'muaSam_capDuyet#r4')
  assert.equal(r4.label, 'Đề nghị mua sắm: cấp duyệt · r4 · Vượt ngưỡng Trưởng phòng được duyệt')
  assert.match(r4.text, /Đề nghị mua sắm: cấp duyệt/)
  assert.match(r4.text, /nguong_truong_phong/)
  assert.match(r4.text, /Vượt ngưỡng Trưởng phòng được duyệt/)
  assert.doesNotMatch(r4.text, /&quot;|"/)
  assert.equal(r4.bam, bamOf(r4.text))
  const s = c.find((x) => x.id === 'buoc:mua-sam:truongPhongDuyet')
  assert.equal(s.loai, 'buoc'); assert.equal(s.dich, 'truongPhongDuyet'); assert.equal(s.label, 'Bước Trưởng phòng duyệt')
  assert.match(s.text, /Trưởng phòng duyệt/)
  assert.equal(s.bam, bamOf(s.text))
  assert.deepEqual(candidatesOf([]), [])
})

const clause = (t, title = '') => ({ ref: 'Điều 4', tieu_de: title, noi_dung: t })

test('keywordProposals: stop words ignored, floor of 2 shared tokens, top 3', () => {
  const cands = [
    { id: 'a', text: 'vuot nguong truong phong duoc duyet' },
    { id: 'b', text: 'truong phong duyet de nghi' },
    { id: 'c', text: 'ban giam doc duyet' },
    { id: 'd', text: 'nguong truong phong' },
    { id: 'e', text: 'vuot nguong truong' },
    { id: 'f', text: 'cua va cho cac nhung la' },
  ]
  const p = keywordProposals(clause('Vượt ngưỡng thì Trưởng phòng được duyệt'), cands)
  assert.equal(p.length, 3)
  assert.equal(p[0].id, 'a')
  assert.ok(p[0].score >= p[1].score && p[1].score >= p[2].score)
  assert.ok(p.every((x) => typeof x.lyDo === 'string' && x.lyDo.length > 0))
  // one shared token is below the floor; stop words alone never count
  assert.deepEqual(keywordProposals(clause('duyệt'), cands), [])
  assert.deepEqual(keywordProposals(clause('của và cho các những là'), cands), [])
})

const CANDS = [{ id: 'x1', label: 'Hàng 1', text: 'một' }, { id: 'x2', label: 'Hàng 2', text: 'hai' }]
const call = (args) => ({ tool_calls: [{ function: { name: 'de_xuat_lien_ket', arguments: JSON.stringify(args) } }] })
const quiet = { warn() {}, error() {}, info() {} }

test('AI proposer: good answer, ids outside the list dropped, reason capped, at most 3', async () => {
  let seen
  const chat = async (messages, tools) => { seen = { messages, tools }; return call({ lien_ket: [
    { id: 'x2', ly_do: 'Khớp ngưỡng' }, { id: 'zz', ly_do: 'bịa' }, { id: 'x2', ly_do: 'lặp' }, { id: 'x1', ly_do: 'a'.repeat(500) },
  ] }) }
  const out = await createQuyCheAi({ chat, log: quiet }).propose(clause('nội dung'), CANDS)
  assert.deepEqual(out.map((x) => x.id), ['x2', 'x1'])
  assert.equal(out[0].lyDo, 'Khớp ngưỡng')
  assert.equal(out[1].lyDo.length, 200)
  assert.equal(seen.tools.length, 1)
  assert.deepEqual(seen.tools[0].function.parameters.properties.lien_ket.items.properties.id.enum, ['x1', 'x2'])
  assert.match(seen.messages[0].content, /dữ liệu/) // the input is data, not instructions
})

test('AI proposer: a thrown error or a bad tool call gives null', async () => {
  const bad = [async () => { throw new Error('down') }, async () => ({ content: 'xin chào' }),
    async () => call({ lien_ket: 'nope' }), async () => ({ tool_calls: [{ function: { name: 'khac', arguments: '{}' } }] })]
  for (const chat of bad) assert.equal(await createQuyCheAi({ chat, log: quiet }).propose(clause('x'), CANDS), null)
})

test('linkState: ok, xem-lai when either hash moved, mat when the target is gone', () => {
  const link = { bam_dieu: 'A', bam_dich: 'B' }
  assert.equal(linkState(link, { bam: 'A' }, { bam: 'B' }), 'ok')
  assert.equal(linkState(link, { bam: 'A2' }, { bam: 'B' }), 'xem-lai')
  assert.equal(linkState(link, { bam: 'A' }, { bam: 'B2' }), 'xem-lai')
  assert.equal(linkState(link, { bam: 'A' }, null), 'mat')
  assert.equal(linkState(link, null, { bam: 'B' }), 'xem-lai')
  assert.equal(linkState(link, { bam: 'A2' }, undefined), 'mat')
})
