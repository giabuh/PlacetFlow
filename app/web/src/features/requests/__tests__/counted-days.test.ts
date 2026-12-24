// SPDX-License-Identifier: Apache-2.0
// "Số ngày, tính từ hai ngày": the sender picks two days and reads the number; it is no box to type in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'

const date = (id: string, name: string, required = true) => ({ id, name, type: 'date', writable: true, readable: true, required })
const days = { id: 'days', name: 'Số ngày nghỉ', type: 'long', writable: true, readable: true, required: true, count: { from: 'a', to: 'b' } }
async function form(modelValue: Record<string, string>, required = true) {
  let latest = modelValue
  const page = await mountSfc('features/requests/Fields.vue', { fields: [date('a', 'Từ ngày', required), date('b', 'Đến ngày', required), days], modelValue, 'onUpdate:modelValue': (next: Record<string, string>) => { latest = next } } as Parameters<typeof mountSfc>[1]) as MountedPage
  return { page, get values() { return latest } }
}

test('the number follows the two dates and says that weekends count', async () => {
  const f = await form({ a: '2026-12-25', b: '2026-12-28', days: '99' })
  assert.equal(f.values.days, '4')
  assert.match(f.page.text, /4 ngày/)
  assert.match(f.page.text, /Tính cả ngày đầu, ngày cuối, thứ Bảy và Chủ nhật\./)
  assert.equal(f.page.need('f-days').tag, 'output', 'nothing to type in')
  f.page.unmount()
})

test('without a date it asks for the dates; the last day before the first is said at the last day', async () => {
  const empty = await form({})
  assert.match(empty.page.text, /Chọn “Từ ngày” và “Đến ngày”\./)
  empty.page.unmount()
  const wrong = await form({ a: '2026-12-28', b: '2026-12-25', days: '4' })
  assert.equal(wrong.values.days, '', 'an earlier number does not stay')
  ;(wrong.page.need('f-b').props!.onBlur as () => void)()
  await wrong.page.settle()
  assert.match(wrong.page.text, /Chọn từ ngày 28\/12\/2026 trở đi\./)
  wrong.page.unmount()
})
