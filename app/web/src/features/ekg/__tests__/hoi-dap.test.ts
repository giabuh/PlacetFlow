// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The Hỏi đáp page and the "similar requests" section of the impact panel (server-rendered strings, never fake DOM nodes).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import * as F from '../../../../dev/fixtures.ts'
import { hoiDapAnswer, similarRequests, impact } from '../../../../dev/fixtures.ts'
import { errorText } from '../hoi-dap.ts'

test('before any question: empty state, labelled box with the counter, a disabled Hỏi and the three examples', async () => {
  const html = await renderSfc('features/ekg/HoiDap.vue')
  assert.match(html, /Chưa có câu hỏi nào/)
  assert.match(html, />Câu hỏi</)
  assert.match(html, />0\/500</)
  assert.match(html, /maxlength="500"/)
  assert.match(html, /<button type="submit" disabled[^>]*>.*Hỏi/s)
  assert.match(html, /Ngân sách năm nay của đơn vị mình còn bao nhiêu\?/)
  assert.doesNotMatch(html, /Đã tra cứu/)
})

test('an AI answer: text, badge, search note, one chip per citation (open ones are buttons) and the steps', async () => {
  const a = hoiDapAnswer()
  const html = await renderSfc('features/ekg/HoiDap.vue', { initial: a })
  assert.match(html, /Công ty In Mẫu \(21\.000\.000 đ\)/)
  assert.match(html, /AI trả lời, đã đối chiếu số liệu/)
  assert.match(html, /Tìm theo nghĩa/)
  for (const c of a.citations) assert.ok(html.includes(`${c.kindLabel}: ${c.label}`), c.label)
  assert.equal((html.match(/<button[^>]*title="(Đề nghị|Ngân sách): /g) ?? []).length, 2)
  assert.match(html, /title="Đề nghị: In ấn tài liệu sự kiện cuối năm\. Đã duyệt, 21\.000\.000 đ"/)
  assert.match(html, /Đã tra cứu/)
  assert.match(html, /Tổng hợp chi theo nhà cung cấp \(4 kết quả\)/)
  assert.doesNotMatch(html, /Chưa có câu hỏi nào/)
})

test('a template answer and a keyword search are labelled as such', async () => {
  const a = hoiDapAnswer()
  const html = await renderSfc('features/ekg/HoiDap.vue', { initial: { ...a, answer: { ...a.answer, by: 'mau' }, search: 'keyword' } })
  assert.match(html, /Câu trả lời mẫu/)
  assert.match(html, /Tìm theo chữ/)
  assert.doesNotMatch(html, /AI trả lời/)
})

test('error wording: the server sentence, the 429 sentence, else a generic one', () => {
  assert.equal(errorText({ status: 400, body: { message: 'Hãy nhập câu hỏi từ 3 đến 500 ký tự' } }), 'Hãy nhập câu hỏi từ 3 đến 500 ký tự')
  assert.equal(errorText({ status: 429 }), 'Bạn hỏi hơi nhanh, hãy đợi một phút rồi hỏi tiếp.')
  assert.match(errorText(new Error('x')), /thử lại sau/)
})

test('impact panel: similar requests with "giống 87%"; none when the search is off or empty', async () => {
  const base = { impact: impact('task-tp2'), error: '', loading: false }
  const html = await renderSfc('features/ekg/ImpactPanel.vue', { ...base, similar: similarRequests() })
  assert.match(html, /Đề nghị có nội dung gần giống/)
  assert.match(html, /giống 87%/)
  assert.match(html, /In ấn tài liệu sự kiện cuối năm/)
  assert.match(html, /21\.000\.000 đ/)
  assert.match(html, />Đã duyệt</)
  for (const similar of [{ items: similarRequests().items, search: 'off' }, { items: [], search: 'semantic' }, null]) {
    assert.doesNotMatch(await renderSfc('features/ekg/ImpactPanel.vue', { ...base, similar }), /gần giống/)
  }
})

test('the page is busy: Hỏi and the examples are disabled', async () => {
  const html = await renderSfc('features/ekg/HoiDap.vue', { busy: 'Đang tải…' })
  assert.doesNotMatch(html, /<button type="button"(?![^>]*disabled)[^>]*title="Năm nay/)
  assert.match(html, /<button type="button"[^>]*disabled[^>]*title="Năm nay/)
})

test('a failed node load never hides the answer', async () => {
  const html = await renderSfc('features/ekg/HoiDap.vue', { initial: hoiDapAnswer(), initialNodeError: 'Không có dữ liệu này hoặc bạn không được xem' })
  assert.match(html, /Công ty In Mẫu \(21\.000\.000 đ\)/)
  assert.match(html, /Đã tra cứu/)
})

test('the box on Tổng quan: its own title, the examples, no empty-answer card; an answer still opens under it', async () => {
  const html = await renderSfc('features/ekg/HoiDap.vue', { compact: true })
  assert.match(html, /Hỏi về số liệu/)
  assert.match(html, /Ngân sách năm nay của đơn vị mình còn bao nhiêu\?/)
  assert.doesNotMatch(html, /Chưa có câu hỏi nào/)
  assert.match(await renderSfc('features/ekg/HoiDap.vue', { compact: true, initial: hoiDapAnswer() }), /Câu trả lời/)
})

test('a question handed over before the box mounts (a bulletin card opening the floating assistant) is already filled in', async () => {
  const html = await renderSfc('features/ekg/HoiDap.vue', { compact: true, cau: { text: 'Ngân sách Phòng Marketing còn bao nhiêu?', at: 1 } })
  assert.match(html, /Ngân sách Phòng Marketing còn bao nhiêu\?/)
})

test('a spending answer: the suggestion with its chips, the budget bar, the price dots, the draft and the button to open it', async () => {
  const html = await renderSfc('features/ekg/HoiDap.vue', { initial: F.suyLuanKetQua() })
  for (const s of ['Gửi được, nhưng xem lại giá', 'Giá +13% so với 3 lần trước', 'Đã dùng 350 tr', 'trung vị 71 tr', 'Mở biểu mẫu đã điền',
    'Bản nháp: Đề nghị khác gửi Phòng Hành chính - Tổng hợp', 'Theo Điều 5:', 'Bạn kiểm tra rồi tự bấm Gửi']) assert.ok(html.includes(s), s)
  assert.doesNotMatch(html, /Dùng AI ngoài/)
})

test('external AI badge stands right after the AI source mark with its privacy tooltip, and stays hidden on local runs', async () => {
  const a = hoiDapAnswer()
  const html = await renderSfc('features/ekg/HoiDap.vue', { initial: { ...a, aiNgoai: true } })
  const tip = 'Lần này AI trên máy chủ không làm được nên đã dùng AI ngoài (Claude). Nội dung của lần này đã được gửi ra ngoài máy chủ.'
  assert.ok(html.includes(`title="${tip}"`), 'carries hover title')
  assert.ok(html.includes(`aria-label="${tip}"`), 'carries aria-label')
  assert.ok(html.includes('border-dashed'), 'uses UiBadge system tone')
  const aiPos = html.indexOf('AI trả lời, đã đối chiếu số liệu')
  const extPos = html.indexOf('Dùng AI ngoài')
  const searchPos = html.indexOf('Tìm theo nghĩa')
  assert.ok(aiPos >= 0 && extPos > aiPos && searchPos > extPos, 'placed immediately after ✦ source mark and before search note')
})
