// SPDX-License-Identifier: Apache-2.0
// Session rules shared by the 6-step form and the canvas, pure: the autosaved draft, the offer to restore it, the 409 of a deploy
// and what "Chạy thử" sends. The design sits under `payloadKey` (`spec` or `graph`). Storage and timers are passed in, so a test holds them.
import { sameWire, variablesOf } from '../designer/form-state.js'
import { parseValue } from './values.js'

// "+" cannot be in a process key, so a process named "Mới" (key moi) never shares the slot of a new one. The canvas passes its own prefix.
export const draftKey = (username, key, prefix = 'thietKe') => `dxos.${prefix}.${username}.${key ?? '+moi'}`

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
    ? body.format === 'dxos-canvas/1' && GRAPH_LISTS.every((list) => Array.isArray(body[list]))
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

// ---- Chạy thử
// A source the catalog no longer has is an error on step 3, which keeps the button off; it has no label to show here, only its id.
export function tryInputs(spec, catalog, labels = {}) {
  const variables = variablesOf(spec, catalog, labels)
  const lookups = spec.lookups.flatMap((l) => {
    const source = catalog.sources.find((s) => s.view === l.view)
    if (!l.name || !source) return []
    return [{
      name: l.name,
      label: source.nhan,
      ownRecord: l.from === 'initiator',
      keyable: source.ca_nhan === false,
      columns: variables.filter((v) => v.lookup === l.name && !v.id.endsWith('_found')),
    }]
  })
  return { fields: variables.filter((v) => !v.lookup && v.id !== 'initiator'), lookups }
}
export const emptyTry = () => ({ values: {}, found: {}, columns: {}, useOwnRecord: false, readKeys: {} })
export const missingValues = (inputs, state) => inputs.fields.filter((f) => !String(state.values[f.id] ?? '').trim()).map((f) => f.label)
// The body of POST …/try. Only a key typed beside a non-personal source is sent: a personal source is never read by a typed
// key (§7.6), and the server enforces that too.
export function tryBody(wire, inputs, state) {
  const values = Object.fromEntries(inputs.fields.map((f) => [f.id, parseValue(f.kind, state.values[f.id])]))
  const looked = {}
  const readKeys = {}
  for (const l of inputs.lookups) {
    const found = state.found[l.name] ?? true
    looked[`${l.name}_found`] = found
    if (found) for (const c of l.columns) if (state.columns[c.id] !== undefined && state.columns[c.id] !== '') looked[c.id] = parseValue(c.kind, state.columns[c.id])
    if (l.keyable && String(state.readKeys[l.name] ?? '').trim()) readKeys[l.name] = state.readKeys[l.name]
  }
  return { spec: wire, values, looked, ...(state.useOwnRecord && { useOwnRecord: true }), ...(Object.keys(readKeys).length && { readKeys }) }
}
// The answer names groups by id, and a marked step by whatever its column held. Issuing belongs to no group.
export function groupLabel(step, catalog, unknown) {
  if (step.id === 'issue') return ''
  const ids = String(step.group ?? '').split(', ').filter(Boolean)
  return ids.length ? ids.map((id) => catalog.roles.find((r) => r.ma === id)?.ten ?? unknown).join(', ') : unknown
}
// The answer names columns by variable; a person reads their labels. The form never shows an id.
export function defaultedLabels(answer, inputs) {
  const all = inputs.lookups.flatMap((l) => l.columns)
  return (answer.defaults ?? []).map((id) => all.find((c) => c.id === id)?.label ?? '').filter(Boolean)
}
