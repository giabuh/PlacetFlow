// SPDX-License-Identifier: Apache-2.0
// For single-tool calls on the local model: a small model sometimes writes its reply as text instead of calling
// the one tool asked for. Then it is asked once more with that tool's schema as the required reply format (Ollama
// constrains the output to it) and the JSON is read as the call. Kept out of llm.ts, whose text is frozen with the
// builder's evaluation.
import { chat as llmChat, providerOf, modelOf } from './llm.ts'
import type { ChatFn, ChatMessage, ChatOptions, ChatReply, ChatTool, ToolRetryOptions } from './types.ts'

const TIMEOUT_MS = 60_000

export function withToolRetry(chat: ChatFn = llmChat, { fetch: post, env = process.env, provider, model }: ToolRetryOptions = {}): ChatFn {
  return async (messages: ChatMessage[], tools?: ChatTool[], opts?: ChatOptions): Promise<ChatReply> => {
    const message = await chat(messages, tools, opts)
    const activeProvider = provider ?? providerOf(env)
    if (activeProvider !== 'ollama' || tools?.length !== 1 || message?.tool_calls?.length) return message
    const f = tools[0].function
    // Resolved per call so a wrapper built at import time still sees test mocks on globalThis.fetch.
    const res = await (post ?? globalThis.fetch)(`${env.LLM_URL ?? 'http://ollama:11434/v1'}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model ?? modelOf(env), temperature: 0.2, messages: [...messages, { role: 'user', content: `Trả lời chỉ bằng JSON đúng lược đồ của ${f.name}.` }],
        response_format: { type: 'json_schema', json_schema: { name: f.name, schema: f.parameters } } }),
      signal: AbortSignal.timeout(opts?.timeoutMs ?? TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
    const again = (await res.json() as { choices?: Array<{ message?: ChatReply }> }).choices?.[0]?.message
    // An empty retry keeps the prose reply so withFallback can detect no_tool_call.
    if (!String(again?.content ?? '').trim()) return message
    return { role: 'assistant', content: '', tool_calls: [{ id: 'json-reply', type: 'function', function: { name: f.name, arguments: again!.content! } }] }
  }
}
