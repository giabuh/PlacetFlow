// SPDX-License-Identifier: Apache-2.0
// The installer through visits: what was chosen, checked and edited is there after leaving, coming back and a reload, and the
// first-time passwords are not lost without a question. One file of its own: the kept work lives once per page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, RUN } from '../../../core/run.ts'

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)
const KEY = 'placetflow-goi:an'
const store = new Map<string, string>()
const listeners: Record<string, Set<(e: Event) => void>> = {}
const g = globalThis as unknown as Record<string, unknown>
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } } })
g.addEventListener = (type: string, fn: (e: Event) => void) => { (listeners[type] ??= new Set()).add(fn) }
g.removeEventListener = (type: string, fn: (e: Event) => void) => { listeners[type]?.delete(fn) }
const { kc } = await import('../../../core/api.ts') as unknown as { kc: { tokenParsed?: unknown } }
kc.tokenParsed = { preferred_username: 'an', realm_access: { roles: [] } }
const { kept, restore } = await import('../pack.ts')

const person = (ma: string, hoTen: string) => ({ ma, hoTen, donVi: 'hc', chucVu: 'Nhân viên', roles: [], status: 'new' })
const answers: Record<string, () => unknown> = {
  '/admin/goi/xem-truoc': () => ({ ok: true, problems: [], warnings: [], org: null, units: [{ ma: 'hc', ten: 'Hành chính', truong: 'an', status: 'new' }], people: [person('an', 'Đặng Văn An'), person('binh', 'Trần Bình')], budgets: [], sources: [], processes: [], roles: [] }),
  '/admin/goi/de-xuat': () => ({ processes: [], notes: [] }),
  '/admin/builder/catalog': () => ({ roles: [] }),
  '/admin/goi/cai': () => ({ ok: true, done: ['Đơn vị: 1'], accounts: [{ ma: 'an', hoTen: 'An', matKhau: 'bi-mat-1' }] }),
}
g.__api = async (path: string) => (answers[path] ?? (() => ({})))()
const open = () => mountSfc('features/org/PackInstall.vue', { busy: '', provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [NAVIGATE]: () => {} } })
const saved = () => JSON.parse(store.get(KEY) ?? '{}') as { files?: { name: string }[]; at?: number; cards?: { status: string }[] }
const pick = async (page: MountedPage, ...names: string[]) => {
  const el = page.need('pack-files')
  ;(el.props.onChange as (e: unknown) => void)({ target: { files: names.map((name) => ({ name, text: async () => 'x' })), value: '' } })
  for (let i = 0; i < 5; i++) await page.settle()
}
// The browser asks before the tab closes when a listener prevents the event.
const closing = () => { let asked = false; for (const fn of listeners.beforeunload ?? []) fn({ preventDefault: () => { asked = true } } as Event); return asked }

test('work done on a second visit is kept, as on the first', async () => {
  const first = await open()
  first.unmount()
  const page = await open()
  await pick(page, 'don-vi.csv', 'nhan-vien.csv')
  assert.deepEqual(saved().files?.map((f) => f.name), ['don-vi.csv', 'nhan-vien.csv'])
  await page.click('pack-next-1')
  assert.equal(saved().at, 1)
  page.unmount()
  kept.cards.value = [{ proposal: { ten: 'A', lyDo: '', nguoiDuyet: '', moTaVe: '' }, status: 'ready', edited: true }] // an answer that came while away
  assert.equal(saved().cards?.length, 1, 'also while the screen is closed')
  kept.cards.value = []
})

test('a reload finds the work at its step', async () => {
  const text = store.get(KEY)!
  kept.files.value = []
  kept.preview.value = null
  assert.ok(restore(text))
  const page = await open()
  assert.ok(page.el('pack-step-2'))
  assert.match(page.text, /1 đơn vị, 2 người/)
  page.unmount()
})

test('the search over the people of the pack finds by any part, without accents, and says when nobody fits', async () => {
  const page = await open()
  await page.click('pack-tab-people')
  const type = async (text: string) => { (page.find((p) => p['aria-label'] === 'Tìm theo tên, chức vụ…')!.props['onUpdate:modelValue'] as (v: string) => void)(text); await page.settle() }
  await type('dang van')
  assert.match(page.text, /Đặng Văn An/)
  assert.doesNotMatch(page.text, /Trần Bình/)
  await type('zzzz')
  assert.doesNotMatch(page.text, /Đặng Văn An|Trần Bình/)
  page.unmount()
})

test('until the first-time passwords are downloaded the browser asks before closing, and no step or new choice drops them', async () => {
  kept.at.value = 3
  const page = await open()
  assert.equal(closing(), false)
  await page.click('pack-install')
  await page.settle()
  assert.match(page.text, /bi-mat-1/)
  assert.equal(closing(), true)
  assert.doesNotMatch(store.get(KEY)!, /bi-mat-1/, 'and they are never written')
  await page.click('pack-back-4')
  assert.match(page.text, /bi-mat-1/)
  kept.at.value = 0
  await page.settle()
  await page.click('pack-clear')
  assert.match(page.text, /bi-mat-1/)
  assert.equal(closing(), true)
  page.unmount()
  assert.equal(closing(), true, 'also from another page of the same tab')
})

test('after the download the browser no longer asks, the time is shown, and new files drop the list', async () => {
  const page = await open()
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  ;(globalThis.document as unknown as { createElement: () => unknown }).createElement = () => ({ click() {} })
  await pick(page, 'don-vi.csv', 'nhan-vien.csv')
  kept.at.value = 3
  await page.settle()
  await page.click('pack-save')
  assert.equal(closing(), false)
  assert.match(page.text, /Đã tải lúc \d{2}:\d{2}/)
  kept.at.value = 0
  await page.settle()
  await pick(page, 'don-vi.csv')
  assert.equal(kept.accounts.value.length, 0)
  page.unmount()
})

test('accounts of a second install join those not yet downloaded', async () => {
  const { holdAccounts } = await import('../pack.ts')
  holdAccounts([{ ma: 'an', hoTen: 'An', matKhau: '1' }])
  holdAccounts([{ ma: 'binh', hoTen: 'Bình', matKhau: '2' }])
  assert.deepEqual(kept.accounts.value.map((a) => a.ma), ['an', 'binh'])
})

test('an answer of the AI that comes after leaving and returning is drawn by the screen that is open', async () => {
  kept.accounts.value = []
  kept.at.value = 2
  kept.suggestion.value = null
  kept.cards.value = []
  let answer = (_: unknown): void => {}
  answers['/admin/goi/de-xuat'] = () => new Promise((resolve) => { answer = resolve })
  let drawn = 0
  answers['/admin/builder/suggest'] = () => { drawn++; return new Promise(() => {}) }
  const first = await open()
  first.unmount()
  const page = await open()
  answer({ processes: [{ ten: 'A', lyDo: '', nguoiDuyet: '', moTaVe: 'a' }], notes: [] })
  for (let i = 0; i < 20; i++) await page.settle()
  assert.deepEqual([drawn, kept.cards.value[0].status], [1, 'drawing'])
  page.unmount()
})
