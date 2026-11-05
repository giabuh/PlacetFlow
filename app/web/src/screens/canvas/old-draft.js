// SPDX-License-Identifier: Apache-2.0
// An unsaved draft of the retired 6-step form becomes a canvas draft when the canvas opens (P6 Decision 1). Nothing old is
// removed before the canvas draft and its notes are written.
import { draftFits, draftKey, readDraft } from '../shared/session.js'
import { clearGoiY, goiYKey, readGoiY } from '../shared/assistant.js'

const nfc = (value) => {
  if (typeof value === 'string') return value.normalize('NFC')
  if (Array.isArray(value)) return value.map(nfc)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nfc(v)]))
  return value
}

// What the form sent: NFC text, and no key while creating (a refused name could otherwise never be fixed by renaming).
export function oldWire(spec, baseVersion) {
  const wire = nfc(spec)
  if (baseVersion === null) delete wire.key
  return wire
}

export function oldDraftOf(storage, username, key) {
  if (!storage) return null
  const storageKey = draftKey(username, key, 'thietKe')
  const draft = readDraft(storage, storageKey, { payloadKey: 'spec', fits: (d) => draftFits(d) })
  return draft ? { storageKey, draft, goiY: readGoiY(storage, storageKey) } : null
}

const canvasDraftExists = (storage, canvasKey) => Boolean(readDraft(storage, canvasKey, { payloadKey: 'graph', fits: (d) => draftFits(d, { payloadKey: 'graph' }) }))

export async function convertOldDraft({ storage, username, key, canvasKey, ask }) {
  if (!storage) return 'none'
  if (canvasDraftExists(storage, canvasKey)) return 'none'
  const old = oldDraftOf(storage, username, key)
  if (!old) return 'none'
  const { draft, goiY, storageKey } = old
  let answer
  try {
    answer = await ask({ spec: oldWire(draft.spec, draft.baseVersion), notes: goiY?.notes ?? [], aiCriteria: goiY?.aiCriteria ?? [] })
    const next = { graph: answer.graph, baseVersion: draft.baseVersion, ...(draft.overwrites != null && { overwrites: draft.overwrites }) }
    if (!draftFits(next, { payloadKey: 'graph' })) throw new Error('Máy chủ trả về khung vẽ không đọc được')
    // Another tab may have saved a canvas draft while we waited: keep it, and the old draft with it. No await from here to setItem.
    if (canvasDraftExists(storage, canvasKey)) return 'none'
    storage.setItem(canvasKey, JSON.stringify(next))
    try {
      const notes = answer.notes ?? []
      const aiCriteria = answer.aiCriteria ?? []
      // An empty answer also clears a stale goiY, so it is not attached to the new draft.
      if (notes.length || aiCriteria.length) storage.setItem(goiYKey(canvasKey), JSON.stringify({ notes, aiCriteria }))
      else clearGoiY(storage, canvasKey)
    } catch (e) {
      try { storage.removeItem(canvasKey) } catch { /* the old draft is still there */ }
      throw e
    }
  } catch (e) {
    return { failed: e?.message || 'Lỗi không rõ' }
  }
  try { storage.removeItem(storageKey) } catch { /* offered again, then converted nowhere: the canvas draft exists */ }
  clearGoiY(storage, storageKey)
  return 'converted'
}
