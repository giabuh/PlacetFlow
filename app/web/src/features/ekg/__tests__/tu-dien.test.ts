// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tuDienView, type TuDienInput, type TuDienWarn } from '../tu-dien.ts'

type TestKhaiNiem = { ma: string; canhBao: TuDienWarn[] }
type TestNganSach = { donVi: string; soGhi?: number; doThi?: number; khop: boolean }
const row = (canhBao: TuDienWarn[]): TestKhaiNiem => ({ ma: 'Vendor.taxCode', canhBao })
const make = (over: Partial<TuDienInput<TestKhaiNiem, TestNganSach>> = {}): TuDienInput<TestKhaiNiem, TestNganSach> => ({ khaiNiem: [], nganSach: [{ donVi: 'A', soGhi: 1, doThi: 1, khop: true }], dongBoLuc: '2026-11-10T01:00:00Z', ...over })

test('no dictionary is an error state', () => assert.equal(tuDienView(null).state, 'loi'))

test('warnings carry the badge labels', () => {
  const v = tuDienView(make({ khaiNiem: [row(['chua-co-goc']), row(['nhieu-goc']), row([])] }))
  assert.deepEqual(v.rows.map((r) => r.badges), [['Chưa có nguồn gốc'], ['Nhiều nguồn cùng nhận là gốc'], []])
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

test('the panel shows the off-unit explanation only on a Lệch', async () => {
  const { renderSfc } = await import('../../../../dev/render-sfc.mts')
  const { lienThongNguon } = await import('../../../../dev/fixtures.ts')
  const { tuDien } = lienThongNguon()
  const html = await renderSfc('features/ekg/TuDien.vue', { tuDien })
  assert.match(html, /Chưa có nguồn gốc/)
  assert.match(html, /Lệch khi đồ thị chưa đồng bộ/)
  assert.match(html, /Đồ thị đồng bộ lúc/)
  const never = await renderSfc('features/ekg/TuDien.vue', { tuDien: { ...tuDien, dongBoLuc: null } })
  assert.match(never, /Đồ thị chưa đồng bộ lần nào, chưa so được\./)
  assert.doesNotMatch(never, /Lệch/)
  assert.match(await renderSfc('features/ekg/TuDien.vue', { tuDien: null }), /Chưa tải được từ điển dữ liệu\./)
})
