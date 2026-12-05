// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { NAVIGATE } from '../../../core/run.ts'

const row = (key: string, name: string, congKhai: string | null) => ({ id: `${key}:1:a`, key, name, fields: [], description: '', department: 'Bộ phận một cửa', starters: ['kiosk'], steps: [], document: null, congKhai })

test('a public service is entered through its number page, never through the request form', async () => {
  const html = await renderSfc('features/requests/Catalog.vue', { processes: [row('ho-tich', 'Hộ tịch', 'ho-tich'), row('nghi-phep', 'Nghỉ phép', null)], loaded: true, roles: [] }, {}, { [NAVIGATE]: () => {} })
  assert.ok(html.includes('Cấp số thứ tự: Hộ tịch'))
  assert.ok(!html.includes('Gửi đề nghị: Hộ tịch'))
  assert.ok(html.includes('Gửi đề nghị: Nghỉ phép'))
  assert.ok(!html.includes('Cấp số thứ tự: Nghỉ phép'))
})
