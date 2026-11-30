// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage, type MountSfcOptions } from '../../../dev/mount-sfc.mts'
import type { QuickRouteTarget } from '../../ui/quick-search.ts'

const SOURCES = {
  pages: [{ id: 'overview', title: 'Tổng quan' }, { id: 'docs', title: 'Văn bản' }],
  processes: [{ key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận sinh viên', department: 'Phòng Công tác sinh viên' }],
  requests: [{ title: 'Giấy xác nhận vay vốn', status: 'Đã duyệt', process_instance_id: 'pi-1' }],
  tasks: [{ id: 't-1', title: 'Đề cương Cơ sở dữ liệu', name: 'Trưởng bộ môn duyệt', process: 'Duyệt đề cương học phần' }],
  handled: [{ processInstanceId: 'pi-h', title: 'Tờ trình mua máy chiếu', waitingFor: 'Ban Giám đốc duyệt', process: 'Duyệt tờ trình' }],
  documents: [{ id: 'd-1', doc_type_label: 'Giấy xác nhận vay vốn', full_name: 'Nguyễn Văn An', holder_id: '2280600001' }],
}

const mount = (props: MountSfcOptions = {}) => mountSfc('layout/QuickSearch.vue', { spec: null, open: true, inline: true, ...SOURCES, ...props })
const key = async (page: MountedPage, k: string) => {
  const input = page.need('quick-search-input')
  ;(input.props.onKeydown as (e: { key: string; preventDefault: () => void; stopPropagation: () => void }) => void)({ key: k, preventDefault() {}, stopPropagation() {} })
  await page.settle()
}

test('when open, renders combobox and listbox with pages as initial shortcuts', async () => {
  const page = await mount()
  const dialog = page.find((p) => p.role === 'dialog')
  const combo = page.find((p) => p.role === 'combobox')
  const listbox = page.find((p) => p.role === 'listbox')
  assert.ok(dialog && dialog.props['aria-modal'] === 'true')
  assert.ok(combo && listbox)
  assert.equal(combo.props['aria-expanded'], true)
  assert.equal(combo.props['aria-controls'], 'quick-search-list')
  assert.equal(combo.props['aria-activedescendant'], 'quick-opt-0')
  assert.equal(page.need('quick-opt-0').props['aria-selected'], true)
  assert.equal(page.need('quick-opt-1').props['aria-selected'], false)
})

test('ArrowDown and ArrowUp move aria-activedescendant and wrap around; Enter navigates to the selected route', async () => {
  let navTo: QuickRouteTarget | null = null
  let closed = 0
  const page = await mount({ onNavigate: (to: QuickRouteTarget) => { navTo = to }, onClose: () => { closed++ } })
  const combo = () => page.need('quick-search-input')
  assert.equal(combo().props['aria-activedescendant'], 'quick-opt-0')

  await key(page, 'ArrowDown')
  assert.equal(combo().props['aria-activedescendant'], 'quick-opt-1')
  assert.equal(page.need('quick-opt-1').props['aria-selected'], true)

  // Wrap around from the last option (index 1) back to index 0, then ArrowUp wraps to index 1.
  await key(page, 'ArrowDown')
  assert.equal(combo().props['aria-activedescendant'], 'quick-opt-0')
  await key(page, 'ArrowUp')
  assert.equal(combo().props['aria-activedescendant'], 'quick-opt-1')

  await key(page, 'Enter')
  assert.deepEqual(navTo, { name: 'docs', params: {}, query: {} })
  assert.equal(closed, 1)
})

test('typing an unaccented query matches requests, processes and documents; Enter opens the matched item', async () => {
  const navCalls: QuickRouteTarget[] = []
  const page = await mount({ onNavigate: (to: QuickRouteTarget) => navCalls.push(to) })
  await page.input('quick-search-input', 'giay xac nhan vay von')
  const combo = page.need('quick-search-input')
  assert.equal(combo.props['aria-activedescendant'], 'quick-opt-0')
  await key(page, 'Enter')
  assert.deepEqual(navCalls[0], { name: 'track', params: { id: 'pi-1' }, query: {} })

  // Second match is the issued document, which opens #/van-ban?q=2280600001.
  await key(page, 'ArrowDown')
  await key(page, 'Enter')
  assert.deepEqual(navCalls[1], { name: 'docs', params: {}, query: { q: '2280600001' } })
})

test('Escape emits close without navigating; empty results offer a shortcut to the process catalog; documentsError shows its notice', async () => {
  let navTo: QuickRouteTarget | null = null
  let closed = 0
  const page = await mount({ documentsError: true, onNavigate: (to: QuickRouteTarget) => { navTo = to }, onClose: () => { closed++ } })
  assert.ok(page.text.includes('Không tải được văn bản'))
  await key(page, 'Escape')
  assert.equal(closed, 1)
  assert.equal(navTo, null)

  await page.input('quick-search-input', 'khong co gi khop')
  assert.equal(page.need('quick-search-input').props['aria-expanded'], false)
  assert.equal(page.need('quick-search-input').props['aria-activedescendant'], undefined)
  assert.ok(page.text.includes('Không tìm thấy kết quả phù hợp'))
  await page.click('quick-search-catalog')
  assert.deepEqual(navTo, { name: 'catalog', params: {}, query: {} })
})
