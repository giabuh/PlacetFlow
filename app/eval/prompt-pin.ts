// SPDX-License-Identifier: Apache-2.0
// The prompt pin (spec §6.8): what reviewContent would send the model for fixed inputs, without calling a model.
import { createHash } from 'node:crypto'
import { reviewContent } from '../server/requests/screening.ts'
import type { ChatMessage } from '../server/ai/types.ts'
import type { ReadAttachmentResult, ReviewInput } from '../server/requests/types.ts'

// Same well-formed key as eval/screening.ts: the case's fixture stands behind it.
export const FIXTURE_KEY = '00000000-0000-4000-8000-000000000000/tep.pdf'

export type PinInput = ReviewInput & {
  attachment?: ReadAttachmentResult
}

export type PinResult =
  | { sha256: string }
  | { sha256: null; flag: boolean; reason: string | undefined }

// A case that stops at a deterministic guard never reaches the model: its flag and reason are what is pinned.
export async function pinOf({ objects, formProps, vars, sources, attachment }: PinInput): Promise<PinResult> {
  let messages: ChatMessage[] | null = null
  const chat = async (m: ChatMessage[]) => {
    messages = m
    return { tool_calls: [{ function: { name: 'submit_review', arguments: JSON.stringify({ flag: false, reason: 'pin' }) } }] }
  }
  const out = await reviewContent({ objects, vars, formProps, sources }, { chat, readAttachment: async () => attachment! })
  if (messages) return { sha256: createHash('sha256').update(JSON.stringify(messages)).digest('hex') }
  return { sha256: null, flag: out!.flag, reason: out!.reason }
}
