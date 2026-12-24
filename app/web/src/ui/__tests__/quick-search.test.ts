// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { quickItems, quickSearch, ASK, GROUPS, type QuickGroup } from '../quick-search.ts'
import { searchItems } from '../../layout/nav.ts'

const SOURCES = {
  pages: [{ id: 'overview', title: 'Tổng quan' }, { id: 'docs', title: 'Văn bản' }],
  processes: [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', department: 'Phòng Công tác sinh viên' }, { key: 'k-trong', name: '' }],
  requests: [{ title: 'Giấy xác nhận vay vốn', status: 'Đã duyệt', process_instance_id: 'pi-1' }, { title: 'Chưa có mã', status: 'Đang xử lý' }],
  tasks: [{ id: 't-1', title: 'Đề cương Cơ sở dữ liệu', name: 'Trưởng bộ môn duyệt', process: 'Duyệt đề cương học phần' }],
  handled: [{ processInstanceId: 'pi-h', title: 'Tờ trình mua máy chiếu', waitingFor: 'Ban Giám đốc duyệt', process: 'Duyệt tờ trình', href: '#/ung-dung/duyet-to-trinh/ho-so/pi-h' }, { processInstanceId: 'pi-x', title: 'Không có địa chỉ', process: 'Duyệt tờ trình', href: null }],
  documents: [{ id: 'd-1', doc_type_label: 'Giấy xác nhận vay vốn', full_name: 'Nguyễn Văn An', holder_id: '2280600001' }],
}
const ITEMS = quickItems(SOURCES)
const labels = (groups: QuickGroup[]) => groups.flatMap((g) => g.items.map((it) => it.label))

test('a request is found by what this person decided on it, which its line does not repeat', () => {
  const items = quickItems({ handled: [{ processInstanceId: 'a', title: 'Tạm ứng', decision: 'tu-choi', waitingFor: 'x', process: 'P', href: '#/ung-dung/p/ho-so/a' }, { processInstanceId: 'b', title: 'Mua ghế', decision: 'duyet', waitingFor: 'x', process: 'P', href: '#/ung-dung/p/ho-so/b' }] })
  assert.deepEqual(['đã duyệt', 'da tu choi'].map((q) => quickSearch(items, q).flatMap((g) => g.items.map((x) => x.label))), [['Mua ghế'], ['Tạm ứng']])
})

test('every source becomes items that open the right page; a row without an id or key is left out', () => {
  const to = Object.fromEntries(ITEMS.map((it) => [it.label + '|' + it.group, it.to]))
  const [, TASK, DONE, REQUEST, PROCESS, DOCUMENT] = GROUPS()
  assert.deepEqual(to[`Giấy xác nhận vay vốn|${REQUEST}`], { name: 'track', params: { id: 'pi-1' }, query: {} })
  assert.deepEqual(to[`Đề cương Cơ sở dữ liệu|${TASK}`], { name: 'task', params: { id: 't-1' }, query: {} })
  assert.deepEqual(to[`Tờ trình mua máy chiếu|${DONE}`], { name: 'appCase', params: { key: 'duyet-to-trinh', id: 'pi-h' }, query: {} }, 'the case page: the tracking page is the sender\'s')
  assert.ok(!ITEMS.some((it) => it.label === 'Không có địa chỉ'))
  assert.deepEqual(to[`Giấy xác nhận sinh viên|${PROCESS}`], { name: 'start', params: { key: 'xac-nhan-sinh-vien' }, query: {} })
  assert.deepEqual(to[`Giấy xác nhận vay vốn|${DOCUMENT}`], { name: 'docs', params: {}, query: { q: 'VB-D1' } })
  assert.ok(!ITEMS.some((it) => it.label === 'Chưa có mã'))
  assert.equal(ITEMS.find((it) => it.to.params.key === 'k-trong')!.label, 'k-trong', 'a process with no name shows its key')
})

test('a paper is found by what it was asked for, and opens the list narrowed to it', () => {
  const [found] = quickSearch(quickItems({ documents: [{ id: 'd-2', title: 'Mua máy chủ cho phòng kỹ thuật', doc_type_label: 'Đề nghị mua sắm', full_name: 'Trần Bình', holder_id: 'nv.1', issued_at: '2026-12-01T03:00:00Z' }] }), 'may chu')
  assert.deepEqual([found!.group, found!.items[0]!.label, found!.items[0]!.sub, found!.items[0]!.to.query], [GROUPS()[5], 'Mua máy chủ cho phòng kỹ thuật', 'Đề nghị mua sắm · Trần Bình · nv.1', { q: 'VB-2026-D2' }])
})

test('a paper is found by both codes that stand on it, with or without "VB-", and neither is shown', () => {
  const paper = { id: 'ce687ad4-bc0e-4e90-8957-4de52cdc071d', title: 'Tạm ứng đi Đà Nẵng', doc_type_label: 'Đề nghị tạm ứng', issued_at: '2026-12-20T03:00:00Z' }
  const items = quickItems({ documents: [paper, { id: 'aa687ad4-bc0e-4e90-8957-4de52cdc071d', title: 'Khác', issued_at: '2026-12-20T03:00:00Z' }] })
  for (const q of [paper.id, 'VB-2026-CE687AD4', 'vb2026ce687ad4', '2026-CE687AD4', 'ce687ad4']) assert.deepEqual(labels(quickSearch(items, q)), ['Tạm ứng đi Đà Nẵng'], q)
  assert.doesNotMatch(items[0]!.label + items[0]!.sub, /ce687ad4/i)
  assert.deepEqual(quickItems({ documents: [paper], docsPage: false })[0]!.to, { name: 'verify', params: { id: paper.id }, query: {} }, 'who has no page of papers checks theirs')
})

test('a request that still waits is not worded like an approved one', () => {
  const items = quickItems({ requests: [{ title: 'Mua máy tính', status: 'Ban Giám đốc duyệt', guidance: { holder: { name: 'Ban Giám đốc' } }, process: 'Đề nghị mua sắm', process_instance_id: 'a' }, { title: 'Mua ghế', status: 'Đã duyệt', done: true, process_instance_id: 'b' }] })
  assert.deepEqual(items.map((i) => i.sub), ['Ban Giám đốc đang xem · Đề nghị mua sắm', 'Đã duyệt'])
})

test('"nhà cung cấp" leads somewhere also for who has no page about suppliers', () => {
  const [found] = quickSearch(quickItems({ assistant: true }), 'nha cung cap')
  assert.deepEqual([found!.group, found!.items[0]!.to], [ASK, { name: 'assistant', params: {}, query: { q: 'Nhà cung cấp nào được mua nhiều nhất?' } }])
  assert.deepEqual(quickSearch(quickItems({ assistant: true }), ''), [])
  assert.deepEqual(quickItems({}), [], 'no assistant, no question')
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
  assert.deepEqual(groups.map((g) => [g.group, g.items.length]), [[GROUPS()[1], 5], [GROUPS()[3], 5]])
  const wide = quickItems({ pages: many(9, 'p').map((p) => ({ id: p.id, title: p.title })), tasks: many(9, 't'), requests: many(9, 'r'),
    processes: many(9, 'k').map((p) => ({ key: p.id, name: p.title })), documents: many(9, 'd').map((d) => ({ id: d.id, doc_type_label: d.title })) })
  assert.equal(labels(quickSearch(wide, 'ho so')).length, 20)
})

const APPS = [
  { key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', subject: 'Phiếu xác nhận', canStart: true },
  { key: 'nhap-kho', name: 'Nhập kho', subject: 'KPI', canStart: false },
]
const APP_PAGES = [{ app: 'nhap-kho', id: 'bao-cao', title: 'Báo cáo tháng' }, { app: 'da-go', id: 'x', title: 'Báo cáo cũ' }]

test('applications, their pages and "Tạo <subject>" open inside the application, before everything else', () => {
  const items = quickItems({ ...SOURCES, apps: APPS, appPages: APP_PAGES })
  const [first] = quickSearch(items, 'xac nhan')
  assert.equal(first!.group, 'Ứng dụng')
  const to = Object.fromEntries(items.filter((it) => it.group === 'Ứng dụng').map((it) => [it.label, it.to]))
  assert.deepEqual(to, {
    'Giấy xác nhận sinh viên': { name: 'app', params: { key: 'xac-nhan-sinh-vien' }, query: {} },
    'Tạo phiếu xác nhận': { name: 'appPage', params: { key: 'xac-nhan-sinh-vien', page: 'create' }, query: {} },
    'Nhập kho': { name: 'app', params: { key: 'nhap-kho' }, query: {} },
    'Báo cáo tháng': { name: 'appPage', params: { key: 'nhap-kho', page: 'bao-cao' }, query: {} },
  }, 'nobody is offered a case they may not start, nor a page of an application they do not have')
  assert.deepEqual(labels(quickSearch(items, 'tao phieu')), ['Tạo phiếu xác nhận'])
})

test('an application takes the place of its sidebar item and of its plain start form', () => {
  const items = quickItems({ pages: [{ id: 'overview', title: 'Tổng quan' }, { id: 'app:nhap-kho', title: 'Nhập kho' }], processes: SOURCES.processes, apps: APPS })
  assert.equal(items.filter((it) => it.label === 'Nhập kho').length, 1)
  assert.equal(items.filter((it) => it.label === 'Giấy xác nhận sinh viên').length, 1)
  assert.deepEqual(quickSearch(items, '').map((g) => [g.group, g.items.map((it) => it.label)]), [['Ứng dụng', ['Giấy xác nhận sinh viên', 'Nhập kho']], ['Trang', ['Tổng quan']]])
})

test('an empty query offers the pages only, as shortcuts', () => {
  const groups = quickSearch(ITEMS, '   ')
  assert.deepEqual(groups.map((g) => g.group), [GROUPS()[0]])
  assert.deepEqual(labels(groups), ['Tổng quan', 'Văn bản'])
})

test('a page is found by other words people use, which are not shown; the words of a query may come in any order', () => {
  const items = quickItems({ pages: [{ id: 'registers', title: 'Sổ dữ liệu', sub: 'Những bảng dùng chung', words: 'Nhắc ngày kiểm tra, Tồn kho' }],
    data: [{ name: 'Tồn kho văn phòng phẩm', sub: 'Dữ liệu của Kho vận', to: { name: 'xemDuLieu', params: { slug: 'ton_kho' }, query: {} } }], requests: [{ title: 'Mua máy ảnh cho sự kiện', process_instance_id: 'r' }] })
  assert.deepEqual(labels(quickSearch(items, 'nhắc kiểm tra')), ['Sổ dữ liệu'])
  assert.deepEqual(labels(quickSearch(items, 'tồn kho')), ['Sổ dữ liệu', 'Tồn kho văn phòng phẩm'])
  assert.ok(!items.some((i) => i.sub.includes('Nhắc')))
  assert.deepEqual(items.find((i) => i.label.startsWith('Tồn'))!.to, { name: 'xemDuLieu', params: { slug: 'ton_kho' }, query: {} })
  assert.deepEqual(labels(quickSearch(items, 'máy ảnh mua')), ['Mua máy ảnh cho sự kiện'])
  assert.deepEqual(labels(quickSearch(items, 'an may')), [], 'a short word is not taken as the start of another')
})

test('a page is found by what people call its work, and those words are not shown', () => {
  const pages = searchItems({ roles: ['quan-tri-he-thong'] })
  const [found] = quickSearch(quickItems({ pages }), 'ten cong ty')[0]!.items
  assert.equal(found!.to.name, 'settings')
  assert.doesNotMatch(found!.sub, /công ty/)
})
