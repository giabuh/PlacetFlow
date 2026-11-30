// SPDX-License-Identifier: Apache-2.0
// Layers 2–3: the model picks among the fixed actions; code checks what it picked.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { phanLoai } from '../phan-loai.ts'
import type { LlmChatFn, LlmMessage, LlmReply, LlmTool, PageRef } from '../types.ts'

const H: PageRef = { loai: 'hop-viec' }
const S: PageRef = { loai: 'ho-so', id: '00000000-0000-0000-0000-000000000000' }
const reply = (a: Record<string, unknown>, extra: Partial<LlmReply> = {}): LlmReply => ({ content: '', tool_calls: [{ function: { name: 'chon_viec', arguments: JSON.stringify(a) } }], ...extra })
const fake = (...answers: Array<LlmReply | Error>) => {
  const calls: Array<{ messages: LlmMessage[]; tools?: LlmTool[] }> = []
  const fn: LlmChatFn = async (messages, tools) => { calls.push({ messages, tools }); const a = answers.shift(); if (a instanceof Error) throw a; return a! }
  return Object.assign(fn, { calls })
}
const log = { warn() {} }

test('the local model picks a quick approval with an amount the sentence holds', async () => {
  const chat = fake(reply({ viec: 'duyet-nhanh', tien_duoi: 5e6 }))
  assert.deepEqual(await phanLoai({ text: 'mấy cái hợp lệ nhỏ hơn 5 triệu cho qua giùm', trang: H, chat, log }),
    { viec: 'duyet-nhanh', tien: { duoi: 5e6 } })
})

test('an amount the sentence does not hold is dropped', async () => {
  const chat = fake(reply({ viec: 'duyet-nhanh', tien_duoi: 9e6 }))
  assert.deepEqual(await phanLoai({ text: 'cho qua mấy cái hợp lệ', trang: H, chat, log }), { viec: 'duyet-nhanh', tien: {} })
})

test('a quick approval: the range as code reads it, and never of a single request', async () => {
  const reversed = fake(reply({ viec: 'duyet-nhanh', tien_tren: 2e6 }))
  assert.deepEqual(await phanLoai({ text: 'cho qua hết mấy hồ sơ hợp lệ nhỏ hơn 2tr', trang: H, chat: reversed, log }), { viec: 'duyet-nhanh', tien: { duoi: 2e6 } })
  assert.deepEqual(await phanLoai({ text: 'duyệt hồ sơ này', trang: S, chat: fake(reply({ viec: 'duyet-nhanh' })), log }), { viec: 'khong-ro' })
})

test('a return outside an open task is not settled', async () => {
  const chat = fake(reply({ viec: 'soan-y-kien', quyet_dinh: 'bo-sung', ly_do: 'thiếu báo giá' }))
  assert.deepEqual(await phanLoai({ text: 'bắt bổ sung báo giá', trang: H, chat, log }), { viec: 'khong-ro' })
})

test('a return on an open task keeps its decision and reason', async () => {
  const chat = fake(reply({ viec: 'soan-y-kien', quyet_dinh: 'tu-choi', ly_do: 'không có trong kế hoạch' }))
  assert.deepEqual(await phanLoai({ text: 'gạch hồ sơ này, không có trong kế hoạch', trang: S, chat, log }),
    { viec: 'soan-y-kien', quyetDinh: 'tu-choi', lyDo: 'không có trong kế hoạch' })
})

test('a person the sentence does not name is not invented', async () => {
  const chat = fake(reply({ viec: 'giao-tam', nguoi: 'Hà' }))
  assert.deepEqual(await phanLoai({ text: 'đẩy mấy hồ sơ kẹt sang người khác', trang: H, chat, log }), { viec: 'khong-ro' })
})

test('Claude is asked only when the local model cannot tell and the fallback is on; its answer is marked', async () => {
  const chat = fake(reply({ viec: 'khong-ro' }))
  const claude = fake(reply({ viec: 'nhac' }))
  assert.deepEqual(await phanLoai({ text: 'réo mấy ông đang ngâm hồ sơ', trang: H, chat, claude, log }), { viec: 'nhac', aiNgoai: true })
  assert.equal(claude.calls.length, 1)
  const alone = fake(reply({ viec: 'khong-ro' }))
  assert.deepEqual(await phanLoai({ text: 'réo mấy ông đang ngâm hồ sơ', trang: H, chat: alone, log }), { viec: 'khong-ro' })
})

test('an answer the fallback already took to Claude is marked too', async () => {
  const chat = fake(reply({ viec: 'xep-viec' }, { provider: 'anthropic', fallback: true }))
  assert.deepEqual(await phanLoai({ text: 'cái gì gấp thì làm trước', trang: H, chat, log }), { viec: 'xep-viec', aiNgoai: true })
})

test('a failing or wrong model never throws', async () => {
  for (const a of [new Error('down'), reply({ viec: 'xoa-het' }), { content: 'không biết' }]) {
    assert.deepEqual(await phanLoai({ text: 'làm gì đó', trang: H, chat: fake(a), log }), { viec: 'khong-ro' })
  }
})

test('the model sees the sentence and the page kind only', async () => {
  const chat = fake(reply({ viec: 'hoi-dap' }))
  assert.deepEqual(await phanLoai({ text: 'mấy cái này sao rồi', trang: S, chat, log }), { viec: 'hoi-dap' })
  const user = JSON.parse(chat.calls[0].messages.at(-1)!.content)
  assert.deepEqual(user, { cau: 'mấy cái này sao rồi', trang: 'ho-so' })
})
