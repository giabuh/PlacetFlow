// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import Anthropic from '@anthropic-ai/sdk'
import { providerOf, modelOf, providerNote, toClaudeRequest, fromClaudeResponse, claudeChat, ollamaChat } from '../llm.js'
import { toolArgs } from '../agent.js'

const TOOL = { type: 'function', function: {
  name: 'submit_note_review', description: 'Kết quả đọc ghi chú',
  parameters: { type: 'object', properties: { flag: { type: 'boolean' }, reason: { type: 'string' } }, required: ['flag', 'reason'] },
} }
const MESSAGES = [{ role: 'system', content: 'Quy tắc' }, { role: 'user', content: 'Ghi chú: đi xe buýt' }]

// A Messages API answer as the SDK returns it: thinking first, then the tool call.
const ANSWER = {
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'tool_use', stop_details: null,
  content: [
    { type: 'thinking', thinking: '', signature: 'sig' },
    { type: 'text', text: 'Đã đọc.' },
    { type: 'tool_use', id: 'toolu_1', name: 'submit_note_review', input: { flag: false, reason: 'Ghi chú bình thường' } },
  ],
  usage: { input_tokens: 10, output_tokens: 5 },
}

// A real SDK client whose fetch records the request and answers with `answer`.
function recordingClient(answer = ANSWER) {
  const seen = []
  const client = new Anthropic({
    apiKey: 'test-key', maxRetries: 0,
    fetch: async (url, init) => {
      seen.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) })
      return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  return { client, seen }
}

test('the local model is the default; Claude is opt-in and anything else is refused', () => {
  assert.equal(providerOf({}), 'ollama')
  assert.equal(providerOf({ LLM_PROVIDER: 'ollama' }), 'ollama')
  assert.equal(providerOf({ LLM_PROVIDER: 'anthropic' }), 'anthropic')
  assert.throws(() => providerOf({ LLM_PROVIDER: 'openai' }), /LLM_PROVIDER/)
})

test('a key without LLM_PROVIDER is noted, not silently used', () => {
  assert.equal(providerNote({ ANTHROPIC_API_KEY: 'k' }), 'ANTHROPIC_API_KEY is set but LLM_PROVIDER is not: the local model is used. Set LLM_PROVIDER=anthropic to use Claude.')
  assert.equal(providerNote({ ANTHROPIC_API_KEY: 'k', LLM_PROVIDER: 'anthropic' }), null)
  assert.equal(providerNote({}), null)
})

test('the model named for a run is the one that answers: the provider decides which setting counts', () => {
  assert.equal(modelOf({ LLM_PROVIDER: 'ollama' }), 'qwen3:4b-instruct')
  assert.equal(modelOf({ LLM_PROVIDER: 'ollama', LLM_MODEL: 'x' }), 'x')
  assert.equal(modelOf({}), 'qwen3:4b-instruct')
  assert.equal(modelOf({ LLM_PROVIDER: 'anthropic' }), 'claude-haiku-5-5')
  assert.equal(modelOf({ LLM_PROVIDER: 'anthropic', ANTHROPIC_MODEL: 'claude-opus-5-5', LLM_MODEL: 'x' }), 'claude-opus-5-5')
})

test('a chat request becomes a Messages request: system on top, tools with input_schema, no forced tool choice', () => {
  const req = toClaudeRequest(MESSAGES, [TOOL])
  assert.equal(req.system, 'Quy tắc')
  assert.deepEqual(req.messages, [{ role: 'user', content: 'Ghi chú: đi xe buýt' }])
  assert.deepEqual(req.tools, [{ name: 'submit_note_review', description: 'Kết quả đọc ghi chú', input_schema: TOOL.function.parameters }])
  assert.equal(req.tool_choice, undefined)
})

test('a Messages answer reads like a chat answer, so every caller keeps working unchanged', () => {
  const msg = fromClaudeResponse(ANSWER)
  assert.equal(msg.content, 'Đã đọc.')
  assert.deepEqual(toolArgs(msg, 'submit_note_review'), { flag: false, reason: 'Ghi chú bình thường' })
})

test('a declined request is an error, so the step falls back to "AI không khả dụng"', () => {
  const refused = { ...ANSWER, stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber' }, content: [] }
  assert.throws(() => fromClaudeResponse(refused), /refus/i)
  const silent = { ...ANSWER, content: [{ type: 'text', text: 'Không gọi công cụ' }] }
  assert.throws(() => toolArgs(fromClaudeResponse(silent), 'submit_note_review'), /Invalid AI tool call/)
})

test('Claude Opus 5.5 when named: the key in the header, effort set, default fallback opted in, no temperature', async () => {
  const { client, seen } = recordingClient()
  const msg = await claudeChat(MESSAGES, [TOOL], { client, model: 'claude-opus-5-5' })
  assert.deepEqual(toolArgs(msg, 'submit_note_review'), { flag: false, reason: 'Ghi chú bình thường' })
  assert.equal(seen.length, 1)
  assert.match(seen[0].url, /\/v1\/messages/)
  // The SDK picks the header (this release sends Authorization: Bearer); the key must be on the request either way.
  assert.ok([seen[0].headers.get('x-api-key'), seen[0].headers.get('authorization')].some((v) => v?.includes('test-key')))
  assert.match(seen[0].headers.get('anthropic-beta'), /server-side-fallback-2026-07-01/)
  const body = seen[0].body
  assert.equal(body.model, 'claude-opus-5-5')
  assert.equal(body.fallbacks, 'default')
  assert.deepEqual(body.output_config, { effort: 'low' })
  assert.equal(body.system, 'Quy tắc')
  assert.equal(body.tools[0].name, 'submit_note_review')
  assert.equal(body.temperature, undefined)
  assert.equal(body.betas, undefined)
})

test('a model without server-side fallback gets no fallback parameter; model and effort come from the settings', async () => {
  const { client, seen } = recordingClient({ ...ANSWER, model: 'claude-haiku-5-5' })
  await claudeChat(MESSAGES, [TOOL], { client, model: 'claude-haiku-5-5', effort: 'medium' })
  const body = seen[0].body
  assert.equal(body.model, 'claude-haiku-5-5')
  assert.equal(body.fallbacks, undefined)
  assert.equal(seen[0].headers.get('anthropic-beta'), null)
  assert.deepEqual(body.output_config, { effort: 'medium' })
})

test('the local model writing text instead of the one tool asked for is asked once more with its schema as the reply format', async () => {
  const TOOL = { type: 'function', function: { name: 'tra_loi', parameters: { type: 'object', properties: { cau_tra_loi: { type: 'string' } } } } }
  const sent = []
  const replies = [{ role: 'assistant', content: 'Phòng Marketing đã chi 5 đ.' }, { role: 'assistant', content: '{"cau_tra_loi":"Đã chi 5 đ."}' }]
  const fetch = async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ choices: [{ message: replies[sent.length - 1] }] }) } }
  const m = await ollamaChat([{ role: 'user', content: 'q' }], [TOOL], { fetch })
  assert.deepEqual(toolArgs(m, 'tra_loi'), { cau_tra_loi: 'Đã chi 5 đ.' })
  assert.equal(sent.length, 2)
  assert.deepEqual(sent[1].response_format.json_schema.schema, TOOL.function.parameters)
  assert.equal(sent[1].tools, undefined)

  const once = []
  const call = { role: 'assistant', content: '', tool_calls: [{ function: { name: 'tra_loi', arguments: '{}' } }] }
  await ollamaChat([{ role: 'user', content: 'q' }], [TOOL], { fetch: async (_u, init) => { once.push(init); return { ok: true, json: async () => ({ choices: [{ message: call }] }) } } })
  assert.equal(once.length, 1)
  const plain = []
  await ollamaChat([{ role: 'user', content: 'q' }], undefined, { fetch: async (_u, init) => { plain.push(init); return { ok: true, json: async () => ({ choices: [{ message: { content: 'x' } }] }) } } })
  assert.equal(plain.length, 1)
})
