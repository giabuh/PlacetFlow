// SPDX-License-Identifier: Apache-2.0
// The registration list as its viewers see it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mts'
import { REGISTRY } from './ban-do-fixtures.test.ts'

test('the flat list: count in the title, a badge only when not active, the returned note, Gốc, records, one action per state', async () => {
  const html = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '', records: { mh_ncc: 1200 } })
  assert.match(html, /Nguồn dữ liệu · 2/)
  assert.doesNotMatch(html, />Đang hoạt động</, 'an active source shows no state badge')
  assert.match(html, />Bị trả lại</)
  assert.match(html, /tp\.kho: Thiếu cột ngày mua/)
  assert.match(html, /title="Mã số thuế, Số tài khoản"[^>]*>[\s\S]*?Gốc/)
  assert.match(html, /1\.200 bản ghi/)
  assert.doesNotMatch(html, /<table|>mh_ncc<|>kho_tai_san</, 'no table and no technical view codes in the text')
  assert.match(html, /Mã số thuế \(khóa\) · Số tài khoản/, 'column meanings on one line, the key first')
  assert.match(html, /Mã tài sản \(khóa\) · Tên/)
  assert.match(html, /aria-label="Đổi nguồn gốc của Nhà cung cấp"/)
  assert.match(html, /aria-label="Sửa và gửi lại Tài sản"/)
  assert.equal(html.match(/aria-label="Bỏ đăng ký /g)?.length, 2)
  assert.match(html, />\s*Đăng ký nguồn\s*</)
  assert.doesNotMatch(html, /Gửi xác nhận/, 'the form opens on demand')
})

test('the open form: the key column is one dropdown showing the chosen column, no radios', async () => {
  const html = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '', start: REGISTRY.sources[1] })
  assert.match(html, /Gửi xác nhận/)
  assert.match(html, /<label[^>]*for="lt-key"[^>]*>\s*Cột khóa/)
  assert.match(html, /<button[^>]*id="lt-key"[^>]*role="combobox"/)
  assert.match(html, /<button[^>]*id="lt-key"[\s\S]*?Mã tài sản \(ma_ts\)/, 'the closed dropdown shows the chosen column')
  assert.match(html, />Khóa</, 'the key column is also named in the table')
  assert.doesNotMatch(html, /name="lt-key"/)
  assert.doesNotMatch(html, /type="radio"/)
})

test('the source select is locked while a proposal is running, so the answer cannot fill another source', async () => {
  const open = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '', start: true })
  assert.doesNotMatch(tagWith(open, 'id="lt-view"'), / disabled[ >]/)
  const busy = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: 'Đang đề xuất…', start: true })
  assert.match(tagWith(busy, 'id="lt-view"'), / disabled[ >]/)
})

test('CSV links: rows read, the error with the data still in use, a token only as a mention, one refresh each', async () => {
  const html = await renderSfc('features/ekg/DangKyNguon.vue', { registry: REGISTRY, busy: '' })
  assert.match(html, /Thêm nguồn từ link CSV/)
  assert.match(html, />1\.250 dòng</)
  assert.match(html, /https:\/\/a\.example\/xe\.csv · có token/)
  assert.match(html, /Máy chủ của link trả mã 404\. Đang dùng dữ liệu đọc lúc 08\/11 10:00\./)
  assert.match(html, /aria-label="Đọc lại Nhà xe"/)
  const empty = await renderSfc('features/ekg/DangKyNguon.vue', { registry: { ...REGISTRY, links: [] }, busy: '' })
  assert.doesNotMatch(empty, /Làm mới|link CSV\./, 'no links: no sub-list and no empty text')
  assert.match(empty, /Thêm nguồn từ link CSV/, 'the button stays')
})
