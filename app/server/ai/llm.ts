// SPDX-License-Identifier: Apache-2.0
// The one place the BFF talks to a language model. Callers send chat-style messages and tools and read back a
// chat-style message ({ content, tool_calls }), whichever provider answers:
// - "off": no model. Every call fails at once, nothing waits, and the web offers nothing that needs one. A new installation
//   starts here (scripts/init-env.sh);
// - "ollama" (default): the local model in Docker (qwen3:4b-instruct), started by the `ollama` compose profile;
//   nothing leaves the server, no key. Without the container the AI features report "not available";
// - "anthropic": opt-in with LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY: Claude Haiku 5.5 through the Messages API.
//   The prompts, and the department data the screening step reads, are sent to Anthropic.
// - "openai": opt-in with LLM_PROVIDER=openai, OPENAI_API_KEY and OPENAI_MODEL: any OpenAI-compatible service
//   (OpenAI, Gemini's OpenAI endpoint, OpenRouter, Groq...) at OPENAI_BASE_URL. The same data leaves the server.
import Anthropic from '@anthropic-ai/sdk'
import type {
  ChatFn,
  ChatMessage,
  ChatOptions,
  ChatReply,
  ChatTool,
  ClaudeRequest,
  ClaudeResponseLike,
  AiState,
  CreateChatOptions,
  LlmEnv,
  LlmFallback,
  LlmProvider,
  WebConfig,
} from './types.ts'
import { checkNow, isDown, reaching } from './reach.ts'

const PROVIDERS: readonly LlmProvider[] = ['ollama', 'anthropic', 'openai', 'off']
const TIMEOUT_MS = 60_000
const off = (): Promise<ChatReply> => Promise.reject(new Error('no model: LLM_PROVIDER=off'))

export function providerOf(env: LlmEnv = process.env): LlmProvider {
  const name = env.LLM_PROVIDER || 'ollama'
  if (!PROVIDERS.includes(name as LlmProvider)) throw new Error(`LLM_PROVIDER must be one of ${PROVIDERS.join(', ')}; got "${name}"`)
  return name as LlmProvider
}

// Opt-in fallback when the local model fails one call: active only on ollama with a key.
export function fallbackOf(env: LlmEnv = process.env): LlmFallback {
  const name = env.LLM_FALLBACK || ''
  if (!name) return null
  if (name !== 'anthropic') throw new Error(`LLM_FALLBACK must be "anthropic" or unset; got "${name}"`)
  return providerOf(env) === 'ollama' && Boolean(env.ANTHROPIC_API_KEY) ? 'anthropic' : null
}

// A key alone does not switch provider, and LLM_FALLBACK without a key stays local: say so once at startup.
export function providerNote(env: LlmEnv = process.env): string | null {
  if (String(env.WEB_ASSISTANT_LLM_PROVIDER ?? '').trim() === 'anthropic' && !String(env.ANTHROPIC_API_KEY ?? '').trim()) {
    return 'WEB_ASSISTANT_LLM_PROVIDER=anthropic is set without ANTHROPIC_API_KEY: web assistant AI calls will fail until ANTHROPIC_API_KEY is configured.'
  }
  if (String(env.WEB_ASSISTANT_LLM_PROVIDER ?? '').trim() === 'openai' && (!String(env.OPENAI_API_KEY ?? '').trim() || !String(env.WEB_ASSISTANT_LLM_MODEL || env.OPENAI_MODEL || '').trim())) {
    return 'WEB_ASSISTANT_LLM_PROVIDER=openai needs OPENAI_API_KEY and WEB_ASSISTANT_LLM_MODEL or OPENAI_MODEL: web assistant AI calls will fail until both are set.'
  }
  if (env.LLM_FALLBACK === 'anthropic' && !env.ANTHROPIC_API_KEY) {
    return 'LLM_FALLBACK=anthropic is set without ANTHROPIC_API_KEY: external fallback is off and only the local model is used.'
  }
  if (env.LLM_PROVIDER === 'openai' && (!env.OPENAI_API_KEY || !env.OPENAI_MODEL)) {
    return 'LLM_PROVIDER=openai needs OPENAI_API_KEY and OPENAI_MODEL: the AI features report "not available" until both are set.'
  }
  if (env.ANTHROPIC_API_KEY && !env.LLM_PROVIDER && env.LLM_FALLBACK !== 'anthropic' && String(env.WEB_ASSISTANT_LLM_PROVIDER ?? '').trim() !== 'anthropic') {
    return 'ANTHROPIC_API_KEY is set but LLM_PROVIDER is not: the local model is used. Set LLM_PROVIDER=anthropic to use Claude.'
  }
  return null
}

// The model each provider uses unless .env names one; the eval result is labelled with the same answer.
const localModel = (env: LlmEnv): string => env.LLM_MODEL ?? 'qwen3:4b-instruct'
const claudeModel = (env: LlmEnv): string => env.ANTHROPIC_MODEL || 'claude-haiku-5-5'
const openaiUrl = (env: LlmEnv): string => (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
const localUrl = (env: LlmEnv): string => env.LLM_URL ?? 'http://ollama:11434/v1'
export const modelOf = (env: LlmEnv = process.env): string => ({ anthropic: claudeModel, openai: (e: LlmEnv) => e.OPENAI_MODEL || '', off: () => '' })[providerOf(env) as 'anthropic' | 'openai' | 'off']?.(env) ?? localModel(env)
// What claudeChat sends as effort unless a caller names one; the eval records and checks the same answer.
export const effortOf = (env: LlmEnv = process.env): string => env.ANTHROPIC_EFFORT || 'low'

// Dedicated web-assistant provider/model/effort overrides. Empty/unset inherits the system configuration above so
// Mattermost, screening, builder and page narrators remain on LLM_PROVIDER while only the web assistant can opt into Claude.
export function webProviderOf(env: LlmEnv = process.env): LlmProvider {
  const name = String(env.WEB_ASSISTANT_LLM_PROVIDER ?? '').trim()
  if (!name) return providerOf(env)
  if (!PROVIDERS.includes(name as LlmProvider)) throw new Error(`WEB_ASSISTANT_LLM_PROVIDER must be one of ${PROVIDERS.join(', ')} or unset; got "${name}"`)
  return name as LlmProvider
}

export function webModelOf(env: LlmEnv = process.env): string {
  const custom = String(env.WEB_ASSISTANT_LLM_MODEL ?? '').trim()
  if (custom) return custom
  return modelOf({ ...env, LLM_PROVIDER: webProviderOf(env) })
}

export const webEffortOf = (env: LlmEnv = process.env): string => String(env.WEB_ASSISTANT_ANTHROPIC_EFFORT ?? '').trim() || effortOf(env)

export function webFallbackOf(env: LlmEnv = process.env): LlmFallback {
  return webProviderOf(env) === 'ollama' ? fallbackOf({ ...env, LLM_PROVIDER: 'ollama' }) : null
}

export function webConfigOf(env: LlmEnv = process.env): WebConfig {
  const inherited = !String(env.WEB_ASSISTANT_LLM_PROVIDER ?? '').trim()
    && !String(env.WEB_ASSISTANT_LLM_MODEL ?? '').trim()
    && !String(env.WEB_ASSISTANT_ANTHROPIC_EFFORT ?? '').trim()
  const provider = webProviderOf(env)
  return {
    provider,
    model: webModelOf(env),
    effort: webEffortOf(env),
    fallback: webFallbackOf(env),
    inherited,
  }
}

// Whether a model can answer now: set up, and not known to be out of reach. What the web asks before it offers help.
function canAnswer(env: LlmEnv, provider: LlmProvider, model: string): boolean {
  const claude = Boolean(env.ANTHROPIC_API_KEY?.trim()) && !isDown(claudeUrl())
  if (provider === 'anthropic') return claude
  if (provider === 'openai') return Boolean(env.OPENAI_API_KEY && model) && !isDown(openaiUrl(env))
  return provider === 'ollama' && (!isDown(localUrl(env)) || (claude && fallbackOf({ ...env, LLM_PROVIDER: 'ollama' }) === 'anthropic'))
}
export const aiState = (env: LlmEnv = process.env): AiState => ({ forms: canAnswer(env, providerOf(env), modelOf(env)), assistant: canAnswer(env, webProviderOf(env), webModelOf(env)) })

// The local model is the one that may not be running, so only it is looked for at startup.
export async function lookForModel(env: LlmEnv = process.env): Promise<void> {
  if ([providerOf(env), webProviderOf(env)].includes('ollama')) await checkNow(localUrl(env))
}

// --- ollama: an OpenAI-compatible /chat/completions endpoint (Ollama, vLLM). ---
export async function ollamaChat(messages: ChatMessage[], tools?: ChatTool[], {
  timeoutMs = TIMEOUT_MS,
  env = process.env,
  model = localModel(env),
  url = localUrl(env),
  fetch: fetchFn = fetch,
}: ChatOptions = {}): Promise<ChatReply> {
  const res = await reaching(url, () => fetchFn(`${url}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, tools, temperature: 0.2 }),
    signal: AbortSignal.timeout(timeoutMs),
  }), fetchFn)
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
  return (await res.json() as { choices: Array<{ message: ChatReply }> }).choices[0].message
}

// --- openai: the same /chat/completions shape on a hosted service, with a bearer key. No temperature (some
// reasoning models accept only their default) and no empty tools list (OpenAI rejects one).
export async function openaiChat(messages: ChatMessage[], tools?: ChatTool[], { timeoutMs = TIMEOUT_MS, env = process.env }: ChatOptions = {}): Promise<ChatReply> {
  if (!env.OPENAI_API_KEY || !env.OPENAI_MODEL) throw new Error('LLM_PROVIDER=openai needs OPENAI_API_KEY and OPENAI_MODEL')
  const res = await reaching(openaiUrl(env), () => fetch(`${openaiUrl(env)}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: env.OPENAI_MODEL, messages, ...(tools?.length && { tools }) }),
    signal: AbortSignal.timeout(timeoutMs),
  }))
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`)
  return (await res.json() as { choices: Array<{ message: ChatReply }> }).choices[0].message
}

// --- anthropic: the Messages API through the official SDK. ---
// The SDK reads the same variable.
const claudeUrl = (): string => process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'
// Models that take server-side `fallbacks: "default"`: a request their safety classifiers decline is re-run on the
// model Anthropic recommends for that category instead of coming back as a refusal.
const SERVER_FALLBACK = new Set(['claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'])

// Chat messages and function tools -> Messages API fields. The tool is not forced (Claude Opus 5.5 rejects a forced
// tool_choice); every prompt already asks for exactly one call and toolArgs() refuses anything else.
export function toClaudeRequest(messages: ChatMessage[], tools: ChatTool[] = []): ClaudeRequest {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  return {
    ...(system && { system }),
    messages: messages.filter((m): m is { role: 'user' | 'assistant'; content: string } => m.role !== 'system').map(({ role, content }) => ({ role, content })),
    tools: tools.map(({ function: f }) => ({ name: f.name, description: f.description, input_schema: f.parameters as Anthropic.Beta.Messages.BetaTool.InputSchema })),
  }
}

// A Messages API answer -> a chat message. Thinking and fallback blocks are skipped; a decline is an error, so the
// caller takes its "AI không khả dụng" path.
export function fromClaudeResponse(response: ClaudeResponseLike): ChatReply {
  if (response.stop_reason === 'refusal') {
    throw Object.assign(new Error(`Claude refused the request (${response.stop_details?.category ?? 'no category'})`), { name: 'ClaudeRefusal' })
  }
  const blocks = response.content ?? []
  return {
    role: 'assistant',
    content: blocks.filter((b): b is { type: 'text'; text: string } => b.type === 'text').map((b) => b.text).join('\n'),
    tool_calls: blocks.filter((b): b is { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> } => b.type === 'tool_use')
      .map((b) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: b.input } })),
  }
}

// One retry for a dropped connection or an overloaded API; both tries end well inside the 2-minute timer the BPMN
// sets on the screening step, after which the request goes to people without an AI result.
let shared: Anthropic | null = null
let sharedKey: string | null = null
function sharedClient(env: LlmEnv = process.env): Anthropic {
  const apiKey = String(env.ANTHROPIC_API_KEY ?? '').trim()
  if (!apiKey) {
    throw Object.assign(new Error('ANTHROPIC_API_KEY is not configured'), { name: 'MissingAnthropicKey' })
  }
  if (!shared || sharedKey !== apiKey) {
    shared = new Anthropic({ apiKey, timeout: 45_000, maxRetries: 1 })
    sharedKey = apiKey
  }
  return shared
}

export async function claudeChat(messages: ChatMessage[], tools?: ChatTool[], {
  env = process.env,
  client,
  model = claudeModel(env),
  // These are short, structured calls (fill a form, read a note); raise to medium/high in .env for more depth.
  effort = effortOf(env),
}: ChatOptions = {}): Promise<ChatReply> {
  const sdk = client ?? sharedClient(env)
  const fallback = SERVER_FALLBACK.has(model)
  const response = await reaching(claudeUrl(), () => sdk.beta.messages.create({
    model,
    max_tokens: 16000,
    ...toClaudeRequest(messages, tools),
    output_config: { effort } as Anthropic.Beta.Messages.BetaOutputConfig,
    ...(fallback && { betas: ['server-side-fallback-2026-07-01'] as Anthropic.Beta.AnthropicBeta[], fallbacks: 'default' as const }),
  }))
  return fromClaudeResponse(response as unknown as ClaudeResponseLike)
}

export function createChat({
  env = process.env,
  provider,
  model,
  effort,
  ollama = ollamaChat,
  claude = claudeChat,
  openai = openaiChat,
  client,
  fetch: fetchFn,
  warn = console.warn,
}: CreateChatOptions = {}): ChatFn {
  const activeProvider = provider ?? providerOf(env)
  if (!PROVIDERS.includes(activeProvider)) throw new Error(`LLM provider must be one of ${PROVIDERS.join(', ')}; got "${activeProvider}"`)
  const activeModel = model ?? modelOf({ ...env, LLM_PROVIDER: activeProvider })
  const activeEffort = effort ?? effortOf(env)
  let warned = false
  return (messages: ChatMessage[], tools?: ChatTool[], opts: ChatOptions = {}) => {
    if (!warned) {
      warned = true
      const note = providerNote(env)
      if (note) warn(note)
    }
    if (activeProvider === 'off') return off()
    if (activeProvider === 'anthropic') {
      return claude(messages, tools, { ...opts, env, ...(client && { client }), model: activeModel, effort: activeEffort })
    }
    if (activeProvider === 'openai') {
      return openai(messages, tools, { ...opts, env: activeModel ? { ...env, OPENAI_MODEL: activeModel } : env })
    }
    return ollama(messages, tools, {
      ...opts,
      env,
      ...(fetchFn && { fetch: fetchFn }),
      model: activeModel,
      url: localUrl(env),
    })
  }
}

let noted = false
export function chat(messages: ChatMessage[], tools?: ChatTool[], opts?: ChatOptions): Promise<ChatReply> {
  if (!noted) {
    noted = true
    const note = providerNote()
    if (note) console.warn(note)
  }
  const provider = providerOf()
  if (provider === 'off') return off()
  if (provider === 'anthropic') return claudeChat(messages, tools)
  return provider === 'openai' ? openaiChat(messages, tools, opts) : ollamaChat(messages, tools, opts)
}
