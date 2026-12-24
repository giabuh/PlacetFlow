// SPDX-License-Identifier: Apache-2.0
// Pure policy module: clause splitter, version diff, link candidates from the real DMN, keyword and AI proposals, link state.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MAX_HEADINGS, bamOf, splitClauses, diffVersions, candidatesOf, keywordProposals, createQuyCheAi, linkState } from '../quy-che.ts'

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

test('bamOf is an md5 of NFC lower-cased text with collapsed spaces: blind to case and spacing, not to accents', () => {
  assert.match(bamOf('Hóa đơn'), /^[0-9a-f]{32}$/)
  assert.equal(bamOf(' Hóa  \n đơn '), bamOf('hóa đơn'))
  assert.equal(bamOf('Hóa đơn'), bamOf('Hóa đơn'.normalize('NFD')))
  assert.notEqual(bamOf('tăng'), bamOf('tầng'))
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

test('splitClauses: cross-references and repeated numbers do not open clauses', () => {
  const a = splitClauses('Điều 5. Thẩm quyền\nNgười duyệt theo\nĐiều 4 của quy chế này.\nĐiều 6. Khác')
  assert.deepEqual(a.map((x) => x.ref), ['Điều 5', 'Điều 6'])
  assert.equal(a[0].noi_dung, 'Người duyệt theo Điều 4 của quy chế này.')
  const b = splitClauses('Điều 3. A\nNhư\nĐiều 4.2 đã nêu\nĐiều 4. B')
  assert.deepEqual(b.map((x) => x.ref), ['Điều 3', 'Điều 4'])
  assert.equal(b[0].noi_dung, 'Như Điều 4.2 đã nêu')
  const c = splitClauses('Điều 2. A\n1. một\n2. hai\n1. lại một\n3. ba')
  assert.deepEqual(c.map((x) => x.ref), ['Điều 2', 'Điều 2.1', 'Điều 2.2', 'Điều 2.3'])
  assert.equal(c[2].noi_dung, 'hai 1. lại một')
  const d = splitClauses('Điều 4. Một\nnội dung\nĐiều 4. Hai\nnội dung nữa')
  assert.deepEqual(d.map((x) => x.ref), ['Điều 4'])
  assert.equal(new Set(splitClauses(TEXT).map((x) => x.ref)).size, 6)
})

test('splitClauses: a wrapped forward reference does not swallow the real clauses', () => {
  const lines = ['Điều 1. A', 'a', 'Điều 2. B', 'b', 'Điều 3. C', 'Người duyệt theo', 'Điều 7 của quy chế này.']
  for (const n of [4, 5, 6, 7, 8]) lines.push(`Điều ${n}. T${n}`, `nội dung ${n}`)
  const a = splitClauses(lines.join('\n'))
  assert.deepEqual(a.map((x) => x.ref), [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Điều ${n}`))
  assert.equal(a[2].noi_dung, 'Người duyệt theo Điều 7 của quy chế này.')
  const b = splitClauses('Điều 1. A\nxem\nĐiều 2 dưới đây.\nĐiều 2. B\nĐiều 3. C')
  assert.deepEqual(b.map((x) => x.ref), ['Điều 1', 'Điều 2', 'Điều 3'])
  assert.equal(b[0].noi_dung, 'xem Điều 2 dưới đây.')
  // equal-length tie: a fake "Điều 2." before the real one, the later occurrence wins
  const c = splitClauses('Điều 1. A\nxem\nĐiều 2. giả\nĐiều 2. Thật\nnội dung')
  assert.deepEqual(c.map((x) => x.tieu_de), ['A', 'Thật'])
  assert.equal(c[0].noi_dung, 'xem Điều 2. giả')
})

test('splitClauses: headings without punctuation, and an uppercase-word forward reference', () => {
  const a = splitClauses('Điều 1 Phạm vi\nmột\nĐiều 2 Định mức\nhai\nĐiều 3 của quy chế\nba')
  assert.deepEqual(a.map((x) => [x.ref, x.tieu_de]), [['Điều 1', 'Phạm vi'], ['Điều 2', 'Định mức']])
  assert.equal(a[1].noi_dung, 'hai Điều 3 của quy chế ba')
  const lines = ['Điều 1 A', 'a', 'Điều 2 B', 'b', 'Điều 3 C', 'Người duyệt theo', 'Điều 8 Quy chế này.']
  for (const n of [4, 5, 6, 7, 8]) lines.push(`Điều ${n} T${n}`, `nội dung ${n}`)
  const b = splitClauses(lines.join('\n'))
  assert.deepEqual(b.map((x) => x.ref), [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `Điều ${n}`))
  assert.equal(b[2].noi_dung, 'Người duyệt theo Điều 8 Quy chế này.')
  assert.equal(b[7].noi_dung, 'nội dung 8')
})

test('splitClauses: chapter heading needs a real heading shape, years are kept, em dash stripped', () => {
  const a = splitClauses('Điều 1. A\nnội dung\nChương II của quy chế này và\ntiếp\nChương III. Quy định chung\nCHƯƠNG IV QUY ĐỊNH')
  assert.equal(a[0].noi_dung, 'nội dung Chương II của quy chế này và tiếp')
  assert.equal(splitClauses('Điều 1. A\nnăm\n2024\nhết')[0].noi_dung, 'năm 2024 hết')
  assert.equal(splitClauses('Điều 1 — Phạm vi\nx')[0].tieu_de, 'Phạm vi')
})

test('splitClauses: page numbers dropped, chapter headings end a clause, dash stripped from title', () => {
  const v1 = splitClauses('Điều 1 - Phạm vi\nNội dung một\nhai.\nChương II\nQUY ĐỊNH CHUNG\nĐiều 2: Hai\nx')
  assert.equal(v1[0].tieu_de, 'Phạm vi')
  assert.equal(v1[0].noi_dung, 'Nội dung một hai.')
  const w1 = splitClauses('Điều 1. A\nNội dung một\n12\nhai.')
  const w2 = splitClauses('Điều 1. A\nNội dung một\nhai.\nTrang 13')
  assert.equal(w1[0].bam, w2[0].bam)
  assert.equal(w1[0].noi_dung, 'Nội dung một hai.')
  const m = splitClauses('Điều 1. A\nMục 3. Nhóm\nvăn bản thừa\nĐiều 2. B')
  assert.equal(m[0].noi_dung, '')
})

test('diffVersions: them, bo, doi, giu', () => {
  const mk = (ref: string, t: string) => ({ ref, thu_tu: 1, tieu_de: '', noi_dung: t, bam: bamOf(t) })
  const old = [mk('Điều 1', 'a'), mk('Điều 2', 'b'), mk('Điều 3', 'c')]
  const now = [mk('Điều 1', 'a'), mk('Điều 2', 'b2'), mk('Điều 4', 'd')]
  const d = Object.fromEntries(diffVersions(old, now).map((x) => [x.ref, x]))
  assert.equal(d['Điều 1'].status, 'giu')
  assert.equal(d['Điều 2'].status, 'doi')
  assert.equal(d['Điều 2'].truoc!.noi_dung, 'b'); assert.equal(d['Điều 2'].sau!.noi_dung, 'b2')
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
  assert.equal(r4.label, 'Đề nghị mua sắm: cấp duyệt · dòng 4 · Vượt ngưỡng Trưởng phòng được duyệt')
  assert.match(r4.text, /Đề nghị mua sắm: cấp duyệt/)
  assert.match(r4.text, /nguong_truong_phong/)
  assert.match(r4.text, /Vượt ngưỡng Trưởng phòng được duyệt/)
  assert.doesNotMatch(r4.text, /&quot;|"/)
  assert.equal(r4.bam, bamOf(r4.text))
  const s = c.find((x) => x.id === 'buoc:mua-sam:truongPhongDuyet')!
  assert.equal(s.loai, 'buoc'); assert.equal(s.dich, 'truongPhongDuyet'); assert.equal(s.label, 'Bước Trưởng phòng duyệt')
  assert.match(s.text, /Trưởng phòng duyệt/)
  assert.equal(s.bam, bamOf(s.text))
  assert.deepEqual(candidatesOf([]), [])
})

test('candidatesOf: a malformed DMN skips only itself; unnamed step uses its id; rule without id skipped', () => {
  const noId = DMN.replace('<rule id="r5">', '<rule>')
  const c = candidatesOf([{ key: 'p', name: 'P', steps: [{ id: 't1' }], dmns: [{ xml: '<definitions><oops>' }, { xml: noId }] }])
  assert.equal(c.length, 5)
  assert.ok(!c.some((x) => x.id.endsWith('#r5')))
  assert.equal(c.find((x) => x.loai === 'buoc')!.label, 'Bước t1')
})

const clause = (t: string, title = '') => ({ ref: 'Điều 4', tieu_de: title, noi_dung: t })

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
  assert.deepEqual(keywordProposals(clause('Quy chế này áp dụng cho mọi đơn vị.'), [{ id: 'q', text: 'Mua sắm đơn vị quy chế áp dụng mọi' }]), [])
})

test('keywordProposals: lyDo shows the original accented words', () => {
  const p = keywordProposals(clause('Trưởng đơn vị duyệt'), [{ id: 's', text: 'Mua sắm Trưởng đơn vị duyệt' }])
  assert.match(p[0].lyDo, /Trưởng/)
  assert.match(p[0].lyDo, /duyệt/)
})

const CANDS = [{ id: 'x1', label: 'Hàng 1', text: 'một' }, { id: 'x2', label: 'Hàng 2', text: 'hai' }]
const call = (args: Record<string, unknown>) => ({ tool_calls: [{ function: { name: 'de_xuat_lien_ket', arguments: JSON.stringify(args) } }] })
const quiet = { warn() {}, error() {}, info() {} }

test('AI proposer: good answer, ids outside the list dropped, reason capped, at most 3', async () => {
  let seen: { messages: Array<{ role: string; content: string }>; tools: Array<{ function: { parameters: { properties: { lien_ket: { items: { properties: { id: { enum: string[] } } } } } } } }> } | undefined
  const chat = async (messages: Array<{ role: string; content: string }>, tools?: unknown[]) => { seen = { messages, tools } as typeof seen; return call({ lien_ket: [
    { id: 'x2', ly_do: 'Khớp ngưỡng' }, { id: 'zz', ly_do: 'bịa' }, { id: 'x2', ly_do: 'lặp' }, { id: 'x1', ly_do: 'a'.repeat(500) },
  ] }) }
  const out = await createQuyCheAi({ chat, log: quiet }).propose(clause('nội dung'), CANDS) as Array<{ id: string; lyDo: string }>
  assert.deepEqual(out.map((x) => x.id), ['x2', 'x1'])
  assert.equal(out[0].lyDo, 'Khớp ngưỡng')
  assert.equal(out[1].lyDo.length, 200)
  assert.equal(seen!.tools.length, 1)
  assert.deepEqual(seen!.tools[0].function.parameters.properties.lien_ket.items.properties.id.enum, ['x1', 'x2'])
  assert.match(seen!.messages[0].content, /dữ liệu/) // the input is data, not instructions
})

test('AI proposer: only unknown ids gives null, an empty list stays empty, null clause gives null', async () => {
  const ai = (lien_ket: Array<{ id: string; ly_do: string }>) => createQuyCheAi({ chat: async () => call({ lien_ket }), log: quiet })
  assert.equal(await ai([{ id: 'zz', ly_do: 'bịa' }]).propose(clause('x'), CANDS), null)
  assert.deepEqual(await ai([]).propose(clause('x'), CANDS), [])
  assert.equal(await ai([]).propose(null, CANDS), null)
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

test('splitClauses: more than MAX_HEADINGS candidate headings is refused, the limit itself is fine', () => {
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `Điều ${i + 1}. Tiêu đề\nNội dung.`).join('\n')
  assert.equal(MAX_HEADINGS, 2000)
  assert.equal(splitClauses(lines(MAX_HEADINGS)).length, MAX_HEADINGS)
  assert.throws(() => splitClauses(lines(MAX_HEADINGS + 1)), { code: 'TOO_MANY_HEADINGS' })
})
