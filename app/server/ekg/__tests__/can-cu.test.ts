// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canCuOf, createCanCu } from '../can-cu.ts'

const policies = [{ ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu nội bộ', phien_ban: 2 }]
const clauses = [
  { ma: 'quy-che-chi-tieu', phien_ban: 2, ref: 'Điều 4', thu_tu: 4, tieu_de: 'Thẩm quyền', noi_dung: 'x'.repeat(2500), bam: 'b4' },
  { ma: 'quy-che-chi-tieu', phien_ban: 2, ref: 'Điều 3', thu_tu: 3, tieu_de: 'Hạn mức', noi_dung: 'Ba', bam: 'b3' },
  { ma: 'quy-che-chi-tieu', phien_ban: 1, ref: 'Điều 9', thu_tu: 9, tieu_de: 'Cũ', noi_dung: 'Chín', bam: 'b9' },
]
const link = (ref: string, loai: string, dich: string, bam_dieu: string, bam_dich: string) => ({ ma: 'quy-che-chi-tieu', ref, loai, quy_trinh: 'mua-sam', dich, trang_thai: 'dong-y', bam_dieu, bam_dich })
const candidates = new Map([
  ['buoc:mua-sam:truongPhong', { label: 'Bước Trưởng phòng duyệt', bam: 'c1' }],
  ['luat:mua-sam:cap-duyet#r4', { label: 'Cấp duyệt · r4 · Vượt ngưỡng', bam: 'c2' }],
])

test('one entry per clause of the latest version, ordered by thu_tu, targets by loai then dich', () => {
  const out = canCuOf({ policies, clauses, candidates, taskKey: 'truongPhong', links: [
    link('Điều 4', 'luat', 'cap-duyet#r4', 'b4', 'c2'), link('Điều 4', 'buoc', 'truongPhong', 'b4', 'c1'), link('Điều 3', 'luat', 'cap-duyet#r4', 'b3', 'c2')] })
  assert.deepEqual(out.map((c) => c.ref), ['Điều 3', 'Điều 4'])
  assert.deepEqual(out[1].mucTieu.map((m) => [m.loai, m.nhan, m.buocNay, m.tinhTrang]),
    [['buoc', 'Bước Trưởng phòng duyệt', true, 'ok'], ['luat', 'Cấp duyệt · r4 · Vượt ngưỡng', false, 'ok']])
  assert.equal(out[1].noiDung.length, 2001)
  assert.ok(out[1].noiDung.endsWith('…'))
  assert.deepEqual({ ma: out[0].ma, ten: out[0].ten, phienBan: out[0].phienBan, bam: out[0].bam },
    { ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu nội bộ', phienBan: 2, bam: 'b3' })
})
test('a changed clause is "xem-lai", a gone target is left out, a clause only in an old version is left out', () => {
  const out = canCuOf({ policies, clauses, candidates, taskKey: 'x', links: [
    link('Điều 3', 'luat', 'cap-duyet#r4', 'OLD', 'c2'), link('Điều 4', 'luat', 'cap-duyet#r99', 'b4', 'c9'), link('Điều 9', 'buoc', 'truongPhong', 'b9', 'c1')] })
  assert.deepEqual(out.map((c) => [c.ref, c.mucTieu.map((m) => m.tinhTrang)]), [['Điều 3', ['xem-lai']]])
})
test('unreadable candidates: the target keeps its raw id and an unknown state', () => {
  const [c] = canCuOf({ policies, clauses, candidates: null, taskKey: 'truongPhong', links: [link('Điều 3', 'buoc', 'truongPhong', 'b3', 'c1')] })
  assert.deepEqual(c.mucTieu, [{ loai: 'buoc', dich: 'truongPhong', nhan: 'truongPhong', buocNay: true, tinhTrang: null }])
})
test('no links → [], and at most 30 clauses', () => {
  assert.deepEqual(canCuOf({ policies, clauses, candidates, taskKey: 'x', links: [] }), [])
  const many = Array.from({ length: 40 }, (_, i) => ({ ma: 'quy-che-chi-tieu', phien_ban: 2, ref: `K${i}`, thu_tu: 10 + i, tieu_de: '', noi_dung: 'n', bam: `k${i}` }))
  assert.equal(canCuOf({ policies, clauses: many, candidates: null, taskKey: 'x', links: many.map((c) => link(c.ref, 'buoc', 's', c.bam, 'z')) }).length, 30)
})

// createCanCu: a fake gateway records every path it is asked for.
const fakeGw = (rows: (path: string) => unknown, failOn?: string) => {
  const paths: string[] = []
  const gw = async (_svc: string, path: string) => {
    paths.push(path)
    if (failOn && path.includes(failOn)) throw new Error('postgrest down')
    return rows(path)
  }
  return { gw, paths }
}
const task = { processDefinitionId: 'mua sam/x:3:abc', taskDefinitionKey: 'truongPhong' }
const dbRows = (path: string) => (path.includes('/quy_che_lien_ket') ? [link('Điều 3', 'buoc', 'truongPhong', 'b3', 'c1')]
  : path.includes('/quy_che_dieu') ? clauses : policies)

test('createCanCu: the process key is URL-encoded and only confirmed links are asked for', async () => {
  const { gw, paths } = fakeGw(dbRows)
  await createCanCu({ gw, rawXml: async () => { throw new Error('no bpmn') } })('svc', task)
  assert.ok(paths[0].includes('quy_trinh=eq.mua%20sam%2Fx'))
  assert.ok(paths[0].includes('trang_thai=eq.dong-y'))
})
test('createCanCu: no links → [] without reading quy_che', async () => {
  const { gw, paths } = fakeGw(() => [])
  assert.deepEqual(await createCanCu({ gw, rawXml: async () => '' })('svc', task), [])
  assert.equal(paths.length, 1)
})
test('createCanCu: a failed quy_che read propagates', async () => {
  const { gw } = fakeGw(dbRows, '/data/quy_che?')
  await assert.rejects(createCanCu({ gw, rawXml: async () => '' })('svc', task), /postgrest down/)
})
test('createCanCu: unreadable rawXml → ids as labels, unknown state, one warning', async () => {
  const { gw } = fakeGw(dbRows)
  const warns: unknown[][] = []
  const out = await createCanCu({ gw, rawXml: async () => { throw new Error('flowable down') }, log: { warn: (...a: unknown[]) => warns.push(a) } })('svc', task)
  assert.deepEqual(out[0].mucTieu, [{ loai: 'buoc', dich: 'truongPhong', nhan: 'truongPhong', buocNay: true, tinhTrang: null }])
  assert.equal(warns.length, 1)
})
