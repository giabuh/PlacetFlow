// SPDX-License-Identifier: Apache-2.0
// One call of the assistant: the model answers once, the repair decides what stays (spec §6). No retry here: a person has
// "Thử lại bước này". Nothing here can write: no deploy, no build, no platform call.
import { HttpError } from '../errors.ts'
import { chat as modelChat, toolArgs } from '../ai/agent.ts'
import { claudeChat, fallbackOf } from '../ai/llm.ts'
import { validateSpec } from './spec.ts'
import { buildMessages, TOOL_NAME, toolOf } from './proposal-prompts.ts'
import { finishSpec, repairPart, sanitizePartial } from './proposal-repair.ts'
import type { AiLogger, ChatFn, ChatReply, LlmEnv } from '../ai/types.ts'
import type { BuilderCatalog, ProcessSpec, ProposalPart, ProposePartResult } from './types.ts'

export const PART_STEPS: Record<ProposalPart, number[]> = { 1: [1, 2], 2: [3, 4], 3: [5, 6] }
export const FIRST_STEP: Record<ProposalPart, number> = { 1: 1, 2: 3, 3: 5 }
const openErrors = (spec: ProcessSpec, part: ProposalPart, catalog: BuilderCatalog): number => validateSpec(spec, { sources: Object.fromEntries(catalog.sources.map((s) => [s.view, s])), templates: catalog.templates.map((t) => t.code) })
  .filter((e) => PART_STEPS[part].includes(e.step)).length
// input: { description, part, partial, catalog }. deps.chat replaces the model. Throws HttpError 503 when the model cannot be
// reached or refuses; detail holds the error's name and status only, since a provider's message is outside our control.
export async function proposePart({ description, part, partial, catalog }: {
  description: string
  part: ProposalPart
  partial?: unknown
  catalog: BuilderCatalog
}, deps: {
  chat?: ChatFn
  fallbackChat?: ChatFn
  env?: LlmEnv
  log?: AiLogger
} = {}): Promise<ProposePartResult> {
  const ask = deps.chat ?? modelChat
  const env = deps.env ?? (deps.chat ? {} : process.env)
  const base = sanitizePartial(partial, part)
  const failed = (): ProposePartResult => {
    const spec = finishSpec(base)
    const steps = PART_STEPS[part]
    return { part, status: 'failed', spec, notes: [{ step: FIRST_STEP[part], kind: 'fill', code: 'part_failed', params: { part, steps } }], openErrors: openErrors(spec, part, catalog), triedNeverSet: [] }
  }
  const { messages, cut } = buildMessages(part, description, finishSpec(base), catalog)
  let message: ChatReply
  try {
    message = await ask(messages, [toolOf(part)], { feature: 'proposal', log: deps.log })
  } catch (e) {
    throw Object.assign(new HttpError(503, 'Trợ lý AI đang không khả dụng'), { detail: `${(e as { name?: string })?.name ?? 'Error'}${(e as { status?: unknown })?.status ? ` ${(e as { status?: unknown }).status}` : ''}` })
  }
  let aiNgoai = Boolean(message?.fallback)
  const parseAndRepair = (msg: ChatReply) => {
    try { return repairPart(part, toolArgs(msg, TOOL_NAME), { catalog, base, description }) } catch { return null }
  }
  let repaired = parseAndRepair(message)
  // When repair drops the whole part on a local call and LLM_FALLBACK=anthropic is set, retry that part once on Claude.
  if (!repaired && !aiNgoai && fallbackOf(env) === 'anthropic') {
    const meta = { feature: 'proposal', part, reason: 'part_failed', provider: 'anthropic' }
    if (deps.log?.warn) deps.log.warn(meta, 'proposal: local part failed repair, falling back to Claude')
    else console.warn('proposal: local part failed repair, falling back to Claude', meta)
    try {
      repaired = parseAndRepair(await (deps.fallbackChat ?? claudeChat)(messages, [toolOf(part)]))
      if (repaired) aiNgoai = true
    } catch { /* keep the local failed part */ }
  }
  if (!repaired) return failed()
  const notes = cut ? [{ step: FIRST_STEP[part], kind: 'check' as const, code: 'catalog_cut', params: {} }, ...repaired.notes] : repaired.notes
  return { part, status: 'ok', ...repaired, notes, openErrors: openErrors(repaired.spec, part, catalog), ...(aiNgoai && { aiNgoai: true as const }) }
}
