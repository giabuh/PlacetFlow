// SPDX-License-Identifier: Apache-2.0
// For the assistant's questions on the local model: a small model sometimes writes its reply as text instead of calling
// the one tool asked for. Then it is asked once more with that tool's schema as the required reply format (Ollama
// constrains the output to it) and the JSON is read as the call. Kept out of llm.js, whose text is frozen with the
// builder's evaluation.
import { chat as llmChat, providerOf, modelOf } from './llm.js'

const TIMEOUT_MS = 60_000

export function withToolRetry(chat = llmChat, { fetch: post = fetch, env = process.env } = {}) {
  return async (messages, tools) => {
    const message = await chat(messages, tools)
    if (providerOf(env) !== 'ollama' || tools?.length !== 1 || message?.tool_calls?.length) return message
    const f = tools[0].function
    const res = await post(`${env.LLM_URL ?? 'http://ollama:11434/v1'}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelOf(env), temperature: 0.2, messages: [...messages, { role: 'user', content: `Trả lời chỉ bằng JSON đúng lược đồ của ${f.name}.` }],
        response_format: { type: 'json_schema', json_schema: { name: f.name, schema: f.parameters } } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
    const again = (await res.json()).choices?.[0]?.message
    return { role: 'assistant', content: '', tool_calls: [{ id: 'json-reply', type: 'function', function: { name: f.name, arguments: again?.content ?? '' } }] }
  }
}
