// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
process.env.LLM_PROVIDER = 'ollama' // these tests mock the Ollama endpoint
import * as agent from '../agent.ts'

const fields = [
  { id: 'docType', name: 'Loại giấy', type: 'enum', writable: true, required: true, enumValues: [{ id: 'xe-buyt', name: 'Đi xe buýt' }] },
  { id: 'title', name: 'Mục đích', type: 'string', writable: true, required: true },
  { id: 'copies', name: 'Số bản', type: 'long', writable: true },
  { id: 'attachment', name: 'Tệp', type: 'string', writable: true },
  { id: 'initiator', name: 'Người gửi', type: 'string', writable: false },
]

function respond(t: TestContext, name: string, value: unknown) {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    choices: [{ message: { tool_calls: [{ function: { name, arguments: JSON.stringify(value) } }] } }],
  })))
}

test('draft keeps known fields only, without forcing unknown required answers', async (t) => {
  let sent: { tools: Array<{ function: { parameters: { required: string[] } } }> } | undefined
  t.mock.method(globalThis, 'fetch', async (_url: string | URL | Request, opts?: RequestInit) => {
    sent = JSON.parse(opts!.body as string)
    return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: {
      name: 'fill_form', arguments: JSON.stringify({ title: ' Đi xe buýt ', attachment: 'invented', initiator: 'other', extra: 'x' }),
    } }] } }] }))
  })
  assert.deepEqual(await agent.draftForm('Giấy xác nhận', fields, 'Đi xe buýt'), { title: 'Đi xe buýt' })
  assert.deepEqual(sent!.tools[0].function.parameters.required, [])
})

test('draft rejects a wrong tool instead of applying its arguments', async (t) => {
  respond(t, 'approve_request', { title: 'Đi xe buýt' })
  await assert.rejects(agent.draftForm('Giấy xác nhận', fields, 'Đi xe buýt'), { status: 422 })
})

test('draft rejects invalid model field types and enum values', async (t) => {
  for (const invalid of [{ docType: 'unknown' }, { title: { text: 'x' } }, { copies: 1.5 }, { copies: '2' }, { title: 'x'.repeat(2001) }]) {
    respond(t, 'fill_form', invalid)
    await assert.rejects(agent.draftForm('Giấy xác nhận', fields, 'Đi xe buýt'), { status: 422 })
    t.mock.restoreAll()
  }
})

test('malformed model JSON is a user-safe draft error', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ choices: [{ message: { tool_calls: [
    { function: { name: 'fill_form', arguments: '{broken' } },
  ] } }] })))
  await assert.rejects(agent.draftForm('Giấy xác nhận', fields, 'Đi xe buýt'), { status: 422 })
})

test('draft reports unavailable model without leaking transport errors', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('private upstream address') })
  await assert.rejects(agent.draftForm('Giấy xác nhận', fields, 'Đi xe buýt'), (e: Error & { status?: number }) => e.status === 503 && !e.message.includes('private'))
})

test('clarification returns an editable question based on supplied details', async (t) => {
  respond(t, 'suggest_clarification', { comment: ' Em xác nhận lại mục đích sử dụng giấy giúp phòng. ' })
  assert.deepEqual(await agent.suggestClarification([{ name: 'Mục đích', value: 'Vay vốn' }], 'Loại giấy không khớp'), {
    comment: 'Em xác nhận lại mục đích sử dụng giấy giúp phòng.',
  })
})

test('clarification follows the reviewer direction when one is given', async (t) => {
  const bodies: Array<{ messages: Array<{ content: string }> }> = []
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(init!.body as string))
    return new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: 'suggest_clarification', arguments: JSON.stringify({ comment: 'Bổ sung báo giá.' }) } }] } }] }))
  })
  await agent.suggestClarification([{ name: 'Nội dung', value: 'Mua máy in' }], '', { huong: 'thiếu báo giá' })
  const sent = bodies[0].messages.map((m) => m.content).join(' ')
  assert.match(sent, /thiếu báo giá/)
  assert.match(sent, /huong/)
})

test('clarification rejects empty, oversized, or wrong tool results', async (t) => {
  for (const [name, value] of [['suggest_clarification', { comment: '' }], ['suggest_clarification', { comment: 'x'.repeat(2001) }], ['approve', { comment: 'x' }]] as const) {
    respond(t, name, value)
    await assert.rejects(agent.suggestClarification([], ''), { status: 422 })
    t.mock.restoreAll()
  }
})

test('clarification reports model unavailability with a safe error', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('private error', { status: 503 }))
  await assert.rejects(agent.suggestClarification([], ''), { status: 503 })
})

const cases = [
  { id: 'r1', title: 'Đi xe buýt', note: 'Để vay vốn', comment: 'Làm rõ mục đích', ruleReasons: '', aiReview: 'Mục đích không khớp' },
  { id: 'r2', title: 'Vay vốn', note: '', comment: 'Làm rõ mục đích', ruleReasons: '', aiReview: '' },
]

test('obstacle groups deduplicate real evidence ids and preserve suggestions', async (t) => {
  respond(t, 'summarize_obstacles', { groups: [{ title: ' Mục đích chưa rõ ', requestIds: ['r1', 'r1', 'r2'], suggestion: ' Thêm ví dụ cho mục đích. ' }] })
  assert.deepEqual(await agent.summarizeObstacles(cases), { groups: [
    { title: 'Mục đích chưa rõ', requestIds: ['r1', 'r2'], suggestion: 'Thêm ví dụ cho mục đích.' },
  ] })
})

test('obstacle groups reject fabricated evidence and malformed groups', async (t) => {
  for (const group of [
    { title: 'x', requestIds: ['not-real'], suggestion: 'x' },
    { title: 'x', requestIds: [], suggestion: 'x' },
    { title: '', requestIds: ['r1'], suggestion: 'x' },
    { title: 'x', requestIds: ['r1'], suggestion: {} },
  ]) {
    respond(t, 'summarize_obstacles', { groups: [group] })
    await assert.rejects(agent.summarizeObstacles(cases), { status: 422 })
    t.mock.restoreAll()
  }
})

test('an empty set of obstacles returns immediately without a model call', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not call model') })
  assert.deepEqual(await agent.summarizeObstacles([]), { groups: [] })
})

test('a drafted date is a real day or is left for the person', async (t) => {
  const day = [{ id: 'tuNgay', name: 'Từ ngày', type: 'date', writable: true }] as Parameters<typeof agent.draftForm>[1]
  const drafted = async (tuNgay: string) => {
    let sent = ''
    t.mock.method(globalThis, 'fetch', async (_u: unknown, o: RequestInit) => { sent = String(o.body); return Response.json({ choices: [{ message: { tool_calls: [{ function: { name: 'fill_form', arguments: JSON.stringify({ tuNgay }) } }] } }] }) })
    const values = await agent.draftForm('Xin nghỉ', day, 'nghỉ từ mai')
    return { values, sent }
  }
  const { values, sent } = await drafted('2026-12-24')
  assert.deepEqual(values, { tuNgay: '2026-12-24' })
  assert.match(sent, /YYYY-MM-DD; hôm nay là \d{4}-\d\d-\d\d/)
  assert.deepEqual((await drafted('24/12/2026')).values, { tuNgay: '2026-12-24' })
  assert.deepEqual((await drafted('thứ hai tới')).values, {})
})
