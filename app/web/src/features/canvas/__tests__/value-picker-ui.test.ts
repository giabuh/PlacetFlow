// SPDX-License-Identifier: Apache-2.0
// The value picker and the value list dialog: pick or create a result by name, never seeing a code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'

type PickItem = { from: string; code?: string | number | boolean; field?: string; var?: string; label?: string }
const ROLES = [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }, { ma: 'truong-phong', ten: 'Trưởng phòng' }]
const OUT = { name: 'cap', type: 'string', label: 'Cấp duyệt', values: [{ from: 'custom', code: 'cap-1', label: 'Cấp một' }] }
const mount = (extra: Record<string, unknown> = {}) => {
  const picks: PickItem[] = []
  return mountSfc('features/canvas/forms/ValuePicker.vue', { id: 'p', output: OUT, roles: ROLES, fieldChoices: [], dataVars: [], modelValue: '', onPick: (e: PickItem) => picks.push(e), ...extra }).then((page) => ({ page, picks }))
}
const deep = (n: MountedElement): string => n.text + n.children.map(deep).join('')
const key = (page: MountedPage, k: string) => (page.need('p-q').props.onKeydown as (e: unknown) => void)({ key: k, preventDefault() {}, stopPropagation() {} })
const type = async (page: MountedPage, text: string) => { await page.click('p'); await page.input('p-q', text) }

test('an unknown name offers "Tạo" and Enter emits a custom entry with a generated code', async () => {
  const { page, picks } = await mount()
  await type(page, 'Trưởng đơn vị')
  assert.match(page.need('p-new').text + page.need('p-new').children.map((c) => c.text).join(''), /Tạo “Trưởng đơn vị”/)
  key(page, 'Enter')
  assert.deepEqual(picks, [{ from: 'custom', code: 'truong-don-vi', label: 'Trưởng đơn vị' }])
})

test('a name that matches a group shows it, offers no "Tạo", and Enter picks the group', async () => {
  const { page, picks } = await mount()
  await type(page, 'ban giam doc')
  assert.match(page.text, /Ban Giám đốc/)
  assert.equal(page.el('p-new'), null)
  key(page, 'Enter')
  assert.equal(picks[0].from, 'group')
  assert.equal(picks[0].code, 'ban-giam-doc')
})

test('arrows move and Enter picks; Escape closes without picking', async () => {
  const { page, picks } = await mount()
  await page.click('p')
  key(page, 'ArrowDown')
  await page.settle()
  assert.equal(page.need('p-q').props['aria-activedescendant'], 'p-o1')
  key(page, 'Enter')
  assert.equal(picks[0].code, 'ban-giam-doc')
  await page.click('p')
  key(page, 'Escape')
  await page.settle()
  assert.equal(page.el('p-q'), null)
  assert.equal(picks.length, 1)
})

test('"Nguồn khác…" is hidden with nothing to offer, shown with field choices, and swaps the list', async () => {
  assert.equal((await mount().then(async ({ page }) => { await page.click('p'); return page })).el('p-more'), null)
  const { page, picks } = await mount({ fieldChoices: [{ field: 'loai', fieldLabel: 'Loại chi', code: 'thiet-bi', label: 'Thiết bị' }], dataVars: [{ var: 'cb_nhom', label: 'Nhóm trưởng đơn vị' }] })
  await page.click('p')
  await page.click('p-more')
  assert.match(page.text, /Thiết bị/)
  assert.match(page.text, /Mỗi đề nghị ra một nhóm khác/)
  assert.equal(page.el('p-more'), null);
  (page.find((p) => p.role === 'option' && p.id === 'p-o0')!.props.onClick as () => void)()
  assert.deepEqual(picks, [{ from: 'choice', code: 'thiet-bi', field: 'loai', label: 'Thiết bị' }])
})

test('data sources are not offered for a number column', async () => {
  const { page } = await mount({ output: { name: 'n', type: 'number', values: [] }, dataVars: [{ var: 'cb_nhom', label: 'Nhóm trưởng đơn vị' }] })
  await page.click('p')
  assert.equal(page.el('p-more'), null)
})

test('the screen shows names, never codes; a missing value reads as deleted', async () => {
  const { page } = await mount({ modelValue: '"cap-1"' })
  await page.click('p')
  assert.match(page.text, /Cấp một/)
  assert.doesNotMatch(page.text, /ban-giam-doc|truong-phong|cap-1/)
  const gone = (await mount({ modelValue: '"da-xoa"' })).page
  assert.match(gone.need('p').text + gone.need('p').children[0].text, /\(đã bị xoá\)/)
  assert.doesNotMatch(gone.text, /da-xoa/)
  assert.match((await mount()).page.need('p').children[0].text, /Chọn…/)
})

test('more than five groups show five and a "Xem thêm" row', async () => {
  const roles = Array.from({ length: 8 }, (_, i) => ({ ma: `g${i}`, ten: `Nhóm số ${i}` }))
  const { page } = await mount({ roles })
  await page.click('p')
  assert.match(page.text, /Xem thêm 3 nhóm/)
  assert.doesNotMatch(page.text, /Nhóm số 5/)
  await page.click('p-all')
  assert.match(page.text, /Nhóm số 7/)
})

const dialog = (extra: Record<string, unknown> = {}) => {
  // The mount helper keeps what `update` emits in page.spec.
  return mountSfc<PickItem[]>('features/canvas/forms/ValueListDialog.vue', {
    open: true, roles: ROLES, usage: new Map([['ban-giam-doc', 4], ['cap-1', 2]]),
    output: { ...OUT, values: [{ from: 'group', code: 'ban-giam-doc', label: '' }, ...OUT.values] },
    ...extra,
  })
}

test('the dialog shows usage, renames only the label, and removes a value', async () => {
  const page = await dialog()
  assert.match(page.text, /Ban Giám đốc/)
  assert.match(page.need('vl-0-use').text, /4 chỗ dùng/)
  assert.equal(page.need('vl-0-label').tag, 'span')
  await page.input('vl-1-label', 'Cấp hai')
  assert.deepEqual(page.spec[1], { from: 'custom', code: 'cap-1', label: 'Cấp hai' })
  await page.click('vl-0-del')
  assert.deepEqual(page.spec, [{ from: 'custom', code: 'cap-1', label: 'Cấp một' }])
})

test('a boolean column has no remove buttons', async () => {
  const page = await dialog({ output: { name: 'ok', type: 'boolean', values: [{ from: 'custom', code: true, label: '' }, { from: 'custom', code: false, label: '' }] }, usage: new Map() })
  assert.equal(page.el('vl-0-del'), null)
  assert.equal(page.el('vl-1-del'), null)
  assert.ok(page.el('vl-0-label'))
})

test('a custom name is never emptied or repeated, and the one close button reads Xong', async () => {
  const page = await dialog({ output: { ...OUT, values: [{ from: 'custom', code: 'cap-1', label: 'Cấp một' }, { from: 'custom', code: 'cap-2', label: 'Cấp hai' }] }, usage: new Map() })
  assert.equal(page.need('vl-0-label').props.placeholder, 'Tên giá trị')
  await page.input('vl-0-label', '  ')
  assert.equal(page.spec, undefined)
  await page.input('vl-0-label', 'cấp hai')
  assert.equal(page.spec, undefined)
  assert.match(page.need('vl-0-dupe').text, /Đã có giá trị này\./);
  (page.need('vl-0-label').props.onBlur as (e: unknown) => void)({ target: page.need('vl-0-label') })
  assert.equal(page.need('vl-0-label').value, 'Cấp một')
  assert.match(deep(page.need('vl-done')), /^Xong$/)
  assert.equal(page.text.includes('Đóng'), false)
})

test('aria-activedescendant names an element that exists, for "Nguồn khác…" and "Tạo" too', async () => {
  const { page } = await mount({ fieldChoices: [{ field: 'loai', fieldLabel: 'Loại chi', code: 'thiet-bi', label: 'Thiết bị' }] })
  await page.click('p')
  for (let i = 0; i < 4; i++) {
    assert.ok(page.el(page.need('p-q').props['aria-activedescendant'] as string), `row ${i}`)
    key(page, 'ArrowDown'); await page.settle()
  }
  await page.input('p-q', 'zzz')
  assert.equal(page.need('p-q').props['aria-activedescendant'], 'p-new')
})

test('Enter after typing a prefix of a listed name creates a new value, not the listed one', async () => {
  const out = { ...OUT, values: [{ from: 'custom', code: 'truong-phong-duyet', label: 'Trưởng phòng duyệt' }] }
  const { page, picks } = await mount({ output: out, roles: [] })
  await type(page, 'Trưởng phòng')
  key(page, 'Enter')
  assert.deepEqual(picks, [{ from: 'custom', code: 'truong-phong', label: 'Trưởng phòng' }])
  const moved = await mount({ output: out, roles: [] })
  await type(moved.page, 'Trưởng phòng')
  key(moved.page, 'ArrowDown'); key(moved.page, 'ArrowUp')
  key(moved.page, 'Enter')
  assert.equal(moved.picks[0].code, 'truong-phong-duyet')
})

test('a new custom code never equals an org group code', async () => {
  const { page, picks } = await mount({ output: { ...OUT, values: [] }, roles: [{ ma: 'tp', ten: 'Trưởng phòng' }] })
  await type(page, 'TP')
  key(page, 'Enter')
  assert.notEqual(picks[0].code, 'tp')
  assert.equal(picks[0].label, 'TP')
})

test('Số picker matches and creates by the number itself: -2 is not 2, 1,5 is 1.5', async () => {
  const out = { name: 'm', type: 'number', label: 'Mức', values: [{ from: 'custom', code: 2, label: '' }] }
  const a = await mount({ output: out, roles: [] })
  await type(a.page, '-2')
  assert.ok(a.page.el('p-new'))
  key(a.page, 'Enter')
  assert.deepEqual(a.picks, [{ from: 'custom', code: -2, label: '' }])
  const b = await mount({ output: out, roles: [] })
  await type(b.page, '2')
  assert.equal(b.page.el('p-new'), null)
  key(b.page, 'Enter')
  assert.equal(b.picks[0].code, 2)
  const c = await mount({ output: out, roles: [] })
  await type(c.page, '1,5')
  key(c.page, 'Enter')
  assert.equal(c.picks[0].code, 1.5)
})

test('Đúng/Sai picker never offers "Tạo"', async () => {
  const out = { name: 'ok', type: 'boolean', label: 'Đạt', values: [{ from: 'custom', code: true, label: 'Đạt' }, { from: 'custom', code: false, label: 'Trượt' }] }
  const { page } = await mount({ output: out, roles: [] })
  await type(page, 'zzz')
  assert.equal(page.el('p-new'), null)
})

test('the dialog shows Có / Không for unnamed booleans and an emptied name stores an empty label', async () => {
  const page = await dialog({ output: { name: 'ok', type: 'boolean', values: [{ from: 'custom', code: true, label: 'Đạt' }, { from: 'custom', code: false, label: '' }] }, usage: new Map() })
  assert.equal(page.need('vl-1-label').props.placeholder, 'Không')
  assert.doesNotMatch(page.text, /true|false/)
  await page.input('vl-0-label', '')
  assert.equal(page.spec[0].label, '')
})

test('the popup is teleported out of the (overflow-clipped) row, fixed from the button, flips above, and focus does not scroll', async () => {
  const { page } = await mount()
  const listeners: Record<string, (e: unknown) => void> = {};
  (globalThis as unknown as Record<string, unknown>).innerHeight = 600; (globalThis as unknown as Record<string, unknown>).innerWidth = 1000;
  (globalThis as unknown as Record<string, unknown>).addEventListener = (n: string, f: (e: unknown) => void) => { listeners[n] = f };
  (globalThis as unknown as Record<string, unknown>).removeEventListener = (n: string) => { delete listeners[n] }
  const getById = (globalThis.document as unknown as { getElementById: (id: string) => { focus: (o?: unknown) => void } | null }).getElementById
  let focusOpts: unknown;
  (globalThis.document as unknown as { getElementById: (id: string) => { focus: (o?: unknown) => void } | null }).getElementById = (id: string) => { const el = getById(id); return el && { focus: (o?: unknown) => { focusOpts = o; el.focus() } } }
  try {
    const root = page.need('p').parent as MountedElement & { getBoundingClientRect?: () => unknown }
    let rect = { left: 40, top: 100, bottom: 130, width: 200 }
    root.getBoundingClientRect = () => rect
    await page.click('p')
    const popup = () => page.need('p-q').parent as MountedElement & { props: { class: string; style: Record<string, unknown>; onFocusout: (e: unknown) => void } }
    const within = (n: MountedElement | null, top: MountedElement | null) => { for (; n; n = n.parent) if (n === top) return true; return false }
    assert.equal(within(popup(), root), false, 'not inside the component root (nor its overflow-x-auto row)')
    assert.match(popup().props.class, /\bfixed\b/)
    assert.doesNotMatch(popup().props.class, /\babsolute\b/)
    assert.deepEqual([popup().props.style.top, popup().props.style.left], ['134px', '40px'])
    assert.deepEqual(focusOpts, { preventScroll: true })
    // Scrolling the dialog moves the button: the popup follows, above it when there is no room below.
    rect = { left: 40, top: 500, bottom: 530, width: 200 }
    listeners.scroll({ target: { parent: null } }); await page.settle()
    assert.equal(popup().props.style.bottom, '104px')
    assert.equal(popup().props.style.top, undefined)
    // Focus moving from the search box into the popup's own buttons keeps it open; leaving both closes it.
    for (const n of [root, popup()]) n.contains = (t) => within(t, n)
    popup().props.onFocusout({ relatedTarget: popup() }); await page.settle()
    assert.ok(page.el('p-q'));
    (page.need('p-q').parent!.props.onFocusout as (e: unknown) => void)({ relatedTarget: null }); await page.settle()
    assert.equal(page.el('p-q'), null)
    assert.equal(listeners.scroll, undefined, 'listeners removed on close')
  } finally {
    (globalThis.document as unknown as { getElementById: unknown }).getElementById = getById
    delete (globalThis as unknown as Record<string, unknown>).innerHeight; delete (globalThis as unknown as Record<string, unknown>).innerWidth; delete (globalThis as unknown as Record<string, unknown>).addEventListener; delete (globalThis as unknown as Record<string, unknown>).removeEventListener
  }
})
