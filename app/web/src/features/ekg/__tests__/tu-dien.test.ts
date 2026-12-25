// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nhomTuDien, tuDienView, type TuDienInput, type TuDienWarn } from '../tu-dien.ts'

type TestKhaiNiem = { ma: string; canhBao: TuDienWarn[] }
type TestNganSach = { donVi: string; soGhi?: number; doThi?: number; khop: boolean }
const row = (canhBao: TuDienWarn[]): TestKhaiNiem => ({ ma: 'Vendor.taxCode', canhBao })
const make = (over: Partial<TuDienInput<TestKhaiNiem, TestNganSach>> = {}): TuDienInput<TestKhaiNiem, TestNganSach> => ({ khaiNiem: [], nganSach: [{ donVi: 'A', soGhi: 1, doThi: 1, khop: true }], dongBoLuc: '2026-11-10T01:00:00Z', ...over })

test('no dictionary is an error state', () => assert.equal(tuDienView(null).state, 'loi'))

test('warnings carry the badge labels', () => {
  const v = tuDienView(make({ khaiNiem: [row(['chua-co-goc']), row(['nhieu-goc']), row([])] }))
  assert.deepEqual(v.rows.map((r) => r.badges), [['Chưa có nguồn làm chuẩn'], ['Nhiều nguồn cùng làm chuẩn'], []])
})

test('the budget block has its states', () => {
  assert.equal(tuDienView(make({ nganSach: null })).nganSach.state, 'loi')
  const never = tuDienView(make({ dongBoLuc: null })).nganSach
  assert.equal(never.state, 'chua-dong-bo')
  assert.ok(never.rows.every((r) => r.badge === null))
  assert.equal(never.coLech, false)
  const ok = tuDienView(make()).nganSach
  assert.deepEqual([ok.coLech, ok.rows[0].badge], [false, 'Khớp'])
  const off = tuDienView(make({ nganSach: [{ donVi: 'A', khop: true }, { donVi: 'B', khop: false }] })).nganSach
  assert.deepEqual([off.coLech, off.rows[1].badge], [true, 'Lệch'])
})

test('concepts group by kind with counts, deduplicated sources and the master marked', () => {
  const k = (ma: string, loaiNhan: string, canhBao: TuDienWarn[], goc: string[], nguon: Array<[string, string]>, quyTrinh: string[] = []) =>
    ({ ma, nhan: ma, loaiNhan, canhBao, goc: goc.map((view) => ({ view })), nguon: nguon.map(([view, nhan]) => ({ view, nhan })), quyTrinh: quyTrinh.map((ten) => ({ ten })) })
  const g = nhomTuDien([
    k('A.x', 'Nhà cung cấp', ['chua-co-goc'], [], [['v1', 'Kho']]),
    k('A.y', 'Nhà cung cấp', ['chua-co-goc', 'nhieu-goc'], ['v1'], [['v1', 'Kho'], ['v2', 'Kho'], ['v3', 'Kế toán']], ['Mua giấy']),
    k('B.z', 'Hợp đồng', [], ['v1'], [['v1', 'Kho']]),
  ])
  assert.deepEqual(g.map((x) => [x.loaiNhan, x.n, x.chuaCoGoc, x.nhieuGoc, x.coQuyTrinh]), [['Hợp đồng', 1, 0, false, false], ['Nhà cung cấp', 2, 2, true, true]])
  assert.deepEqual(g[1].rows[1].nguon, [{ nhan: 'Kho', goc: true }, { nhan: 'Kế toán', goc: false }])
  assert.equal(g[1].rows[1].quyTrinh, 'Mua giấy')
})

test('the panel groups by kind, closed, without codes or the budget block', async () => {
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const { lienThongNguon } = await import('../../../../dev/fixtures.ts')
  const { tuDien } = lienThongNguon()
  const html = await renderSfc('features/ekg/TuDien.vue', { tuDien })
  assert.match(html, /<details/)
  assert.doesNotMatch(html, /<details[^>]*\sopen/)
  assert.match(html, /chưa có nguồn làm chuẩn/)
  assert.doesNotMatch(html, /Vendor\.taxCode/)
  assert.doesNotMatch(html, /Ngân sách đã dùng|Lệch khi đồ thị|Đồ thị đồng bộ lúc/)
  assert.match(await renderSfc('features/ekg/TuDien.vue', { tuDien: null }), /Chưa tải được từ điển dữ liệu\./)
})
