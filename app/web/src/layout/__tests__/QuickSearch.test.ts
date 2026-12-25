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
  handled: [{ processInstanceId: 'pi-h', title: 'Tờ trình mua máy chiếu', waitingFor: 'Ban Giám đốc duyệt', process: 'Duyệt tờ trình', href: '#/ung-dung/duyet-to-trinh/ho-so/pi-h' }],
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

  // Second match is the issued document, which opens the papers narrowed to its code.
  await key(page, 'ArrowDown')
  await key(page, 'Enter')
  assert.deepEqual(navCalls[1], { name: 'docs', params: {}, query: { q: 'VB-D1' } })
})

test('Escape emits close without navigating; empty results offer a shortcut to the process catalog; documentsError shows its notice', async () => {
  let navTo: QuickRouteTarget | null = null
  let closed = 0
  const page = await mount({ documentsError: true, pages: [...SOURCES.pages, { id: 'catalog', title: 'Tạo đề nghị' }], onNavigate: (to: QuickRouteTarget) => { navTo = to }, onClose: () => { closed++ } })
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

test('typing reads the pages of the applications once; one that cannot be read leaves the others usable', async () => {
  const asked: string[] = []
  const to: QuickRouteTarget[] = []
  const apps = [{ key: 'nhap-kho', name: 'Nhập kho', subject: 'Phiếu nhập', canStart: true }, { key: 'hong', name: 'Hỏng', subject: 'Hỏng', canStart: false }]
  const page = await mount({ apps, onNavigate: (x: QuickRouteTarget) => to.push(x), callApi: async (path: string) => {
    asked.push(path)
    if (path.endsWith('/hong')) throw new Error('503')
    return { pages: [{ id: 'home', kind: 'home', nav: true, title: 'Nhập kho' }, { id: 'create', kind: 'create', nav: true, title: 'Tạo phiếu nhập' },
      { id: 'an', kind: 'custom', nav: false, title: 'Trang ẩn' }, { id: 'ton', kind: 'custom', nav: true, title: 'Tồn kho' }] }
  } })
  assert.deepEqual(asked, [])
  await page.input('quick-search-input', 'ton')
  await page.input('quick-search-input', 'ton kho')
  await page.settle()
  assert.deepEqual(asked, ['/workspaces/nhap-kho', '/workspaces/hong'])
  await key(page, 'Enter')
  assert.deepEqual(to, [{ name: 'appPage', params: { key: 'nhap-kho', page: 'ton' }, query: {} }])
  await page.input('quick-search-input', 'trang an')
  assert.match(page.text, /Không tìm thấy/)
})

test('a miss says what can be searched and hands the words to the assistant; without one it says whom to ask', async () => {
  const asked: string[] = []
  const page = await mount({ assistant: true, onAsk: (q: string) => asked.push(q) })
  await page.input('quick-search-input', 'bao gio co luong')
  assert.match(page.text, /tìm trang, việc và đề nghị của bạn/)
  assert.equal(page.el('quick-search-catalog'), null, 'nothing to create for this person')
  await key(page, 'Enter')
  assert.deepEqual(asked, ['bao gio co luong'])
  const alone = await mount()
  await alone.input('quick-search-input', 'bao gio co luong')
  assert.equal(alone.el('quick-search-ask'), null)
  assert.match(alone.text, /hỏi trưởng đơn vị/)
})

const LONG = '1b4e28ba-2fa1-11d2-883f-0016d3cca427'
test('a code no paper of the list has: the long one opens the check, the short one says what to do; neither calls the paper false', async () => {
  const to: QuickRouteTarget[] = []
  const page = await mount({ assistant: true, onNavigate: (x: QuickRouteTarget) => to.push(x) })
  await page.input('quick-search-input', ` http://x/v/${LONG}?moc=7.ab `)
  assert.match(page.text, /Không có văn bản nào mang mã này trong những văn bản bạn được xem/)
  await key(page, 'Enter')
  assert.deepEqual(to, [{ name: 'verify', params: { id: `${LONG}?moc=7.ab` }, query: {} }])
  await page.input('quick-search-input', 'VB-2026-1B4E28BA')
  assert.match(page.text, /quét mã QR trên giấy, hoặc gõ vào đây dòng “Mã văn bản” dài 36 ký tự/)
  assert.equal(page.el('quick-search-verify'), null)
  assert.doesNotMatch((await mount({ documents: null })).text, /mang mã này/)
})

test('the long code finds its paper however it was copied; a question goes to the assistant', async () => {
  const asked: string[] = []
  const page = await mount({ assistant: true, documents: [{ id: LONG, title: 'Tạm ứng', issued_at: '2026-12-01T00:00:00Z' }], onAsk: (q: string) => asked.push(q) })
  await page.input('quick-search-input', LONG.replaceAll('-', '').toUpperCase())
  assert.match(page.text, /Tạm ứng/)
  await page.input('quick-search-input', 'nhà cung cấp')
  await key(page, 'Enter')
  assert.deepEqual(asked, ['Nhà cung cấp nào được mua nhiều nhất?'])
})

test('on a phone: "Đóng" and no word of keys it does not have; the hint in the box is short', async () => {
  const page = await mount()
  assert.equal(page.need('quick-search-input').props.placeholder, 'Tìm việc, đề nghị, trang…')
  const textOf = (cls: string) => page.find((p) => p.class === cls)?.text
  assert.equal(textOf('max-md:hidden'), 'Esc')
  assert.equal(textOf('md:hidden'), 'Đóng')
  assert.match(page.text, /Gõ không cần dấu/)
})
