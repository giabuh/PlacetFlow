// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { registers, type Store } from '../../../../../server/registers/service.ts'
import type { Book, Entry } from '../../../../../server/registers/model.ts'

// Asked before the hooks of mount-sfc: the calls of the screen go to the function below.
register('data:text/javascript,' + encodeURIComponent(`export const load = (url, context, next) => url.endsWith('/web/src/core/api.ts')
  ? { format: 'module', shortCircuit: true, source: 'export const api = (...args) => globalThis.answerApi(...args)' } : next(url, context)`))
const server = globalThis as unknown as { answerApi: (path: string, opts?: { body?: unknown }) => Promise<unknown> }

// The real rules of the server over one register in memory.
async function open(rows: Entry[] = []) {
  const book: Book = { id: 'so', owner: 'me', name: 'Kho', parent: null, reader: null, editor: null, revision: 1, fields: [
    { name: 'Số lượng', type: 'number', required: true }, { name: 'Ngày nhập', type: 'date', required: false }, { name: 'Ghi chú', type: 'text', required: false }] }
  const store: Store = { books: async () => [structuredClone(book)], roles: async () => [], rows: async () => structuredClone(rows), create: async () => book,
    apply: async (_, __, change) => {
      if (change.action === 'insert') rows.push(...change.data.map((r) => ({ ...r, id: 'r' + r.code })))
      if (change.action === 'edit') rows.find((r) => r.id === change.data.id)!.fields = change.data.fields
      book.revision++
      return true
    } }
  server.answerApi = async (path, { body } = {}) => path.endsWith('/notices') ? [] : path.endsWith('/inspection') ? { version: 0, config: null }
    : registers(store, { id: 'me', roles: ['quan-tri-quy-trinh'] }, path.split('/')[2], body)
  const page = await mountSfc('features/registers/Registers.vue', { admin: true, roles: [], user: 'me' })
  await settle(page)
  return { page, rows }
}
const settle = async (page: MountedPage) => { for (let i = 0; i < 12; i++) await page.settle() }
const submit = async (page: MountedPage) => { (page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: unknown) => void)({ preventDefault() {} }); await settle(page) }
// v-model hears a browser event; here its handler is called with what was typed.
const type = async (page: MountedPage, id: string, value: string) => {
  const { props } = page.need(id)
  ;(props['onUpdate:modelValue'] as (v: string) => void)(value)
  ;(props.onInput as (() => void) | undefined)?.()
  await settle(page)
}
const paste = async (page: MountedPage, text: string) => {
  await page.press('Nhập dữ liệu')
  await type(page, 'paste', text)
  await submit(page)
}

test('a pasted sheet shows thousands, decimals and days as they were written, and names the column it leaves out', async () => {
  const { page, rows } = await open()
  await paste(page, 'Ghi chú 2;Mã;Ngày nhập;Số lượng\nx;K1;15/03/2025;1.200\ny;K2;5/1/2025;1,5')
  assert.match(page.text, /Không nhập cột “Ghi chú 2”/)
  for (const shown of ['1.200', '1,5', '15/03/2025', '05/01/2025']) assert.ok(page.text.includes(shown), shown)
  await submit(page)
  assert.deepEqual(rows.map((r) => r.fields), [[1200, '2025-03-15', ''], [1.5, '2025-01-05', '']])
  assert.ok(page.text.includes('1.200') && page.text.includes('15/03/2025') && !page.text.includes('2025-03-15'))
})
test('a number that an English Excel may have written is pointed out before the import', async () => {
  const { page, rows } = await open()
  await paste(page, 'Mã\tSố lượng\nK1\t1,200\nK2\t5')
  assert.match(page.text, /1 dòng có số cần xem lại/)
  assert.match(page.text, /Số lượng: “1,200” được đọc là 1,2\. Nếu ý bạn là 1200, hãy viết 1\.200/)
  await submit(page)
  assert.deepEqual(rows.map((r) => r.fields[0]), [1.2, 5], 'a hint does not stop the import')
})
test('a missing required column is named and can be pointed at', async () => {
  const { page, rows } = await open()
  await paste(page, 'Mã\tSL\nK1\t1.200')
  assert.match(page.text, /Không thấy cột “Số lượng”/)
  assert.equal(rows.length, 0)
  await page.click('match-1')
  const words = (n: MountedElement): string => n.text + n.children.map(words).join('')
  const options: MountedElement[] = page.find((p) => p.role === 'listbox')!.children.filter((n) => n.props.role === 'option')
  assert.deepEqual(options.map(words), ['Chọn cột', 'SL'])
  ;(options[1]!.props.onClick as () => void)()
  await settle(page)
  await submit(page)
  assert.doesNotMatch(page.text, /Không thấy cột/)
  await submit(page)
  assert.deepEqual(rows.map((r) => r.fields), [[1200, '', '']])
})
test('one cell is edited in the same words, and a refusal keeps what was typed', async () => {
  const { page, rows } = await open([{ id: 'r1', code: 'K1', linked: null, fields: [1.2, '', ''] }])
  const cell = page.find((p) => p['aria-label'] === 'K1 · Số lượng · 1,2')!
  ;(cell.props.onClick as () => void)()
  await settle(page)
  await type(page, 'edit-value', '0.125')
  await submit(page)
  assert.match(page.text, /Số lượng phải là số, ví dụ 1\.200\.000 hoặc 1,5/)
  assert.ok(page.el('edit-value'), 'the dialog stays open')
  await type(page, 'edit-value', '1.200')
  await submit(page)
  assert.deepEqual(rows[0].fields, [1200, '', ''])
})
