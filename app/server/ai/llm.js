// SPDX-License-Identifier: Apache-2.0
// The one place the BFF talks to a language model. Callers send chat-style messages and tools and read back a
// chat-style message ({ content, tool_calls }), whichever provider answers:
// - "ollama" (default): the local model in Docker (qwen3:4b-instruct), started by the `ollama` compose profile;
//   nothing leaves the server, no key. Without the container the AI features report "not available";
// - "anthropic": opt-in with LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY: Claude Haiku 5.5 through the Messages API.
//   The prompts, and the department data the screening step reads, are sent to Anthropic.
// - "openai": opt-in with LLM_PROVIDER=openai, OPENAI_API_KEY and OPENAI_MODEL: any OpenAI-compatible service
//   (OpenAI, Gemini's OpenAI endpoint, OpenRouter, Groq...) at OPENAI_BASE_URL. The same data leaves the server.
import Anthropic from '@anthropic-ai/sdk'

const PROVIDERS = ['ollama', 'anthropic', 'openai']
const TIMEOUT_MS = 60_000

export function providerOf(env = process.env) {
  const name = env.LLM_PROVIDER || 'ollama'
  if (!PROVIDERS.includes(name)) throw new Error(`LLM_PROVIDER must be one of ${PROVIDERS.join(', ')}; got "${name}"`)
  return name
}

// Opt-in fallback when the local model fails one call: active only on ollama with a key.
export function fallbackOf(env = process.env) {
  const name = env.LLM_FALLBACK || ''
  if (!name) return null
  if (name !== 'anthropic') throw new Error(`LLM_FALLBACK must be "anthropic" or unset; got "${name}"`)
  return providerOf(env) === 'ollama' && Boolean(env.ANTHROPIC_API_KEY) ? 'anthropic' : null
}

// A key alone does not switch provider, and LLM_FALLBACK without a key stays local: say so once at startup.
export function providerNote(env = process.env) {
  if (env.LLM_FALLBACK === 'anthropic' && !env.ANTHROPIC_API_KEY) {
    return 'LLM_FALLBACK=anthropic is set without ANTHROPIC_API_KEY: external fallback is off and only the local model is used.'
  }
  if (env.LLM_PROVIDER === 'openai' && (!env.OPENAI_API_KEY || !env.OPENAI_MODEL)) {
    return 'LLM_PROVIDER=openai needs OPENAI_API_KEY and OPENAI_MODEL: the AI features report "not available" until both are set.'
  }
  if (env.ANTHROPIC_API_KEY && !env.LLM_PROVIDER && env.LLM_FALLBACK !== 'anthropic') {
    return 'ANTHROPIC_API_KEY is set but LLM_PROVIDER is not: the local model is used. Set LLM_PROVIDER=anthropic to use Claude.'
  }
  return null
}

// The model each provider uses unless .env names one; the eval result is labelled with the same answer.
const localModel = (env) => env.LLM_MODEL ?? 'qwen3:4b-instruct'
const claudeModel = (env) => env.ANTHROPIC_MODEL || 'claude-haiku-5-5'
const openaiUrl = (env) => (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
export const modelOf = (env = process.env) => ({ anthropic: claudeModel, openai: (e) => e.OPENAI_MODEL || '' })[providerOf(env)]?.(env) ?? localModel(env)
// What claudeChat sends as effort unless a caller names one; the eval records and checks the same answer.
export const effortOf = (env = process.env) => env.ANTHROPIC_EFFORT || 'low'

// --- ollama: an OpenAI-compatible /chat/completions endpoint (Ollama, vLLM). ---
async function ollamaChat(messages, tools, { timeoutMs = TIMEOUT_MS } = {}) {
  const url = process.env.LLM_URL ?? 'http://ollama:11434/v1'
  const res = await fetch(`${url}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: localModel(process.env), messages, tools, temperature: 0.2 }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
  return (await res.json()).choices[0].message
}

// --- openai: the same /chat/completions shape on a hosted service, with a bearer key. No temperature (some
// reasoning models accept only their default) and no empty tools list (OpenAI rejects one).
export async function openaiChat(messages, tools, { timeoutMs = TIMEOUT_MS, env = process.env } = {}) {
  if (!env.OPENAI_API_KEY || !env.OPENAI_MODEL) throw new Error('LLM_PROVIDER=openai needs OPENAI_API_KEY and OPENAI_MODEL')
  const res = await fetch(`${openaiUrl(env)}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: env.OPENAI_MODEL, messages, ...(tools?.length && { tools }) }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
  return (await res.json()).choices[0].message
}

// --- anthropic: the Messages API through the official SDK. ---
// Models that take server-side `fallbacks: "default"`: a request their safety classifiers decline is re-run on the
// model Anthropic recommends for that category instead of coming back as a refusal.
const SERVER_FALLBACK = new Set(['claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'])

// Chat messages and function tools -> Messages API fields. The tool is not forced (Claude Opus 5.5 rejects a forced
// tool_choice); every prompt already asks for exactly one call and toolArgs() refuses anything else.
export function toClaudeRequest(messages, tools = []) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  return {
    ...(system && { system }),
    messages: messages.filter((m) => m.role !== 'system').map(({ role, content }) => ({ role, content })),
    tools: tools.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: f.parameters })),
  }
}

// A Messages API answer -> a chat message. Thinking and fallback blocks are skipped; a decline is an error, so the
// caller takes its "AI không khả dụng" path.
export function fromClaudeResponse(response) {
  if (response.stop_reason === 'refusal') {
    throw Object.assign(new Error(`Claude refused the request (${response.stop_details?.category ?? 'no category'})`), { name: 'ClaudeRefusal' })
  }
  const blocks = response.content ?? []
  return {
    role: 'assistant',
    content: blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n'),
    tool_calls: blocks.filter((b) => b.type === 'tool_use')
      .map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: b.input } })),
  }
}

// One retry for a dropped connection or an overloaded API; both tries end well inside the 2-minute timer the BPMN
// sets on the screening step, after which the request goes to people without an AI result.
let shared = null
const sharedClient = () => (shared ??= new Anthropic({ timeout: 45_000, maxRetries: 1 }))

export async function claudeChat(messages, tools, {
  client = sharedClient(),
  model = claudeModel(process.env),
  // These are short, structured calls (fill a form, read a note); raise to medium/high in .env for more depth.
  effort = effortOf(process.env),
} = {}) {
  const fallback = SERVER_FALLBACK.has(model)
  const response = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    ...toClaudeRequest(messages, tools),
    output_config: { effort },
    ...(fallback && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
  })
  return fromClaudeResponse(response)
}

let noted = false
export function chat(messages, tools, opts) {
  if (!noted) {
    noted = true
    const note = providerNote()
    if (note) console.warn(note)
  }
  const provider = providerOf()
  if (provider === 'anthropic') return claudeChat(messages, tools)
  return provider === 'openai' ? openaiChat(messages, tools, opts) : ollamaChat(messages, tools, opts)
}
