// SPDX-License-Identifier: Apache-2.0
// An unsaved draft of the retired 6-step form becomes a canvas draft when the canvas opens (P6 Decision 1). Nothing old is
// removed before the canvas draft and its notes are written.
import { draftFits, draftKey, readDraft, type DraftRecord } from './session.ts'
import { clearGoiY, goiYKey, readGoiY, type GoiYRecord } from './assistant.ts'
import type { CanvasAssistantNote, CanvasGraph, StorageLike } from './types.ts'

export type OldDraftInfo = {
  storageKey: string
  draft: DraftRecord
  goiY: GoiYRecord | null
}

export type ConvertOldDraftAnswer = {
  graph: CanvasGraph
  notes?: CanvasAssistantNote[]
  aiCriteria?: string[]
}

const nfc = (value: unknown): unknown => {
  if (typeof value === 'string') return value.normalize('NFC')
  if (Array.isArray(value)) return value.map(nfc)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, nfc(v)]))
  return value
}

// What the form sent: NFC text, and no key while creating (a refused name could otherwise never be fixed by renaming).
export function oldWire(spec: Record<string, unknown>, baseVersion: number | null): Record<string, unknown> {
  const wire = nfc(spec) as Record<string, unknown>
  if (baseVersion === null) delete wire.key
  return wire
}

export function oldDraftOf(storage: StorageLike | null | undefined, username: string, key: string | null | undefined): OldDraftInfo | null {
  if (!storage) return null
  const storageKey = draftKey(username, key, 'thietKe')
  const draft = readDraft(storage, storageKey, { payloadKey: 'spec', fits: (d) => draftFits(d) })
  return draft ? { storageKey, draft, goiY: readGoiY(storage, storageKey) } : null
}

const canvasDraftExists = (storage: StorageLike, canvasKey: string): boolean => Boolean(readDraft(storage, canvasKey, { payloadKey: 'graph', fits: (d) => draftFits(d, { payloadKey: 'graph' }) }))

export async function convertOldDraft({ storage, username, key, canvasKey, ask }: {
  storage: StorageLike | null | undefined
  username: string
  key: string | null | undefined
  canvasKey: string
  ask: (body: { spec: Record<string, unknown>; notes: unknown[]; aiCriteria: string[] }) => Promise<ConvertOldDraftAnswer>
}): Promise<'none' | 'converted' | { failed: string }> {
  if (!storage) return 'none'
  if (canvasDraftExists(storage, canvasKey)) return 'none'
  const old = oldDraftOf(storage, username, key)
  if (!old) return 'none'
  const { draft, goiY, storageKey } = old
  let answer: ConvertOldDraftAnswer
  try {
    answer = await ask({ spec: oldWire(draft.spec as unknown as Record<string, unknown>, draft.baseVersion), notes: goiY?.notes ?? [], aiCriteria: goiY?.aiCriteria ?? [] })
    const next = { graph: answer.graph, baseVersion: draft.baseVersion, ...(draft.overwrites != null && { overwrites: draft.overwrites }) }
    if (!draftFits(next, { payloadKey: 'graph' })) throw new Error('Bản nháp máy chủ trả về không đọc được, hãy thử lại')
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
    return { failed: (e as Error | undefined)?.message || 'Lỗi không rõ' }
  }
  try { storage.removeItem(storageKey) } catch { /* offered again, then converted nowhere: the canvas draft exists */ }
  clearGoiY(storage, storageKey)
  return 'converted'
}
