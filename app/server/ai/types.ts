// SPDX-License-Identifier: Apache-2.0
import type Anthropic from '@anthropic-ai/sdk'

export type LlmProvider = 'ollama' | 'anthropic' | 'openai' | 'off'
export type LlmFallback = 'anthropic' | null
export type LlmEnv = Record<string, string | undefined>
// Whether a model can help now: forms the system model (drafts, screening, suggestions), assistant the one behind the web assistant.
export type AiState = { forms: boolean; assistant: boolean }

export type ChatRole = 'system' | 'user' | 'assistant'

export type ChatMessage = {
  role: ChatRole
  content: string
}

export type ChatToolFunction = {
  name: string
  description?: string
  parameters: Record<string, unknown>
}

export type ChatTool = {
  type: string
  function: ChatToolFunction
}

export type ChatToolCall = {
  id?: string
  type?: string
  function: {
    name: string
    arguments: string | Record<string, unknown>
  }
}

export type ChatReply = {
  role?: string
  content?: string | null
  tool_calls?: ChatToolCall[]
  provider?: LlmProvider
  fallback?: boolean
}

export type AiLogger = {
  warn?: (obj: Record<string, unknown>, msg?: string) => void
}

export type ChatOptions = {
  timeoutMs?: number
  env?: LlmEnv
  model?: string
  url?: string
  fetch?: typeof fetch
  client?: Anthropic | null
  effort?: string
  feature?: string
  log?: AiLogger
  onFallback?: () => void
}

export type ChatFn = (
  messages: ChatMessage[],
  tools?: ChatTool[],
  opts?: ChatOptions,
) => Promise<ChatReply>

export type WebConfig = {
  provider: LlmProvider
  model: string
  effort: string
  fallback: LlmFallback
  inherited: boolean
}

export type ClaudeRequest = {
  system?: string
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
  tools: Array<{ name: string; description?: string; input_schema: Anthropic.Beta.Messages.BetaTool.InputSchema }>
}

export type ClaudeResponseBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: string; [key: string]: unknown }

export type ClaudeResponseLike = {
  stop_reason?: string | null
  stop_details?: { category?: string | null; [key: string]: unknown } | null
  content?: ClaudeResponseBlock[]
}

export type CreateChatOptions = {
  env?: LlmEnv
  provider?: LlmProvider
  model?: string
  effort?: string
  ollama?: ChatFn
  claude?: ChatFn
  openai?: ChatFn
  client?: Anthropic | null
  fetch?: typeof fetch
  warn?: (...args: unknown[]) => void
}

export type ToolRetryOptions = {
  fetch?: typeof fetch
  env?: LlmEnv
  provider?: LlmProvider
  model?: string
}

export type FallbackOptions = {
  fallbackChat?: ChatFn
  env?: LlmEnv
  fallback?: LlmFallback
  warn?: (...args: unknown[]) => void
}

export type CreateAgentOptions = CreateChatOptions & {
  chat?: ChatFn
  fallback?: LlmFallback
  fallbackChat?: ChatFn
}

export type DraftFormProperty = {
  id: string
  name: string
  type: string
  writable?: boolean
  required?: boolean
  device?: unknown
  enumValues?: Array<{ id: string; name?: string }>
}

export type ClarificationDetail = {
  id?: string
  name: string
  value?: unknown
  device?: unknown
}

export type ObstacleCase = {
  id: string
  title?: unknown
  note?: unknown
  comment?: unknown
  ruleReasons?: unknown
  aiReview?: unknown
}

export type ObstacleGroup = {
  title: string
  requestIds: string[]
  suggestion: string
}

export type AgentHelperOptions = {
  log?: AiLogger
  onFallback?: () => void
  huong?: string
}
