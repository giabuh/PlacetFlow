// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
process.env.LLM_PROVIDER = 'ollama' // these tests mock the Ollama endpoint
import { draftForm, junkReason } from '../dien-giup.js'

const fields = [
  { id: 'docType', name: 'Loại giấy', type: 'enum', writable: true, required: true, enumValues: [{ id: 'vay-von', name: 'Vay vốn' }] },
  { id: 'title', name: 'Mục đích', type: 'string', writable: true, required: true },
  { id: 'copies', name: 'Số bản', type: 'long', writable: true },
  { id: 'attachment', name: 'Tệp', type: 'string', writable: true },
]
const SAY = 'Xin giấy xác nhận sinh viên để làm hồ sơ vay vốn'
const NAME = 'Giấy xác nhận sinh viên'

function respond(t, value, name = 'fill_form') {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    choices: [{ message: { tool_calls: [{ function: { name, arguments: JSON.stringify(value) } }] } }],
  })))
}

test('junk sentences are refused before the model', () => {
  for (const junk of ['', '   ', 'asdf', 'a b', 'hi', 'aaaaaaaaaa', 'aaaa aaaa aaaa', 'hahahahaha', 'ha ha ha ha ha', '😀😀😀😀😀😀😀😀', '!!!??? ### $$$',
    '12345 67890 123', 'https://example.com/abc', 'www.example.com', 'ten@example.com', 'xin chào!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!']) {
    assert.ok(junkReason(junk), `should refuse: ${junk}`)
  }
})

test('real sentences pass, with or without diacritics', () => {
  for (const real of [SAY, 'xin giay xac nhan sinh vien de lam ho so vay von', 'Giấy đi vệ sinh', 'Em cần giấy xác nhận 2 bản nộp ngân hàng',
    'xin xac nhan sv 3 ban', 'Mình muốn xin giấy tạm hoãn nghĩa vụ quân sự']) {
    assert.equal(junkReason(real), null, `should pass: ${real}`)
  }
})

test('the tool has a required phu_hop exit and the prompt names it', async (t) => {
  let sent
  t.mock.method(globalThis, 'fetch', async (_u, o) => {
    sent = JSON.parse(o.body)
    return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: 'fill_form', arguments: JSON.stringify({ phu_hop: true, title: 'vay vốn' }) } }] } }] }))
  })
  await draftForm(NAME, fields, SAY)
  const p = sent.tools[0].function.parameters
  assert.deepEqual(p.required, ['phu_hop'])
  assert.equal(p.properties.phu_hop.type, 'boolean')
  assert.ok(p.properties.ly_do && !p.properties.attachment)
  assert.match(sent.messages[0].content, /phu_hop=false/)
})

test('phu_hop=false is a 422 in the new words, with a short reason', async (t) => {
  respond(t, { phu_hop: false, ly_do: 'Không nói về giấy xác nhận' })
  await assert.rejects(draftForm(NAME, fields, 'Giấy đi vệ sinh'), (e) => e.status === 422 && /^Mô tả chưa khớp biểu mẫu "Giấy xác nhận sinh viên"/.test(e.message) && e.message.includes('Không nói về'))
})

test('a long reason is not shown', async (t) => {
  respond(t, { phu_hop: false, ly_do: 'x'.repeat(201) })
  await assert.rejects(draftForm(NAME, fields, 'Giấy đi vệ sinh'), (e) => e.status === 422 && !e.message.includes('xxx'))
})

test('a reply in words is the same 422, not "chưa hợp lệ"', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ choices: [{ message: { content: 'Xin lỗi, tôi không hiểu.' } }] })))
  await assert.rejects(draftForm(NAME, fields, 'Giấy đi vệ sinh'), (e) => e.status === 422 && e.message.startsWith('Mô tả chưa khớp biểu mẫu'))
})

test('free text not found in the sentence is dropped, the rest of the draft stays', async (t) => {
  respond(t, { phu_hop: true, title: 'Nộp học bổng Fulbright', docType: 'vay-von', copies: 2 })
  assert.deepEqual(await draftForm(NAME, fields, SAY), { docType: 'vay-von', copies: 2 })
})

test('accents do not matter when matching the sentence', async (t) => {
  respond(t, { phu_hop: true, title: 'Làm hồ sơ vay vốn' })
  assert.deepEqual(await draftForm(NAME, fields, 'xin giay xac nhan de lam ho so vay von'), { title: 'Làm hồ sơ vay vốn' })
})

test('a wrong enum is still a 422', async (t) => {
  respond(t, { phu_hop: true, docType: 'khac' })
  await assert.rejects(draftForm(NAME, fields, SAY), (e) => e.status === 422 && e.message.includes('Loại giấy'))
})

test('a wrong tool or an unreachable model keep the old errors', async (t) => {
  respond(t, { phu_hop: true }, 'approve_request')
  await assert.rejects(draftForm(NAME, fields, SAY), { status: 422 })
  t.mock.restoreAll()
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('private upstream address') })
  await assert.rejects(draftForm(NAME, fields, SAY), (e) => e.status === 503 && !e.message.includes('private'))
})
