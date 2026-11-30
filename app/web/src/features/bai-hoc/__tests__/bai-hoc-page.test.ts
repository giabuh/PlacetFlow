// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The lessons page, rendered to a string from the mock's answer (never fake DOM nodes).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { baiHoc } from '../../../../dev/fixtures.ts'

test('a lesson with a proposal: text, split count, units, last date, state and both actions', async () => {
  const html = await renderSfc('features/bai-hoc/BaiHoc.vue', { initial: baiHoc('de-nghi-chi-phi') })
  assert.match(html, /Chưa có biên bản nghiệm thu/)
  assert.match(html, /11 lần \(7 từ chối, 4 bổ sung\)/)
  assert.match(html, /Phòng Quản trị - Vật tư \(8\)/)
  assert.match(html, /29\/10\/2026/)
  assert.match(html, /Người gửi thấy/)
  assert.match(html, /Đưa vào luật/)
  assert.match(html, /Ẩn với người gửi/)
  assert.match(html, /Đã ẩn/)
  assert.match(html, /Hiện lại/)
  assert.equal(html.match(/Đưa vào luật/g).length, 2, 'one lesson offers a rule, drawn once as a table row and once as a phone block')
})

test('no reasons table: no rule button; no process: the empty sentence', async () => {
  const none = await renderSfc('features/bai-hoc/BaiHoc.vue', { initial: { ...baiHoc('de-nghi-chi-phi'), reasonsTable: false } })
  assert.doesNotMatch(none, /Đưa vào luật/)
  const empty = await renderSfc('features/bai-hoc/BaiHoc.vue', { initial: { processes: [], quyTrinh: null, fields: null, reasonsTable: false, items: [] } })
  assert.match(empty, /chưa phụ trách quy trình nào/)
})

test('a reviewer reads the lessons (Vướng mắc) with no action column', async () => {
  const html = await renderSfc('features/bai-hoc/BaiHoc.vue', { initial: baiHoc('de-nghi-chi-phi', false) })
  assert.match(html, /Chưa có biên bản nghiệm thu/)
  assert.doesNotMatch(html, /Đưa vào luật|Ẩn với người gửi|Hiện lại|Thao tác/)
})
