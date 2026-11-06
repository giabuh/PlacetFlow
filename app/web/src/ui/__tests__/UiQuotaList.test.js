// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'

const render = (quotas) => renderSfc('ui/UiQuotaList.vue', { quotas })
const q = (unit, used, limit) => ({ unit, used, limit, left: limit - used })

test('a unit with room: blue bar, no warning', async () => {
  const html = await render([q('Khoa CNTT', 7000000, 40000000)])
  assert.match(html, /bg-blue/)
  assert.match(html, /17\.5%/)
  assert.ok(!html.includes('Vượt') && !html.includes('trên 80%'))
})

test('from 80% used the bar turns amber and says so; past the limit it turns red and says by how much', async () => {
  const near = await render([q('Phòng QTVT', 29200000, 30000000)])
  assert.match(near, /bg-amber/)
  assert.ok(near.includes('Đã dùng trên 80% hạn mức'))
  const over = await render([q('Phòng HCTH', 55000000, 50000000)])
  assert.match(over, /bg-red/)
  assert.ok(over.includes('Vượt hạn mức 5.000.000 đ'))
  assert.match(over, /width:100%/)
})

test('no quota: the empty line', async () => {
  assert.ok((await render([])).includes('Chưa có định mức.'))
})
