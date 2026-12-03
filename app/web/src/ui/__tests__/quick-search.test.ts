// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { quickItems, quickSearch, GROUPS, type QuickGroup } from '../quick-search.ts'

const SOURCES = {
  pages: [{ id: 'overview', title: 'Tổng quan' }, { id: 'docs', title: 'Văn bản' }],
  processes: [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', department: 'Phòng Công tác sinh viên' }, { key: 'k-trong', name: '' }],
  requests: [{ title: 'Giấy xác nhận vay vốn', status: 'Đã duyệt', process_instance_id: 'pi-1' }, { title: 'Chưa có mã', status: 'Đang xử lý' }],
  tasks: [{ id: 't-1', title: 'Đề cương Cơ sở dữ liệu', name: 'Trưởng bộ môn duyệt', process: 'Duyệt đề cương học phần' }],
  handled: [{ processInstanceId: 'pi-h', title: 'Tờ trình mua máy chiếu', waitingFor: 'Ban Giám đốc duyệt', process: 'Duyệt tờ trình' }],
  documents: [{ id: 'd-1', doc_type_label: 'Giấy xác nhận vay vốn', full_name: 'Nguyễn Văn An', holder_id: '2280600001' }],
}
const ITEMS = quickItems(SOURCES)
const labels = (groups: QuickGroup[]) => groups.flatMap((g) => g.items.map((it) => it.label))

test('every source becomes items that open the right page; a row without an id or key is left out', () => {
  const to = Object.fromEntries(ITEMS.map((it) => [it.label + '|' + it.group, it.to]))
  const [, TASK, REQUEST, PROCESS, DOCUMENT] = GROUPS()
  assert.deepEqual(to[`Giấy xác nhận vay vốn|${REQUEST}`], { name: 'track', params: { id: 'pi-1' }, query: {} })
  assert.deepEqual(to[`Đề cương Cơ sở dữ liệu|${TASK}`], { name: 'task', params: { id: 't-1' }, query: {} })
  assert.deepEqual(to[`Tờ trình mua máy chiếu|${TASK}`], { name: 'track', params: { id: 'pi-h' }, query: {} })
  assert.deepEqual(to[`Giấy xác nhận sinh viên|${PROCESS}`], { name: 'start', params: { key: 'xac-nhan-sinh-vien' }, query: {} })
  assert.deepEqual(to[`Giấy xác nhận vay vốn|${DOCUMENT}`], { name: 'docs', params: {}, query: { q: '2280600001' } })
  assert.ok(!ITEMS.some((it) => it.label === 'Chưa có mã'))
  assert.equal(ITEMS.find((it) => it.to.params.key === 'k-trong')!.label, 'k-trong', 'a process with no name shows its key')
})

test('sources not loaded yet (null) or missing add nothing and break nothing', () => {
  assert.deepEqual(quickItems({ pages: null, documents: undefined }), [])
  assert.deepEqual(quickItems(), [])
})

test('the search ignores marks and case: "giay xac nhan" finds "Giấy xác nhận"', () => {
  const found = labels(quickSearch(ITEMS, 'GIAY XAC NHAN'))
  assert.ok(found.includes('Giấy xác nhận sinh viên') && found.includes('Giấy xác nhận vay vốn'))
  assert.deepEqual(labels(quickSearch(ITEMS, 'dang ky khong co')), [])
})

test('a match at the start of the label comes before one inside it, then one only in the line below', () => {
  const items = quickItems({ requests: [
    { title: 'Đơn có chữ vay ở giữa', process_instance_id: 'a' },
    { title: 'Khác hẳn', status: 'vay vốn ở dòng phụ', process_instance_id: 'b' },
    { title: 'Vay vốn học kỳ 1', process_instance_id: 'c' },
  ] })
  assert.deepEqual(labels(quickSearch(items, 'vay')), ['Vay vốn học kỳ 1', 'Đơn có chữ vay ở giữa', 'Khác hẳn'])
})

test('groups keep a fixed order, at most 5 items each and 20 in all', () => {
  const many = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, title: `Hồ sơ ${prefix}${i}`, process_instance_id: `${prefix}${i}` }))
  const groups = quickSearch(quickItems({ tasks: many(9, 't'), requests: many(9, 'r') }), 'ho so')
  assert.deepEqual(groups.map((g) => [g.group, g.items.length]), [[GROUPS()[1], 5], [GROUPS()[2], 5]])
  const wide = quickItems({ pages: many(9, 'p').map((p) => ({ id: p.id, title: p.title })), tasks: many(9, 't'), requests: many(9, 'r'),
    processes: many(9, 'k').map((p) => ({ key: p.id, name: p.title })), documents: many(9, 'd').map((d) => ({ id: d.id, doc_type_label: d.title })) })
  assert.equal(labels(quickSearch(wide, 'ho so')).length, 20)
})

test('an empty query offers the pages only, as shortcuts', () => {
  const groups = quickSearch(ITEMS, '   ')
  assert.deepEqual(groups.map((g) => g.group), [GROUPS()[0]])
  assert.deepEqual(labels(groups), ['Tổng quan', 'Văn bản'])
})
