// SPDX-License-Identifier: Apache-2.0
// Passkey step-up: a decision waits in sessionStorage while the browser goes to Keycloak and back (full-page redirect).
export const PENDING_KEY = 'placetflow-passkey-pending'
const PENDING_MS = 300_000
const FRESH_S = 240

export type StepUpStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export type SeenImpact = { tacDong: string | null }
export type PendingDecisionInput = {
  taskId: string | number
  sub: string | undefined
  decision: unknown
  comment: unknown
  values: Record<string, unknown>
  daXem?: SeenImpact // what of the impact was on the screen when the person decided
}
export type PendingDecision = {
  taskId: string
  sub: string | undefined
  decision: unknown
  comment: unknown
  values: Record<string, unknown>
  daXem?: SeenImpact
  at: number
}
export type TokenClaimsLike = { acr?: string; auth_time?: number } | null | undefined

// `store` is a Storage-like { getItem, setItem, removeItem }; a failing store (private mode) just means no resume.
export function savePending(store: StepUpStore, { taskId, sub, decision, comment, values, daXem }: PendingDecisionInput, now = Date.now()): boolean {
  try {
    store.setItem(PENDING_KEY, JSON.stringify({ taskId: String(taskId), sub, decision, comment, values, daXem, at: now }))
    return true
  } catch { return false }
}

// One-shot, and only for the person who started it (`sub`): the entry is removed whatever it holds; an old, foreign or unreadable one gives null.
export function takePending(store: StepUpStore, taskId: string | number, now = Date.now(), sub?: string): PendingDecision | null {
  let raw
  try {
    raw = store.getItem(PENDING_KEY)
    store.removeItem(PENDING_KEY)
    const p = JSON.parse(raw ?? 'null') as PendingDecision | null
    return p && p.taskId === String(taskId) && p.sub === sub && now - p.at <= PENDING_MS && now >= p.at ? p : null
  } catch { return null }
}

export const tokenFresh = (parsed: TokenClaimsLike, now = Date.now()): boolean => parsed?.acr === 'passkey' && Number.isFinite(parsed.auth_time) && now / 1000 - parsed.auth_time! <= FRESH_S
