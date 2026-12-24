// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trustLabel, filterEntries, sourceLabel, shortSha, sourceChanged, replaceContainerNote, revokedRunsInfo } from '../plugin-catalog.ts'

test('trustLabel names the three levels', () => {
  assert.deepEqual(['chinh-thuc', 'da-kiem', 'cong-dong'].map(trustLabel), ['Chính thức', 'Đã kiểm tra', 'Cộng đồng'])
})

test('filterEntries ignores accents and case, matches title, id and author', () => {
  const list = [
    { id: 'mst-check', title: 'Kiểm tra mã số thuế', author: { name: 'Nguyễn Văn Đạt' } },
    { id: 'sdt-chuan-hoa', title: 'Chuẩn hoá số điện thoại', author: { name: 'PlacetFlow' } },
  ]
  assert.deepEqual(filterEntries(list, 'ma so thue').map((e) => e.id), ['mst-check'])
  assert.deepEqual(filterEntries(list, 'DAT').map((e) => e.id), ['mst-check'])
  assert.deepEqual(filterEntries(list, 'sdt').map((e) => e.id), ['sdt-chuan-hoa'])
  assert.equal(filterEntries(list, '  ').length, 2)
  assert.equal(filterEntries(list, 'khong co').length, 0)
})

test('sourceLabel and shortSha', () => {
  assert.equal(sourceLabel({ kind: 'catalog' }), 'Kho tiện ích')
  assert.equal(sourceLabel({ kind: 'url' }), 'Địa chỉ trên mạng')
  assert.equal(sourceLabel(null), 'Tệp plugin.json')
  assert.equal(shortSha('abcdef0123456789'), 'abcdef012345')
})

test('sourceChanged reads the preview warning or the install error', () => {
  const m = 'Tiện ích này đã cài từ nguồn khác: dán bản kê khai. Gỡ cài đặt hoặc xác nhận thay nguồn.'
  assert.equal(sourceChanged({ warnings: [m] }, null), true)
  assert.equal(sourceChanged(null, { message: 'x', code: 'NGUON_KHAC' }), true)
  assert.equal(sourceChanged(null, { message: m }), false)
  assert.equal(sourceChanged({ warnings: ['Plugin này không có chữ ký'] }, { message: 'x' }), false)
  assert.equal(sourceChanged(null, null), false)
})

test('replaceContainerNote points at the run command only when there is one, and never promises an automatic enable', () => {
  assert.ok(replaceContainerNote(true).includes('lệnh dưới đây'))
  assert.ok(!replaceContainerNote(false).includes('dưới đây'))
  assert.ok(replaceContainerNote(true).includes('bấm Bật') && replaceContainerNote(true).includes('không tự bật lại'))
})

test('revokedRunsInfo gives the count and the request ids, nothing when there are none or the answer is null', () => {
  assert.equal(revokedRunsInfo({}), null)
  assert.equal(revokedRunsInfo({ revokedRuns: null }), null)
  assert.equal(revokedRunsInfo({ revokedRuns: { count: 0, requestIds: [] } }), null)
  assert.deepEqual(revokedRunsInfo({ revokedRuns: { count: 3, requestIds: ['a', 'b'] } }), { text: '3 lần chạy bằng bản bị thu hồi', ids: 'a, b' })
  assert.equal(revokedRunsInfo({ revokedRuns: { count: 500, truncated: true, requestIds: [] } })!.text, '500+ lần chạy bằng bản bị thu hồi')
  assert.equal(revokedRunsInfo({ revokedRuns: { count: 5, requestIds: ['a', 'b', 'c'] } }, 2)!.ids, 'a, b và 1 mã khác')
})
