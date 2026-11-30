// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Passkey step-up: a decision waits in sessionStorage while the browser goes to Keycloak and back (full-page redirect).
const KEY = 'placetflow-passkey-pending'
const PENDING_MS = 300_000
const FRESH_S = 240

// `store` is a Storage-like { getItem, setItem, removeItem }; a failing store (private mode) just means no resume.
export function savePending(store, { taskId, sub, decision, comment, values }, now = Date.now()) {
  try {
    store.setItem(KEY, JSON.stringify({ taskId: String(taskId), sub, decision, comment, values, at: now }))
    return true
  } catch { return false }
}

// One-shot, and only for the person who started it (`sub`): the entry is removed whatever it holds; an old, foreign or unreadable one gives null.
export function takePending(store, taskId, now = Date.now(), sub) {
  let raw
  try {
    raw = store.getItem(KEY)
    store.removeItem(KEY)
    const p = JSON.parse(raw ?? 'null')
    return p && p.taskId === String(taskId) && p.sub === sub && now - p.at <= PENDING_MS && now >= p.at ? p : null
  } catch { return null }
}

export const tokenFresh = (parsed, now = Date.now()) => parsed?.acr === 'passkey' && Number.isFinite(parsed.auth_time) && now / 1000 - parsed.auth_time <= FRESH_S
