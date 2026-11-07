// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Source-text check, as ui-dialog.test.js: the native input stays (hidden) with the caller's id/accept/multiple.
const src = readFileSync(new URL('../UiFilePicker.vue', import.meta.url), 'utf8')

test('UiFilePicker keeps a hidden native input and shows Vietnamese texts', () => {
  assert.match(src, /<input :id="id"[^>]*type="file" :accept="accept" :multiple="multiple"[^>]*class="sr-only"/)
  assert.match(src, /Chọn tệp/)
  assert.match(src, /Chưa chọn tệp/)
  assert.match(src, /@drop\.prevent="onDrop"/)
})

test('UiFilePicker lists chosen files accessibly and can remove one', () => {
  assert.match(src, /<ul aria-label="Tệp đã chọn"/)
  assert.match(src, /aria-live="polite"/)
  assert.match(src, /`Bỏ tệp \$\{r\.f\.name\}`/)
  assert.match(src, /input\.value\.files = dt\.files/)
})
