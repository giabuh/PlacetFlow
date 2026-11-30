// SPDX-License-Identifier: Apache-2.0
// ⓘ keeps a card's small print one press away; Escape closes it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../dev/mount-sfc.mts'

test('ⓘ opens its note on press, Escape closes it', async () => {
  const page = await mountSfc('ui/UiInfo.vue', { id: 'ghi-chu', lines: ['Mức tác động chỉ để tham khảo.', 'Đồ thị cập nhật lúc 14:05.'] })
  assert.doesNotMatch(page.text, /chỉ để tham khảo/)
  await page.click('ghi-chu')
  assert.equal(page.need('ghi-chu').props['aria-expanded'], true)
  assert.match(page.text, /Mức tác động chỉ để tham khảo\.Đồ thị cập nhật lúc 14:05\./)
  ;(page.need('ghi-chu').props.onKeydown as (e: { key: string }) => void)({ key: 'Escape' })
  await page.settle()
  assert.doesNotMatch(page.text, /chỉ để tham khảo/)
})

test('ⓘ names its note only while open, opens upward, and a press outside closes it', async () => {
  const page = await mountSfc('ui/UiInfo.vue', { id: 'ghi-chu', lines: ['Mức tác động chỉ để tham khảo.'] })
  const listeners: [string, (e: { target: unknown }) => void][] = []
  globalThis.document.addEventListener = (type: string, fn: EventListenerOrEventListenerObject) => listeners.push([type, fn as (e: { target: unknown }) => void])
  globalThis.document.removeEventListener = (type: string, fn: EventListenerOrEventListenerObject) => listeners.splice(listeners.findIndex((l) => l[1] === fn), 1)
  assert.equal(page.need('ghi-chu').props['aria-controls'], undefined)
  await page.click('ghi-chu')
  assert.equal(page.need('ghi-chu').props['aria-controls'], 'ghi-chu-noi-dung')
  assert.match(page.need('ghi-chu-noi-dung').props.class as string, /bottom-full/)
  assert.deepEqual(listeners.map(([t]) => t), ['pointerdown'])
  listeners[0][1]({ target: {} })
  await page.settle()
  assert.doesNotMatch(page.text, /chỉ để tham khảo/)
  assert.deepEqual(listeners, [], 'the listener goes once closed')
  page.unmount()
})

test('ⓘ with down opens downward for notes at the top of a page', async () => {
  const page = await mountSfc('ui/UiInfo.vue', { id: 'dau-trang', down: true, lines: ['Tính trên 1000 mục gần nhất.'] })
  await page.click('dau-trang')
  assert.match(page.need('dau-trang-noi-dung').props.class as string, /top-full/)
  page.unmount()
})
