// SPDX-License-Identifier: Apache-2.0
// Where a tab keeps the unsaved edits of an application, a process or a new draft. Every opening writes a slot of its own, so two tabs
// never write over or delete each other's work; what an earlier opening left is found, offered and taken over. One still open puts its
// slot back (Canvas.vue).
import { canvasDraft, dropDraft } from './session.ts'
import type { StorageLike } from './types.ts'

type Listed = StorageLike & { readonly length?: number; key?: (index: number) => string | null }
export type TabSlots = {
  base: string
  own: string
  found: () => string[]
  take: (key: string) => void
  leave: () => void
  at: () => string
  wrote: () => void
  release: () => void
}
// Slots one person may have in this browser; the oldest go first.
export const MAX_SLOTS = 10

const attempt = <X>(work: () => X, otherwise: X): X => { try { return work() } catch { return otherwise } }
const keysOf = (storage: Listed | null): string[] => attempt(() => Array.from({ length: storage!.length ?? 0 }, (_, i) => storage!.key!(i)!).filter((k) => !k.endsWith('.goiY')), [])
const recordOf = (storage: Listed | null, key: string): { at?: unknown; user?: unknown } => attempt(() => JSON.parse(storage!.getItem(key)!) ?? {}, {})
const when = (storage: Listed | null, key: string): number => Number(recordOf(storage, key).at) || 0
// `last` first, then the newest. The bare key is from before tabs had slots, or was left by a page that hands a draft over.
function slotKeys(storage: Listed | null, base: string, last: string | null = null): string[] {
  return keysOf(storage).filter((k) => k === base || k.startsWith(base + '~')).map((key) => ({ key, at: key === last ? Infinity : when(storage, key) }))
    .sort((a, b) => b.at - a.at).map((x) => x.key)
}
export const draftsAt = (storage: Listed | null, base: string) => slotKeys(storage, base).flatMap((key) => {
  const draft = canvasDraft(storage!, key)
  return draft ? [{ key, draft }] : []
})

export function tabSlots(storage: Listed | null, base: string, session: StorageLike | null, user = ''): TabSlots {
  const own = `${base}~${Math.random().toString(36).slice(2)}`
  let taken: { key: string; raw: string | null } | null = null
  let written = false
  // Only what still reads as it did when it was taken: its own tab may be open and have gone on.
  const release = () => {
    const from = taken
    taken = null
    if (from && attempt(() => storage!.getItem(from.key) === from.raw, false)) dropDraft(storage!, from.key)
  }
  // The name of the person is in the record: one name can be the start of another's key.
  const prune = () => {
    const slots = keysOf(storage).filter((k) => k !== own && k.includes('~')).map((key) => ({ key, ...recordOf(storage, key) })).filter((x) => x.user === user)
    for (const { key } of slots.sort((a, b) => Number(b.at) - Number(a.at)).slice(MAX_SLOTS - 1)) dropDraft(storage!, key)
  }
  return {
    base,
    own,
    // This tab's last slot comes first: a reload.
    found: () => slotKeys(storage, base, attempt(() => session!.getItem(base), null)).filter((k) => k !== own),
    take(key) { taken = attempt(() => ({ key, raw: storage!.getItem(key) }), null) },
    // What was taken stays for another time.
    leave() { taken = null },
    // Where the work on the board is kept now.
    at: () => taken?.key ?? own,
    // This tab's slot now holds the work it took over.
    wrote() {
      attempt(() => session!.setItem(base, own), undefined)
      release()
      if (!written) prune()
      written = true
    },
    release,
  }
}
