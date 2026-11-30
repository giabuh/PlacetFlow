// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONCEPTS } from '../concepts.ts'
import { khaiNiemOf, soSanhNganSach } from '../tu-dien.ts'
import type { KhaiNiemEntry, RegistryEntry } from '../types.ts'

type TestReg = Pick<RegistryEntry, 'view' | 'nhan' | 'don_vi' | 'trang_thai' | 'khai_niem' | 'goc'>
const src = (view: string, over: Partial<TestReg> = {}): TestReg => ({ view, nhan: view, don_vi: 'mh', trang_thai: 'hoat-dong', khai_niem: { mst: 'Vendor.taxCode' }, goc: [], ...over })
const run = (registry: TestReg[], extra: Partial<Parameters<typeof khaiNiemOf>[0]> = {}): KhaiNiemEntry[] => khaiNiemOf({ registry, catalog: [], links: [], processes: [], ...extra })
const row = (rows: KhaiNiemEntry[], ma: string): KhaiNiemEntry => rows.find((r) => r.ma === ma)!

test('one row per concept, in order, with labels', () => {
  const rows = run([])
  assert.deepEqual(rows.map((r) => r.ma), Object.entries(CONCEPTS).flatMap(([k, c]) => c.map((x) => `${k}.${x}`)))
  assert.equal(row(rows, 'Vendor.taxCode').nhan, 'Mã số thuế')
  assert.equal(row(rows, 'Vendor.taxCode').loaiNhan, 'Nhà cung cấp')
})

test('master and warnings count active sources only', () => {
  const ma = 'Vendor.taxCode'
  const one = row(run([src('a', { goc: [ma] })]), ma)
  assert.deepEqual(one.goc, [{ view: 'a', nhan: 'a', donVi: 'mh' }])
  assert.deepEqual(one.canhBao, [])
  assert.deepEqual(row(run([src('a')]), ma).canhBao, ['chua-co-goc'])
  assert.deepEqual(row(run([src('a', { goc: [ma] }), src('b', { goc: [ma] })]), ma).canhBao, ['nhieu-goc'])
  const waiting = row(run([src('w', { trang_thai: 'cho-xac-nhan', goc: [ma] })]), ma)
  assert.equal(waiting.nguon[0].trangThai, 'cho-xac-nhan')
  assert.deepEqual([waiting.goc, waiting.canhBao], [[], []])
  assert.deepEqual(row(run([src('a', { khai_niem: { ten: 'Vendor.name' } })]), 'Vendor.name').canhBao, [])
})

test('column label, last read and processes', () => {
  const rows = run([src('a'), src('ngoai_x', { khai_niem: { m: 'Vendor.taxCode' } })], {
    catalog: [{ view: 'a', cot: { mst: { nhan: 'MST' } } }], links: [{ view: 'ngoai_x', docLuc: '2026-11-08T03:00:00Z' }],
    processes: [{ key: 'q2', name: 'Zeta', lookups: ['a'] }, { key: 'q1', name: 'Alpha', lookups: ['ngoai_x'] }, { key: 'q3', name: 'None', lookups: ['z'] }],
  })
  const [a, x] = row(rows, 'Vendor.taxCode').nguon
  assert.deepEqual([a.nhanCot, a.docLuc, x.nhanCot, x.docLuc], ['MST', null, null, '2026-11-08T03:00:00Z'])
  assert.deepEqual(row(rows, 'Vendor.taxCode').quyTrinh, [{ key: 'q1', ten: 'Alpha' }, { key: 'q2', ten: 'Zeta' }])
})

test('budget comparison', () => {
  const r = soSanhNganSach([{ don_vi: 'b', da_duyet: '6000000' }, { don_vi: 'a', da_duyet: 5 }, { don_vi: 'c', da_duyet: 1 }],
    [{ don_vi: 'b', da_duyet: 6000000 }, { don_vi: 'a', da_duyet: 4 }, { don_vi: 'd', da_duyet: 2 }], [{ ma_dv: 'a', ten: 'Phòng A' }])
  assert.deepEqual(r, [
    { donVi: 'a', tenDonVi: 'Phòng A', soGhi: 5, doThi: 4, khop: false },
    { donVi: 'b', tenDonVi: 'b', soGhi: 6000000, doThi: 6000000, khop: true },
    { donVi: 'c', tenDonVi: 'c', soGhi: 1, doThi: null, khop: false },
    { donVi: 'd', tenDonVi: 'd', soGhi: null, doThi: 2, khop: false },
  ])
})
