// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

type QuoteTuple = [string, number | null]
const run = (inputs: Record<string, unknown>, min = '2', toiDa = '20') => handle({ config: { soBaoGiaToiThieu: min, chenhLechToiDa: toiDa }, inputs })
const q = (a: QuoteTuple, b: QuoteTuple = ['', 0], c: QuoteTuple = ['', 0]) => ({ nhaCungCap1: a[0], gia1: a[1], nhaCungCap2: b[0], gia2: b[1], nhaCungCap3: c[0], gia3: c[1] })

test('chọn rẻ nhất, chênh 10%', () =>
  assert.deepEqual(run(q(['A', 110], ['B', 100], ['C', 105])), { port: 'chon', writes: { nhaCungCapChon: 'B', giaChon: 100, chenhLechPhanTram: 10 } }))
test('bằng giá thì chọn số thứ tự thấp', () => assert.equal(run(q(['A', 100], ['B', 100], ['C', 120])).writes.nhaCungCapChon, 'A'))
test('làm tròn 14,3 thành 14 và 14,5 thành 15', () => {
  assert.equal(run(q(['A', 700], ['B', 800])).writes.chenhLechPhanTram, 14)
  assert.equal(run(q(['A', 200], ['B', 229]), '2', '50').writes.chenhLechPhanTram, 15)
})
test('chênh lệch lớn vẫn ghi giá rẻ nhất', () =>
  assert.deepEqual(run(q(['A', 100], ['B', 150])), { port: 'chenhLechLon', writes: { nhaCungCapChon: 'A', giaChon: 100, chenhLechPhanTram: 50 } }))
test('đúng mức tối đa vẫn chọn', () => assert.equal(run(q(['A', 100], ['B', 120])).port, 'chon'))
test('một báo giá, chênh 0', () => assert.deepEqual(run(q(['A', 100]), '1'), { port: 'chon', writes: { nhaCungCapChon: 'A', giaChon: 100, chenhLechPhanTram: 0 } }))
test('giá 0 hoặc thiếu tên là không có báo giá', () => {
  assert.equal(run(q(['A', 100], ['B', 0], ['', 90])).port, 'thieuBaoGia')
  assert.deepEqual(run(q(['A', 100], ['B', 0], ['', 90])).writes, { nhaCungCapChon: 'A', giaChon: 100, chenhLechPhanTram: 0 })
  assert.equal(run(q(['A', 100], ['B', null], ['C', null]), '1').port, 'chon')
})
test('không có báo giá nào', () => assert.deepEqual(run(q(['', 0])), { port: 'thieuBaoGia', writes: { nhaCungCapChon: '', giaChon: 0, chenhLechPhanTram: 0 } }))
test('không hợp lệ', () => {
  const bad = { port: 'khongHopLe', writes: { nhaCungCapChon: '', giaChon: 0, chenhLechPhanTram: 0 } }
  assert.deepEqual(run(q(['A', -5], ['B', 10])), bad)
  assert.deepEqual(run(q(['A', 1.5])), bad)
  assert.deepEqual(run(q(['A', 10]), '4'), bad)
  assert.deepEqual(run(q(['A', 10]), '2', '-1'), bad)
  assert.deepEqual(run(q(['A', 10]), '2', ''), bad)
})
