// SPDX-License-Identifier: Apache-2.0
// Pure diff of two process versions on the real mua-sam files: steps, step order, decision table rows, clause effects.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { shapeOf, stepEdges, diffShapes, clauseEffects } from '../thay-doi.ts'
import type { LinkCandidate, ProcessShape, QuyCheLienKetRow, RuleTableDiff, ShapeDiff, StepDiffItem } from '../types.ts'

const read = (f: string): string => readFileSync(new URL(`../../../processes/doanh-nghiep/${f}`, import.meta.url), 'utf8')
const BPMN = read('mua-sam.bpmn20.xml')
const CAP = read('mua-sam.cap-duyet.dmn')
const DK = read('mua-sam.dieu-kien.dmn')

const shape = (bpmn = BPMN, dmns = [CAP, DK]): ProcessShape => shapeOf({ key: 'mua-sam', name: 'Đề nghị mua sắm', bpmn, dmns: dmns.map((xml) => ({ xml })) })
// A string edit that must hit, so a typo in a test cannot turn a change into a no-op.
const edit = (src: string, from: string, to: string): string => { assert.ok(src.includes(from), `missing: ${from}`); return src.replace(from, to) }
const stepOf = (diff: ShapeDiff, id: string): StepDiffItem => diff.buoc.find((b) => b.id === id)!
const tableOf = (diff: ShapeDiff, key: string): RuleTableDiff => diff.luat.find((t) => t.key === key)!

test('shapeOf reads the userTasks in document order with groups, assignee and step-level next steps', () => {
  const s = shape()
  assert.deepEqual(s.steps.map((x) => x.id), ['tpReview', 'bgdReview', 'supplement'])
  const by = Object.fromEntries(s.steps.map((x) => [x.id, x]))
  assert.equal(by.tpReview.ten, 'Trưởng phòng duyệt')
  assert.deepEqual(by.tpReview.nhom, ['${cb_nhom_truong_don_vi}'])
  assert.deepEqual(by.bgdReview.nhom, ['ban-giam-doc'])
  assert.deepEqual(by.supplement.nhom, ['${initiator}'])
  // hidden gateway, dmn and lookup tasks are walked through; the end events collapse into ket-thuc
  assert.deepEqual(by.tpReview.tiepTheo, ['bgdReview', 'ket-thuc', 'supplement'])
  assert.deepEqual(by.bgdReview.tiepTheo, ['bgdReview', 'ket-thuc', 'supplement'])
  assert.deepEqual(by.supplement.tiepTheo, ['bgdReview', 'tpReview'])
})

test('stepEdges walks every non-task node, starts at bat-dau, dedups and sorts', () => {
  const edges = stepEdges(BPMN)
  assert.deepEqual(edges.filter(([f]) => f === 'bat-dau'), [['bat-dau', 'bgdReview'], ['bat-dau', 'tpReview']])
  const key = (e: [string, string]): string => e.join('\u0000')
  assert.deepEqual(edges.map(key), edges.map(key).sort())
  assert.equal(new Set(edges.map((e) => e.join('>'))).size, edges.length)
  assert.ok(edges.some(([f, t]) => f === 'bgdReview' && t === 'ket-thuc'))
  assert.deepEqual(shape().edges, edges)
})

test('shapeOf: candidates hold rows and steps; rows carry table, tableName and ruleId; a malformed DMN leaves its rows out', () => {
  const s = shape()
  assert.equal(s.candidates.filter((c) => c.loai === 'buoc').length, 3)
  assert.ok(s.rows.length >= 5)
  const r = s.rows.find((x) => x.dich === 'muaSam_capDuyet#r2')!
  assert.equal(r.table, 'muaSam_capDuyet')
  assert.equal(r.tableName, 'Đề nghị mua sắm: cấp duyệt')
  assert.equal(r.ruleId, 'r2')
  assert.equal(r.loai, 'luat')
  const broken = shape(BPMN, ['<not xml', DK])
  assert.deepEqual([...new Set(broken.rows.map((x) => x.table))], ['muaSam_dieuKien'])
})

test('same files twice: nothing changed', () => {
  const d = diffShapes(shape(), shape())
  assert.ok(d.buoc.every((b) => b.trangThai === 'giu' && b.doi.length === 0))
  assert.deepEqual(d.luat, [])
})

test('a renamed step is doi / ten', () => {
  const d = diffShapes(shape(), shape(edit(BPMN, 'id="tpReview" name="Trưởng phòng duyệt"', 'id="tpReview" name="Trưởng phòng xét duyệt"')))
  const b = stepOf(d, 'tpReview')
  assert.equal(b.trangThai, 'doi')
  assert.deepEqual(b.doi, ['ten'])
  assert.equal(b.truoc!.ten, 'Trưởng phòng duyệt')
  assert.equal(b.sau!.ten, 'Trưởng phòng xét duyệt')
  assert.equal(stepOf(d, 'bgdReview').trangThai, 'giu')
})

test('changed groups (sorted, trimmed) are doi / nhom; the same groups in another order are not a change', () => {
  const same = diffShapes(shape(), shape(edit(BPMN, 'flowable:candidateGroups="ban-giam-doc"', 'flowable:candidateGroups=" ban-giam-doc , "')))
  assert.equal(stepOf(same, 'bgdReview').trangThai, 'giu')
  const s = shape(edit(BPMN, 'flowable:candidateGroups="ban-giam-doc"', 'flowable:candidateGroups="ke-toan, ban-giam-doc"'))
  assert.deepEqual(s.steps.find((x) => x.id === 'bgdReview')!.nhom, ['ban-giam-doc', 'ke-toan'])
  const b = stepOf(diffShapes(shape(), s), 'bgdReview')
  assert.deepEqual(b.doi, ['nhom'])
  assert.deepEqual(b.sau!.nhom, ['ban-giam-doc', 'ke-toan'])
})

test('a re-routed flow is doi / tiepTheo, through the hidden gateway', () => {
  // the reject branch of bgdReview now goes to the supplement step instead of the end
  const after = shape(edit(BPMN, 'id="rejectedBgd" name="Từ chối" sourceRef="gwDecisionBgd" targetRef="end-rejected"', 'id="rejectedBgd" name="Từ chối" sourceRef="gwDecisionBgd" targetRef="tpReview"'))
  const d = diffShapes(shape(), after)
  const b = stepOf(d, 'bgdReview')
  assert.deepEqual(b.doi, ['tiepTheo'])
  assert.ok(b.sau!.tiepTheo.includes('tpReview'))
  assert.equal(stepOf(d, 'tpReview').trangThai, 'giu')
})

test('doi lists ten, nhom and tiepTheo in that order', () => {
  let x = edit(BPMN, 'id="bgdReview" name="Ban Giám đốc duyệt" flowable:candidateGroups="ban-giam-doc"', 'id="bgdReview" name="Ban GĐ" flowable:candidateGroups="ke-toan"')
  x = edit(x, 'id="rejectedBgd" name="Từ chối" sourceRef="gwDecisionBgd" targetRef="end-rejected"', 'id="rejectedBgd" name="Từ chối" sourceRef="gwDecisionBgd" targetRef="tpReview"')
  assert.deepEqual(stepOf(diffShapes(shape(), shape(x)), 'bgdReview').doi, ['ten', 'nhom', 'tiepTheo'])
})

test('an added and a removed userTask: them / bo, order is after steps then removed steps', () => {
  const task = '<userTask id="kiemTra" name="Kiểm tra thêm" flowable:candidateGroups="ke-toan"/>'
  const added = shape(edit(BPMN, '<serviceTask id="issue" ', `${task}<serviceTask id="issue" `))
  const d = diffShapes(shape(), added)
  const b = stepOf(d, 'kiemTra')
  assert.equal(b.trangThai, 'them')
  assert.equal(b.truoc, null)
  assert.deepEqual(b.sau, { ten: 'Kiểm tra thêm', nhom: ['ke-toan'], tiepTheo: [] })
  const back = diffShapes(added, shape())
  assert.equal(stepOf(back, 'kiemTra').trangThai, 'bo')
  assert.equal(stepOf(back, 'kiemTra').sau, null)
  assert.equal(back.buoc.at(-1)!.id, 'kiemTra')
  assert.deepEqual(d.buoc.map((x) => x.id), ['tpReview', 'bgdReview', 'supplement', 'kiemTra'])
})

test('a cycle among non-task nodes does not hang the walk', () => {
  const loop = edit(BPMN, '<endEvent id="end-approved"', '<sequenceFlow id="loopBack" sourceRef="gwIssued" targetRef="gwIssued"/><endEvent id="end-approved"')
  assert.ok(stepEdges(loop).length > 0)
})

test('a DMN cell changed in place: table doi, row doi with text before and after', () => {
  const after = shape(BPMN, [edit(CAP, '<rule id="r1"><inputEntry id="r1i1"><text>== false</text>', '<rule id="r1"><inputEntry id="r1i1"><text>== true</text>'), DK])
  const d = diffShapes(shape(), after)
  assert.deepEqual(d.luat.map((t) => t.key), ['muaSam_capDuyet'])
  const t = d.luat[0]
  assert.equal(t.trangThai, 'doi')
  assert.equal(t.ten, 'Đề nghị mua sắm: cấp duyệt')
  assert.equal(t.dong.length, 1)
  assert.equal(t.dong[0].trangThai, 'doi')
  assert.equal(t.dong[0].truoc!.id, 'luat:mua-sam:muaSam_capDuyet#r1')
  assert.notEqual(t.dong[0].truoc!.text, t.dong[0].sau!.text)
})

test('a pinned decision key matches its unpinned twin', () => {
  const pinned = edit(CAP, 'id="muaSam_capDuyet"', 'id="muaSam_capDuyet__0123456789abcdef0123456789abcdef"')
  assert.deepEqual(diffShapes(shape(), shape(BPMN, [pinned, DK])).luat, [])
})

test('a rule inserted above: the rest are doi-cho (same text, new position), the new one is them', () => {
  const lines = CAP.split('\n')
  const first = lines.findIndex((l) => l.includes('<rule id="r1"'))
  const renumbered = lines.map((l) => l.replace(/id="r(\d+)/g, (_, n) => `id="r${Number(n) + 1}`))
  const inserted = lines[first].replace('<text>== false</text>', '<text>== true</text>')
  renumbered.splice(first, 0, inserted)
  const d = diffShapes(shape(), shape(BPMN, [renumbered.join('\n'), DK]))
  const t = tableOf(d, 'muaSam_capDuyet')
  const by = Object.fromEntries(t.dong.map((x) => [x.sau?.id ?? x.truoc!.id, x.trangThai]))
  const n = shape().rows.filter((r) => r.table === 'muaSam_capDuyet').length
  assert.equal(t.dong.filter((x) => x.trangThai === 'doi-cho').length, n)
  assert.equal(by['luat:mua-sam:muaSam_capDuyet#r1'], 'them')
  assert.equal(t.dong.filter((x) => x.trangThai === 'them').length, 1)
  assert.equal(t.trangThai, 'doi')
  // sorted by after id
  const ids = t.dong.map((x) => x.sau!.id)
  assert.deepEqual(ids, [...ids].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })))
})

test('a removed rule is bo; a removed and an added decision are bo / them with every row', () => {
  const noR5 = CAP.split('\n').filter((l) => !l.includes('<rule id="r5"')).join('\n')
  const t = tableOf(diffShapes(shape(), shape(BPMN, [noR5, DK])), 'muaSam_capDuyet')
  assert.deepEqual(t.dong.map((x) => [x.trangThai, x.truoc!.id.split('#')[1], x.sau]), [['bo', 'r5', null]])
  const extra = edit(DK, '</definitions>', '<decision id="muaSam_moi" name="Bảng mới"><decisionTable id="t" hitPolicy="FIRST"><input id="i1" label="A"><inputExpression id="e1" typeRef="string"><text>a</text></inputExpression></input><output id="o1" name="x" typeRef="string"/><rule id="r1"><inputEntry id="x1"><text>== "1"</text></inputEntry><outputEntry id="x2"><text>"u"</text></outputEntry></rule><rule id="r2"><inputEntry id="x3"><text>== "2"</text></inputEntry><outputEntry id="x4"><text>"v"</text></outputEntry></rule></decisionTable></decision></definitions>')
  const add = diffShapes(shape(), shape(BPMN, [CAP, extra]))
  assert.deepEqual(add.luat.map((x) => [x.key, x.ten, x.trangThai, x.dong.map((r) => r.trangThai)]), [['muaSam_moi', 'Bảng mới', 'them', ['them', 'them']]])
  const gone = diffShapes(shape(BPMN, [CAP, extra]), shape())
  assert.deepEqual(gone.luat.map((x) => [x.key, x.ten, x.trangThai, x.dong.map((r) => r.trangThai)]), [['muaSam_moi', 'Bảng mới', 'bo', ['bo', 'bo']]])
})

// ---------- clause effects ----------
const linkOf = (c: LinkCandidate, extra: Partial<QuyCheLienKetRow> = {}): Omit<QuyCheLienKetRow, 'trang_thai'> & { trang_thai?: string } => ({ ma: 'qc', ref: 'Điều 2', loai: c.loai, quy_trinh: 'mua-sam', dich: c.dich, bam_dieu: 'D', bam_dich: c.bam, ...extra })
const clauses = { 'qc#Điều 2': { ten: 'Quy chế chi', tieuDe: 'Thẩm quyền', bam: 'D' } }

test('clauseEffects: ok stays unlisted; a changed row is ok to xem-lai (no dichMoi); a link to another process is ignored', () => {
  const before = shape()
  const r2 = before.candidates.find((c) => c.dich === 'muaSam_capDuyet#r2')!
  const after = shape(BPMN, [edit(CAP, '<rule id="r2"><inputEntry id="r2i1"><text>-</text></inputEntry><inputEntry id="r2i2"><text>== false</text>', '<rule id="r2"><inputEntry id="r2i1"><text>-</text></inputEntry><inputEntry id="r2i2"><text>== true</text>'), DK])
  const r1 = before.candidates.find((c) => c.dich === 'muaSam_capDuyet#r1')!
  const links = [linkOf(r1), linkOf(r2), linkOf(r2, { quy_trinh: 'khac' })]
  const diff = diffShapes(before, after)
  const out = clauseEffects({ links, clauses, before: before.candidates, after: after.candidates, diff })
  assert.equal(out.lienKet.length, 1)
  assert.deepEqual(out.lienKet[0], { ma: 'qc', ten: 'Quy chế chi', ref: 'Điều 2', tieuDe: 'Thẩm quyền', loai: 'luat', dich: 'muaSam_capDuyet#r2',
    nhan: after.candidates.find((c) => c.dich === 'muaSam_capDuyet#r2')!.label, truoc: 'ok', sau: 'xem-lai', dichMoi: null })
})

test('clauseEffects: a removed row is ok to mat; dichMoi is the row that now holds the same text', () => {
  const before = shape()
  const cand = (s: ProcessShape, n: string): LinkCandidate => s.candidates.find((c) => c.dich === `muaSam_capDuyet#${n}`)!
  const noR5 = shape(BPMN, [CAP.split('\n').filter((l) => !l.includes('<rule id="r5"')).join('\n'), DK])
  const gone = clauseEffects({ links: [linkOf(cand(before, 'r5'))], clauses, before: before.candidates, after: noR5.candidates, diff: diffShapes(before, noR5) }).lienKet[0]
  assert.deepEqual([gone.truoc, gone.sau, gone.dichMoi, gone.nhan], ['ok', 'mat', null, cand(before, 'r5').label])
  // r4 is dropped and r5 takes its id: the old r4 text is gone, the old r5 text now lives at r4
  const lines = CAP.split('\n').filter((l) => !l.includes('<rule id="r4"'))
  const shifted = shape(BPMN, [lines.join('\n').replace('<rule id="r5"', '<rule id="r4"'), DK])
  const m = clauseEffects({ links: [linkOf(cand(before, 'r5'))], clauses, before: before.candidates, after: shifted.candidates, diff: diffShapes(before, shifted) }).lienKet[0]
  assert.deepEqual([m.sau, m.dichMoi], ['mat', 'muaSam_capDuyet#r4'])
})

test('clauseEffects: a link whose clause text changed is xem-lai although the row is the same; a missing clause is xem-lai', () => {
  const s = shape()
  const r1 = s.candidates.find((c) => c.dich === 'muaSam_capDuyet#r1')!
  const out = clauseEffects({ links: [linkOf(r1, { ref: 'Điều 9' })], clauses: { 'qc#Điều 9': { ten: 'Q', tieuDe: 'T', bam: 'other' } }, before: s.candidates, after: s.candidates, diff: diffShapes(s, s) })
  assert.deepEqual([out.lienKet[0].truoc, out.lienKet[0].sau, out.lienKet[0].ten], ['xem-lai', 'xem-lai', 'Q'])
  const none = clauseEffects({ links: [linkOf(r1)], clauses: {}, before: s.candidates, after: s.candidates, diff: diffShapes(s, s) })
  assert.equal(none.lienKet[0].ten, null)
  assert.equal(none.lienKet[0].tieuDe, null)
})

test('clauseEffects: added rows and steps without a link are chuaCoDieu; the ones with a link are not', () => {
  const before = shape()
  const added = shape(BPMN, [edit(CAP, '</decisionTable>', '<rule id="r9"><inputEntry id="r9i1"><text>== true</text></inputEntry><inputEntry id="r9i2"><text>-</text></inputEntry><inputEntry id="r9i3"><text>-</text></inputEntry><inputEntry id="r9i4"><text>-</text></inputEntry><outputEntry id="r9o1"><text>"ban-giam-doc"</text></outputEntry><outputEntry id="r9o2"><text>"Mới"</text></outputEntry></rule></decisionTable>'), DK])
  const diff = diffShapes(before, added)
  const out = clauseEffects({ links: [], clauses, before: before.candidates, after: added.candidates, diff })
  assert.deepEqual(out.chuaCoDieu.map((x) => [x.loai, x.dich]), [['luat', 'muaSam_capDuyet#r9']])
  assert.match(out.chuaCoDieu[0].nhan, /dòng 6 · Mới/)
  const newRow = added.candidates.find((c) => c.dich === 'muaSam_capDuyet#r9')!
  const linked = clauseEffects({ links: [linkOf(newRow)], clauses, before: before.candidates, after: added.candidates, diff })
  assert.deepEqual(linked.chuaCoDieu, [])
})

test('clauseEffects sorts by ma, ref, loai, dich', () => {
  const s = shape()
  const cs = s.candidates.filter((c) => c.loai === 'luat').slice(0, 2)
  const gone = shape(BPMN, [])
  const links = [linkOf(cs[1], { ma: 'b' }), linkOf(cs[1], { ma: 'a', ref: 'Điều 3' }), linkOf(cs[0], { ma: 'a', ref: 'Điều 2' }), linkOf(cs[1], { ma: 'a', ref: 'Điều 2' })]
  const out = clauseEffects({ links, clauses: {}, before: s.candidates, after: gone.candidates, diff: diffShapes(s, gone) })
  assert.deepEqual(out.lienKet.map((x) => [x.ma, x.ref, x.dich]), [
    ['a', 'Điều 2', cs[0].dich], ['a', 'Điều 2', cs[1].dich], ['a', 'Điều 3', cs[1].dich], ['b', 'Điều 2', cs[1].dich]])
})

// A copy of rule r2 as r9 at the end of the table (the same text, so the same hash).
const withTwin = (): string => {
  const r2 = /<rule id="r2">[\s\S]*?<\/rule>/.exec(CAP)![0]
  return CAP.replace('</decisionTable>', `${r2.replaceAll('r2', 'r9')}</decisionTable>`)
}
const R2_TRUE = (xml: string): string => edit(xml, '<rule id="r2"><inputEntry id="r2i1"><text>-</text></inputEntry><inputEntry id="r2i2"><text>== false</text>', '<rule id="r2"><inputEntry id="r2i1"><text>-</text></inputEntry><inputEntry id="r2i2"><text>== true</text>')

test('twin rows: the unchanged twin stays giu and the edited row is doi, not a doi-cho / them / bo triple', () => {
  const twin = withTwin()
  const d = diffShapes(shape(BPMN, [twin, DK]), shape(BPMN, [R2_TRUE(twin), DK]))
  assert.deepEqual(tableOf(d, 'muaSam_capDuyet').dong.map((x) => [x.trangThai, x.truoc!.id, x.sau!.id]),
    [['doi', 'luat:mua-sam:muaSam_capDuyet#r2', 'luat:mua-sam:muaSam_capDuyet#r2']])
})

test('clauseEffects: dichMoi stays null when the link own row still holds the linked text (an identical twin exists)', () => {
  const twin = withTwin()
  const before = shape(BPMN, [twin, DK])
  const r2 = before.candidates.find((c) => c.dich === 'muaSam_capDuyet#r2')!
  const out = clauseEffects({ links: [linkOf(r2, { ref: 'Điều 9' })], clauses: { 'qc#Điều 9': { ten: 'Q', tieuDe: 'T', bam: 'changed' } }, before: before.candidates, after: before.candidates, diff: diffShapes(before, before) })
  assert.deepEqual([out.lienKet[0].truoc, out.lienKet[0].sau, out.lienKet[0].dichMoi], ['xem-lai', 'xem-lai', null])
})

test('clauseEffects: a link that was xem-lai and is ok now is still listed (the draft restored the linked text)', () => {
  const before = shape()
  const after = shape(BPMN, [R2_TRUE(CAP), DK])
  const now = after.candidates.find((c) => c.dich === 'muaSam_capDuyet#r2')!
  const out = clauseEffects({ links: [linkOf(now)], clauses, before: before.candidates, after: after.candidates, diff: diffShapes(before, after) })
  assert.deepEqual(out.lienKet.map((x) => [x.truoc, x.sau, x.dichMoi]), [['xem-lai', 'ok', null]])
})

test('clauseEffects: an added step without a link is chuaCoDieu (loai buoc), with a link it is not', () => {
  const before = shape()
  const task = '<userTask id="kiemTra" name="Kiểm tra thêm" flowable:candidateGroups="ke-toan"/>'
  const added = shape(edit(BPMN, '<serviceTask id="issue" ', `${task}<serviceTask id="issue" `))
  const diff = diffShapes(before, added)
  const out = clauseEffects({ links: [], clauses, before: before.candidates, after: added.candidates, diff })
  assert.deepEqual(out.chuaCoDieu.map((x) => [x.loai, x.dich, x.nhan]), [['buoc', 'kiemTra', 'Bước Kiểm tra thêm']])
  const step = added.candidates.find((c) => c.dich === 'kiemTra')!
  assert.deepEqual(clauseEffects({ links: [linkOf(step)], clauses, before: before.candidates, after: added.candidates, diff }).chuaCoDieu, [])
})
