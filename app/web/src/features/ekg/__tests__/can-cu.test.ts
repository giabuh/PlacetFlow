// SPDX-License-Identifier: Apache-2.0
// The Tờ căn cứ section of a decision record, in every state of the seal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { hopDenRecord } from '../../../../dev/fixtures.ts'

const QR = 'data:image/png;base64,AAAA'
const show = (body: Record<string, unknown>, qr: string | null = QR) => renderSfc('features/ekg/CanCu.vue', { record: { ...hopDenRecord('lead', 128), qr, body } })

test('a record with clauses shows them and the QR', async () => {
  const html = await show(hopDenRecord('lead', 128)!.body)
  for (const text of ['Theo quy chế nào', 'Bước này', 'Cần xem lại', 'Tờ căn cứ quyết định', 'Quét để mở hồ sơ này trong hệ thống \\(cần đăng nhập\\)\\.']) assert.match(html, new RegExp(text))
  assert.match(html, /<img[^>]*src="data:image\/png;base64,AAAA"/)
})

test('a record without a QR shows no image', async () => {
  assert.doesNotMatch(await show(hopDenRecord("lead", 128)!.body, null), /<img/)
})

test('a record sealed before the clauses existed, with none linked, or unreadable says so', async () => {
  const { quyChe, ...old } = hopDenRecord('lead', 128)!.body
  assert.match(await show(old), /Quyết định này được ghi trước khi nhật ký có mục quy chế\./)
  assert.match(await show({ ...old, quyChe: [] }), /Lúc quyết định, quy trình này chưa có Điều khoản quy chế nào được xác nhận liên kết\./)
  assert.match(await show({ ...old, quyChe: null, quyCheLoi: true }), /Không đọc được quy chế lúc quyết định\./)
})
