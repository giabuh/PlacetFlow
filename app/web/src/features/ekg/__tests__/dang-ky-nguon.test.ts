// SPDX-License-Identifier: Apache-2.0
// The sources of the organization as the system administrator sees them, and the form that says what one means.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { formOf } from '../ban-do.ts'
import { REGISTRY } from './ban-do-fixtures.test.ts'

const F = 'features/ekg/DangKyNguon.vue'

test('the list: a state only when it needs something, the returned note, the columns in words, one action and a menu', async () => {
  const html = await renderSfc(F, { registry: REGISTRY, busy: '', records: { mh_ncc: 1200 } })
  assert.match(html, /Nguồn đang dùng \(2\)/)
  assert.doesNotMatch(html, />Đang dùng</, 'an active source shows no state badge')
  assert.match(html, />Bị trả lại</)
  assert.match(html, /tp\.kho: Thiếu cột ngày mua/)
  assert.match(html, /Lấy làm chuẩn khi ghi khác nhau: Mã số thuế, Số tài khoản/)
  assert.match(html, /1\.200 dòng · Gồm: Mã số thuế, Số tài khoản/)
  assert.doesNotMatch(html, />mh_ncc<|>kho_tai_san<|thực thể|[Kk]hóa/, 'no technical names')
  assert.match(html, /aria-label="Sửa và gửi lại Tài sản"/)
  assert.equal(html.match(/aria-label="Thao tác khác với /g)?.length, 2)
  assert.doesNotMatch(html, /Gửi xác nhận/, 'the form opens on demand')
})

test('the open form names what a row is and the column that tells rows apart; the source is locked while a proposal is on its way', async () => {
  const html = await renderSfc(F, { registry: REGISTRY, busy: '', start: REGISTRY.sources[1] })
  assert.match(html, /<label[^>]*for="lt-key"[^>]*>\s*Cột để nhận ra từng dòng/)
  assert.match(html, /<button[^>]*id="lt-key"[\s\S]*?Mã tài sản/)
  assert.doesNotMatch(tagWith(await renderSfc(F, { registry: REGISTRY, busy: '', start: true }), 'id="lt-view"'), / disabled[ >]/)
  assert.match(tagWith(await renderSfc(F, { registry: REGISTRY, busy: 'Đang đề xuất…', start: true }), 'id="lt-view"'), / disabled[ >]/)
})

test('CSV links: rows read, the error with the data still in use, an access code only as a mention', async () => {
  const html = await renderSfc(F, { registry: REGISTRY, busy: '' })
  assert.match(html, /1\.250 dòng · đọc lúc/)
  assert.match(html, /https:\/\/a\.example\/xe\.csv · có mã truy cập/)
  assert.match(html, /Máy chủ của link trả mã 404\. Đang dùng dữ liệu đọc lúc 08\/11 10:00\./)
  assert.match(html, /aria-label="Đọc lại Nhà xe"/)
  assert.doesNotMatch(await renderSfc(F, { registry: { ...REGISTRY, links: [] }, busy: '' }), /Đọc lại/)
})

test('trust is one choice for all columns, and follows a column that gets a meaning later', async () => {
  let form = formOf('x', { thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode' } })
  const page = await mountSfc('features/ekg/YNghiaCot.vue', { modelValue: form, columns: [{ name: 'mst', label: 'MST' }, { name: 'stk', label: 'STK' }], concepts: REGISTRY.concepts, 'onUpdate:modelValue': (f: typeof form) => { form = f } })
  await page.check('lt-goc')
  assert.deepEqual(form.goc, ['Vendor.taxCode'])
  await page.give({ modelValue: form })
  await page.check('lt-goc', false)
  assert.deepEqual(form.goc, [])
})
