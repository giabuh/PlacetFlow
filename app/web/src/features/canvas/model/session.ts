// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Session rules of the canvas, pure: the autosaved draft, the offer to restore it and the 409 of a deploy. The design sits under `payloadKey` (`spec` or `graph`). Storage and timers are passed in, so a test holds them.
import { clearGoiY } from './assistant.ts'

export const sameWire = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// "+" cannot be in a process key, so a process named "Mới" (key moi) never shares the slot of a new one. The canvas passes its own prefix.
export const draftKey = (username, key, prefix = 'thietKe') => `placetflow.${prefix}.${username}.${key ?? '+moi'}`

// A draft another version of the app wrote, or a damaged one, must not stop the screen from opening. The design sits under
// payloadKey: `spec` for the form, `graph` for the canvas.
export function readDraft(storage, key, { payloadKey = 'spec', fits } = {}) {
  let draft = null
  try {
    draft = JSON.parse(storage.getItem(key))
  } catch { /* handled below */ }
  if (draft && typeof draft[payloadKey] === 'object' && draft[payloadKey] && 'baseVersion' in draft && (!fits || fits(draft))) return draft
  try { storage.removeItem(key) } catch { /* nothing more to do */ }
  return null
}

const GRAPH_LISTS = ['nodes', 'edges', 'notes', 'tables', 'lookups']
// Readable JSON is not yet a form: the steps read these lists without asking, so a draft lacking one would break the screen on restoring.
export const draftFits = (draft, { payloadKey = 'spec' } = {}) => {
  const { baseVersion, overwrites } = draft
  const body = draft[payloadKey]
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false
  const design = payloadKey === 'graph'
    ? body.format === 'placetflow-canvas/1' && GRAPH_LISTS.every((list) => Array.isArray(body[list]))
    : ['managers', 'fields', 'lookups', 'rules', 'approvals'].every((list) => Array.isArray(body[list])) && !!body.document && typeof body.document === 'object'
  return (baseVersion === null || Number.isSafeInteger(baseVersion))
    && (overwrites === undefined || overwrites === null || Number.isSafeInteger(overwrites))
    && design
}

// What to ask when a draft exists: null when there is nothing to restore (no draft, or it equals what the server has).
export function restoreOffer(draft, server, { payloadKey = 'spec', same = sameWire } = {}) {
  if (!draft) return null
  if (server && draft.baseVersion === server.version && same(draft[payloadKey], server[payloadKey])) return null
  return { draft, moved: !!server && draft.baseVersion !== server.version, from: draft.baseVersion, to: server?.version ?? null, overwrites: draft.overwrites ?? null }
}

// Debounced writes. clear() is final: it cancels a pending write and refuses later ones, so a deploy that succeeded cannot
// have its deleted draft written back by a timer, or by the flush on leaving the page.
export function createAutosave({ storage, key, delay = 800, timers = globalThis, onFail = () => {}, onSaved = () => {} }) {
  let pending = null
  let timer = null
  let stopped = false
  const write = () => {
    timers.clearTimeout(timer)
    timer = null
    if (!pending || stopped) return
    const draft = pending
    pending = null
    try {
      storage.setItem(key, JSON.stringify(draft))
    } catch {
      onFail()
      return
    }
    onSaved()
  }
  return {
    schedule(draft) {
      if (stopped) return
      pending = draft
      timers.clearTimeout(timer)
      timer = timers.setTimeout(write, delay)
    },
    flush: write,
    clear() {
      stopped = true
      pending = null
      timers.clearTimeout(timer)
      try { storage.removeItem(key) } catch { /* the next opening offers it again */ }
    },
  }
}

// §9.3: a 409 keeps the draft and names the newer version. Anything else is an ordinary refusal.
export const conflictFrom = (error) => (error?.status === 409 ? { version: error.body?.version ?? null, message: error.message } : null)

// What a 409 says depends on the base it answered: gone, a newer version, a process that already exists while creating, or a base
// above anything the server has (a process removed and made again, or an edited draft).
export function conflictKind({ version }, base) {
  if (version === null) return 'gone'
  if (base === null) return 'taken'
  return base > version ? 'ahead' : 'newer'
}

// The canvas draft of a process not yet deployed: read by the canvas and by the management page that offers it before the canvas opens.
const newDraftKey = (username) => draftKey(username, undefined, 'canvas')
// The draft, or null; one that is not a canvas graph is dropped, as on opening the canvas.
export const newDraft = (storage, username) => readDraft(storage, newDraftKey(username), { payloadKey: 'graph', fits: (d) => draftFits(d, { payloadKey: 'graph' }) })
// The draft and the AI suggestion kept beside it. Blocked storage kept nothing, so a failure is nothing.
export function dropDraft(storage, key) {
  try { storage.removeItem(key) } catch { /* the next opening offers it again */ }
  clearGoiY(storage, key)
}
export const dropNewDraft = (storage, username) => dropDraft(storage, newDraftKey(username))
