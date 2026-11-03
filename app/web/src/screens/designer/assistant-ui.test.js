// SPDX-License-Identifier: Apache-2.0
// What each view of the assistant says. A server render cannot click: the flow is in assistant.test.js, the clicks in shots.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'
import { emptySpec } from './form-state.js'
const send = async () => ({})
const panel = (show) => renderSfc('screens/designer/AssistantPanel.vue', { spec: emptySpec(), send, show })
const view = (status, parts, more = {}) => ({ status, parts, ...more })
test('while waiting: states as text in a live region, the wait in whole periods, Dừng; the busy line only when busy', async () => {
  const html = await panel(view('running', ['done', 'doing', 'todo'], { waited: 15 }))
  assert.match(html, /aria-live="polite"/)
  assert.match(html, /Thông tin chung và mục cần điền: <strong>Xong/)
  assert.match(html, /Nguồn dữ liệu và luật: <strong>Đang làm/)
  assert.match(html, /Cấp duyệt, rẽ nhánh và tiêu chí AI: <strong>Chưa làm/)
  assert.match(html, /Đã chờ 15 giây\. Máy không có GPU có thể mất vài phút\./)
  assert.match(html, /Dừng/)
  assert.doesNotMatch(html, /đang chờ đến lượt/)
  assert.match(await panel(view('busy', ['doing', 'todo', 'todo'])), /đang chờ đến lượt/)
})
test('each outcome offers what spec §4 says: retry, the partial if part 1 gave anything, and the form', async () => {
  const down = await panel(view('unavailable', ['done', 'failed', 'todo']))
  assert.match(down, /Bạn vẫn điền biểu mẫu bình thường được/)
  for (const text of ['Thử lại bước này', 'Mở phần đã có', 'Về biểu mẫu']) assert.ok(down.includes(text), text)
  const first = await panel(view('part1-failed', ['failed', 'todo', 'todo']))
  assert.match(first, /Thử lại bước này/)
  assert.doesNotMatch(first, /Mở phần đã có/)
  assert.match(await panel(view('limited', ['done', 'failed', 'todo'])), /Trợ lý đang bận\. Hãy thử lại sau ít phút\./)
  assert.match(await panel(view('finished', ['done', 'failed', 'done'])), /chưa gợi ý được một số phần/)
})
test('the notes group by step in plain words, and the criteria say AI stays off', async () => {
  const notes = await renderSfc('screens/designer/AssistantNotes.vue', { notes: [{ step: 3, kind: 'dropped', code: 'source_unknown', params: { view: 'x' } }] })
  assert.match(notes, /Trợ lý đã điền bản nháp\. Hãy đọc lại từng bước, chạy thử rồi mới triển khai\./)
  assert.match(notes, /Bước 3/)
  assert.match(notes, /Nguồn &quot;x&quot; không có trong danh mục, đã bỏ\./)
  const criteria = await renderSfc('screens/designer/AssistantCriteria.vue', { criteria: ['Giá cao bất thường'] })
  for (const text of ['AI vẫn đang tắt', 'Giá cao bất thường', 'nên đo thử', 'Bật AI với các tiêu chí này']) assert.ok(criteria.includes(text), text)
})
