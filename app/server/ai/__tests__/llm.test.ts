// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import Anthropic from '@anthropic-ai/sdk'
import {
  providerOf, fallbackOf, modelOf, providerNote, toClaudeRequest, fromClaudeResponse, claudeChat, openaiChat,
  webProviderOf, webModelOf, webEffortOf, webFallbackOf, webConfigOf, createChat,
} from '../llm.ts'
import { toolArgs } from '../agent.ts'
import type { ChatFn, ChatMessage, ChatTool, ClaudeResponseLike } from '../types.ts'

const TOOL: ChatTool = { type: 'function', function: {
  name: 'submit_note_review', description: 'Kết quả đọc ghi chú',
  parameters: { type: 'object', properties: { flag: { type: 'boolean' }, reason: { type: 'string' } }, required: ['flag', 'reason'] },
} }
const MESSAGES: ChatMessage[] = [{ role: 'system', content: 'Quy tắc' }, { role: 'user', content: 'Ghi chú: đi xe buýt' }]

// A Messages API answer as the SDK returns it: thinking first, then the tool call.
const ANSWER: ClaudeResponseLike & Record<string, unknown> = {
  id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'tool_use', stop_details: null,
  content: [
    { type: 'thinking', thinking: '', signature: 'sig' },
    { type: 'text', text: 'Đã đọc.' },
    { type: 'tool_use', id: 'toolu_1', name: 'submit_note_review', input: { flag: false, reason: 'Ghi chú bình thường' } },
  ],
  usage: { input_tokens: 10, output_tokens: 5 },
}

// A real SDK client whose fetch records the request and answers with `answer`.
function recordingClient(answer: Record<string, unknown> = ANSWER) {
  const seen: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = []
  const client = new Anthropic({
    apiKey: 'test-key', maxRetries: 0,
    fetch: async (url, init) => {
      seen.push({ url: String(url), headers: new Headers(init!.headers), body: JSON.parse(init!.body as string) })
      return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } })
    },
  })
  return { client, seen }
}

test('the local model is the default; Claude and OpenAI-compatible services are opt-in and anything else is refused', () => {
  assert.equal(providerOf({}), 'ollama')
  assert.equal(providerOf({ LLM_PROVIDER: 'ollama' }), 'ollama')
  assert.equal(providerOf({ LLM_PROVIDER: 'anthropic' }), 'anthropic')
  assert.equal(providerOf({ LLM_PROVIDER: 'openai' }), 'openai')
  assert.throws(() => providerOf({ LLM_PROVIDER: 'gemini' }), /LLM_PROVIDER/)
})

test('openai: model from OPENAI_MODEL only, and a missing key or model is noted at startup', () => {
  assert.equal(modelOf({ LLM_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-x', LLM_MODEL: 'qwen' }), 'gpt-x')
  assert.equal(modelOf({ LLM_PROVIDER: 'openai' }), '')
  assert.match(providerNote({ LLM_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-x' })!, /OPENAI_API_KEY and OPENAI_MODEL/)
  assert.match(providerNote({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'k' })!, /OPENAI_API_KEY and OPENAI_MODEL/)
  assert.equal(providerNote({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'k', OPENAI_MODEL: 'gpt-x' }), null)
  assert.equal(fallbackOf({ LLM_PROVIDER: 'openai', LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }), null)
})

test('openai: bearer key, base URL without trailing slash, no temperature, no empty tools; the answer reads as a chat message', async (t) => {
  const seen: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = []
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(init!.body as string) })
    return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null,
      tool_calls: [{ id: 'c1', type: 'function', function: { name: 'submit_note_review', arguments: '{"flag":false,"reason":"ổn"}' } }] } }] }), { status: 200 })
  })
  const env = { OPENAI_API_KEY: 'sk-test', OPENAI_MODEL: 'gemini-x', OPENAI_BASE_URL: 'https://example.test/v1beta/openai/' }
  const msg = await openaiChat(MESSAGES, [TOOL], { env })
  assert.equal(seen[0].url, 'https://example.test/v1beta/openai/chat/completions')
  assert.equal(seen[0].headers.Authorization, 'Bearer sk-test')
  assert.deepEqual(seen[0].body, { model: 'gemini-x', messages: MESSAGES, tools: [TOOL] })
  assert.deepEqual(toolArgs(msg, 'submit_note_review'), { flag: false, reason: 'ổn' })
  await openaiChat(MESSAGES, [], { env: { OPENAI_API_KEY: 'k', OPENAI_MODEL: 'm' } })
  assert.equal(seen[1].url, 'https://api.openai.com/v1/chat/completions')
  assert.equal('tools' in seen[1].body, false)
})

test('openai: a missing key or model, or an HTTP error, is an error so the step reports "AI không khả dụng"', async (t) => {
  await assert.rejects(openaiChat(MESSAGES, [TOOL], { env: { OPENAI_MODEL: 'm' } }), /OPENAI_API_KEY/)
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 401 }))
  await assert.rejects(openaiChat(MESSAGES, [TOOL], { env: { OPENAI_API_KEY: 'k', OPENAI_MODEL: 'm' } }), /LLM HTTP 401/)
})

test('a key without LLM_PROVIDER is noted, not silently used; LLM_FALLBACK needs ollama and a key', () => {
  assert.equal(providerNote({ ANTHROPIC_API_KEY: 'k' }), 'ANTHROPIC_API_KEY is set but LLM_PROVIDER is not: the local model is used. Set LLM_PROVIDER=anthropic to use Claude.')
  assert.equal(providerNote({ ANTHROPIC_API_KEY: 'k', LLM_PROVIDER: 'anthropic' }), null)
  assert.equal(providerNote({ ANTHROPIC_API_KEY: 'k', LLM_FALLBACK: 'anthropic' }), null)
  assert.match(providerNote({ LLM_FALLBACK: 'anthropic' })!, /LLM_FALLBACK.*ANTHROPIC_API_KEY/)
  assert.equal(providerNote({}), null)
  assert.equal(fallbackOf({}), null)
  assert.equal(fallbackOf({ LLM_FALLBACK: 'anthropic' }), null)
  assert.equal(fallbackOf({ LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }), 'anthropic')
  assert.equal(fallbackOf({ LLM_PROVIDER: 'ollama', LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }), 'anthropic')
  assert.equal(fallbackOf({ LLM_PROVIDER: 'anthropic', LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }), null)
  assert.throws(() => fallbackOf({ LLM_FALLBACK: 'openai' }), /LLM_FALLBACK/)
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
  assert.equal((req as Record<string, unknown>).tool_choice, undefined)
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
  assert.match(seen[0].headers.get('anthropic-beta')!, /server-side-fallback-2026-07-01/)
  const body = seen[0].body
  assert.equal(body.model, 'claude-opus-5-5')
  assert.equal(body.fallbacks, 'default')
  assert.deepEqual(body.output_config, { effort: 'low' })
  assert.equal(body.system, 'Quy tắc')
  assert.equal((body.tools as Array<{ name: string }>)[0].name, 'submit_note_review')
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

test('web assistant provider/model/effort inherit system config when unset and override independently when set', () => {
  // Empty / unset -> inherits system config
  assert.deepEqual(webConfigOf({}), { provider: 'ollama', model: 'qwen3:4b-instruct', effort: 'low', fallback: null, inherited: true })
  assert.deepEqual(webConfigOf({ LLM_PROVIDER: 'anthropic', ANTHROPIC_MODEL: 'claude-opus-5-5', ANTHROPIC_EFFORT: 'medium' }),
    { provider: 'anthropic', model: 'claude-opus-5-5', effort: 'medium', fallback: null, inherited: true })
  assert.deepEqual(webConfigOf({ LLM_PROVIDER: 'ollama', LLM_MODEL: 'custom-local', LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }),
    { provider: 'ollama', model: 'custom-local', effort: 'low', fallback: 'anthropic', inherited: true })

  // Dedicated web Haiku while system stays on Ollama
  const hybrid = { LLM_PROVIDER: 'ollama', LLM_MODEL: 'qwen3:4b-instruct', WEB_ASSISTANT_LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' }
  assert.equal(providerOf(hybrid), 'ollama')
  assert.equal(webProviderOf(hybrid), 'anthropic')
  assert.equal(webModelOf(hybrid), 'claude-haiku-5-5')
  assert.equal(webEffortOf(hybrid), 'low')
  assert.equal(webFallbackOf(hybrid), null)
  assert.equal(webConfigOf(hybrid).inherited, false)
  assert.equal(providerNote(hybrid), null, 'key used by WEB_ASSISTANT_LLM_PROVIDER does not trigger unused-key warning')

  // Custom web model & effort
  const custom = { ...hybrid, WEB_ASSISTANT_LLM_MODEL: 'claude-haiku-5-5', WEB_ASSISTANT_ANTHROPIC_EFFORT: 'medium' }
  assert.equal(webModelOf(custom), 'claude-haiku-5-5')
  assert.equal(webEffortOf(custom), 'medium')

  // Missing key note when web assistant is set to anthropic without key
  assert.match(providerNote({ WEB_ASSISTANT_LLM_PROVIDER: 'anthropic' })!, /WEB_ASSISTANT_LLM_PROVIDER=anthropic.*ANTHROPIC_API_KEY/)

  // Inherits openai system config when unset
  assert.deepEqual(webConfigOf({ LLM_PROVIDER: 'openai', OPENAI_MODEL: 'gpt-x', OPENAI_API_KEY: 'k' }),
    { provider: 'openai', model: 'gpt-x', effort: 'low', fallback: null, inherited: true })

  // Invalid web provider rejected
  assert.throws(() => webProviderOf({ WEB_ASSISTANT_LLM_PROVIDER: 'gemini' }), /WEB_ASSISTANT_LLM_PROVIDER/)
})

test('claudeChat fails fast without network call when ANTHROPIC_API_KEY is missing, and createChat routes by configured provider', async () => {
  await assert.rejects(
    claudeChat(MESSAGES, [TOOL], { env: {} }),
    (err: Error) => err.name === 'MissingAnthropicKey' && /ANTHROPIC_API_KEY/.test(err.message),
  )

  const seen: Array<Array<string | undefined>> = []
  const fakeOllama: ChatFn = async (_m, _t, opts) => { seen.push(['ollama', opts!.model]); return { role: 'assistant', content: 'from-ollama' } }
  const fakeClaude: ChatFn = async (_m, _t, opts) => { seen.push(['anthropic', opts!.model, opts!.effort]); return { role: 'assistant', content: 'from-claude' } }
  const sysChat = createChat({ env: { LLM_PROVIDER: 'ollama', LLM_MODEL: 'qwen3:4b-instruct' }, ollama: fakeOllama, claude: fakeClaude })
  const webChat = createChat({
    env: { LLM_PROVIDER: 'ollama', WEB_ASSISTANT_LLM_PROVIDER: 'anthropic', WEB_ASSISTANT_LLM_MODEL: 'claude-haiku-5-5', WEB_ASSISTANT_ANTHROPIC_EFFORT: 'low', ANTHROPIC_API_KEY: 'k' },
    provider: 'anthropic', model: 'claude-haiku-5-5', effort: 'low', ollama: fakeOllama, claude: fakeClaude,
  })
  assert.equal((await sysChat(MESSAGES, [])).content, 'from-ollama')
  assert.equal((await webChat(MESSAGES, [])).content, 'from-claude')
  assert.deepEqual(seen, [['ollama', 'qwen3:4b-instruct'], ['anthropic', 'claude-haiku-5-5', 'low']])
})
