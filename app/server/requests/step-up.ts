// SPDX-License-Identifier: Apache-2.0
// A passkey step needs a token the person got by touching their passkey a moment ago, and one touch decides once
// (device spec 4.3, 5.2). The token's own claims are the proof: nothing the browser sends can stand in for them.
import { HttpError } from '../errors.ts'
import type { StepUpUser } from './types.ts'

const WINDOW_S = 300
const KEEP_MS = 10 * 60_000
const REFUSAL = 'Bước này cần xác nhận bằng vân tay / Face ID.'
// shortcut: in-memory, a BFF restart forgets used step-ups; move to Postgres when the BFF runs more than one instance
const usedSteps = new Map<string, number>()

// Throws 401 CAN_XAC_THUC_PASSKEY unless the token is a fresh passkey one not yet spent; then spends it and returns a
// release() for a decision whose write then failed, so the person can retry without a new touch.
export function checkStepUp(user: StepUpUser, { now = Date.now(), used = usedSteps }: { now?: number; used?: Map<string, number> } = {}): () => boolean {
  for (const [k, at] of used) if (now - at > KEEP_MS) used.delete(k)
  const { acr, authTime, sid } = user
  const age = now / 1000 - authTime!
  if (acr !== 'passkey' || typeof authTime !== 'number' || !(age <= WINDOW_S)) throw new HttpError(401, REFUSAL, { code: 'CAN_XAC_THUC_PASSKEY' })
  const pair = `${user.id}:${sid ?? ''}:${authTime}`
  if (used.has(pair)) throw new HttpError(401, REFUSAL, { code: 'CAN_XAC_THUC_PASSKEY' })
  used.set(pair, now)
  return () => used.delete(pair)
}
