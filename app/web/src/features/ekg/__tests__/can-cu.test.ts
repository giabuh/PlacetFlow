// SPDX-License-Identifier: Apache-2.0
// The Tờ căn cứ section of a decision record, in every state of the seal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { hopDenRecord } from '../../../../dev/fixtures.ts'

const QR = 'data:image/png;base64,AAAA'
const show = (body: Record<string, unknown>, qr: string | null = QR) => renderSfc('features/ekg/CanCu.vue', { record: { ...hopDenRecord('lead', 128), qr, body } })

test('a record with clauses shows them, the print button and the QR', async () => {
  const html = await show(hopDenRecord('lead', 128)!.body)
  for (const text of ['Căn cứ quy chế', 'Bước này', 'Cần xem lại', 'In tờ căn cứ', 'Tờ căn cứ quyết định', 'Quét để mở hồ sơ này trong hệ thống \\(cần đăng nhập\\)\\.']) assert.match(html, new RegExp(text))
  assert.match(html, /<img[^>]*src="data:image\/png;base64,AAAA"/)
})

test('a record without a QR shows no image', async () => {
  assert.doesNotMatch(await show(hopDenRecord("lead", 128)!.body, null), /<img/)
})

test('a record sealed before the clauses existed, with none linked, or unreadable says so', async () => {
  const { quyChe, ...old } = hopDenRecord('lead', 128)!.body
  assert.match(await show(old), /Hồ sơ này được niêm phong trước khi có mục căn cứ quy chế\./)
  assert.match(await show({ ...old, quyChe: [] }), /Lúc quyết định, quy trình này chưa có Điều khoản quy chế nào được xác nhận liên kết\./)
  assert.match(await show({ ...old, quyChe: null, quyCheLoi: true }), /Không đọc được quy chế lúc quyết định\./)
})

test('HopDen puts the grounds between the impact and the ledger check', () => {
  const src = readFileSync(new URL('../HopDen.vue', import.meta.url), 'utf8')
  const at = (s: string) => src.indexOf(s)
  assert.ok(at('record.body?.impact') < at('<CanCu') && at('<CanCu') < at('Kiểm tra với sổ ghi'))
})
