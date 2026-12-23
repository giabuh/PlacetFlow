// SPDX-License-Identifier: Apache-2.0
// Life without a model: LLM_PROVIDER=off answers at once, and a service that cannot be reached is not waited for again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aiState, createChat, lookForModel, modelOf, ollamaChat, providerNote, providerOf, webConfigOf } from '../llm.ts'
import { createAgent } from '../agent.ts'
import { forget } from '../reach.ts'
import type { ChatMessage } from '../types.ts'

const ASK: ChatMessage[] = [{ role: 'user', content: 'Xin chào' }]
const URL_ = 'http://ollama:11434/v1'
const noHost = () => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('getaddrinfo ENOTFOUND ollama'), { code: 'ENOTFOUND' }) })
const answer = () => new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Chào bạn' } }] }), { status: 200 })

test('off is a provider of its own: no model, no note, and every call fails without a request', async () => {
  const env = { LLM_PROVIDER: 'off', LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }
  let calls = 0
  const fetchFn = (async () => { calls++; return answer() }) as typeof fetch
  assert.equal(providerOf(env), 'off')
  assert.equal(modelOf(env), '')
  assert.equal(providerNote({ LLM_PROVIDER: 'off' }), null)
  await assert.rejects(createChat({ env, fetch: fetchFn })(ASK), /LLM_PROVIDER=off/)
  await assert.rejects(createAgent({ env, fetch: fetchFn }).draftForm('Mua sắm', [{ id: 'title', name: 'Tiêu đề', type: 'string', writable: true }], 'mua giấy'),
    (e: Error & { status?: number }) => e.status === 503)
  assert.equal(calls, 0)
  assert.equal(webConfigOf(env).provider, 'off', 'the web assistant follows')
  assert.equal(webConfigOf({ ...env, WEB_ASSISTANT_LLM_PROVIDER: 'anthropic' }).provider, 'anthropic', 'unless it has a model of its own')
})

test('a service that cannot be reached is asked once; it is used again when it answers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.after(forget)
  let up = false
  const seen: string[] = []
  const fetchFn = (async (url: string) => { seen.push(url); if (!up) throw noHost(); return url === URL_ ? new Response('', { status: 404 }) : answer() }) as unknown as typeof fetch
  await assert.rejects(ollamaChat(ASK, [], { env: {}, fetch: fetchFn }), /fetch failed/)
  assert.deepEqual(aiState({}), { forms: false, assistant: false })
  await assert.rejects(ollamaChat(ASK, [], { env: {}, fetch: fetchFn }), /could not be reached/)
  assert.equal(seen.length, 1, 'the second call sent nothing')

  const settle = () => new Promise((r) => setImmediate(r))
  t.mock.timers.tick(15_000)
  await settle()
  assert.deepEqual(aiState({}), { forms: false, assistant: false }, 'still away')
  up = true
  t.mock.timers.tick(15_000)
  await settle()
  assert.deepEqual(aiState({}), { forms: true, assistant: true })
  assert.equal((await ollamaChat(ASK, [], { env: {}, fetch: fetchFn })).content, 'Chào bạn')
})

test('a slow or failing answer comes from a service that is there: the next call is sent', async (t) => {
  t.after(forget)
  const errors = [new DOMException('The operation was aborted due to timeout', 'TimeoutError'), new Error('LLM HTTP 500'), new TypeError('fetch failed')]
  for (const e of errors) {
    await assert.rejects(ollamaChat(ASK, [], { env: {}, fetch: (async () => { throw e }) as typeof fetch }))
    assert.equal(aiState({}).forms, true)
  }
})

test('the state the web reads: a provider without its key cannot help, a fallback can', async (t) => {
  t.after(forget)
  assert.deepEqual(aiState({ LLM_PROVIDER: 'off' }), { forms: false, assistant: false })
  assert.deepEqual(aiState({ LLM_PROVIDER: 'off', WEB_ASSISTANT_LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k' }), { forms: false, assistant: true })
  assert.deepEqual(aiState({ LLM_PROVIDER: 'anthropic' }), { forms: false, assistant: false })
  assert.equal(aiState({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'k' }).forms, false)
  assert.equal(aiState({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'k', OPENAI_MODEL: 'm' }).forms, true)
  t.mock.method(globalThis, 'fetch', async () => { throw noHost() })
  await lookForModel({})
  assert.equal(aiState({}).forms, false, 'known at startup, before anybody asks')
  assert.equal(aiState({ LLM_FALLBACK: 'anthropic', ANTHROPIC_API_KEY: 'k' }).forms, true)
})
