// SPDX-License-Identifier: Apache-2.0
// Where a tab keeps the unsaved edits of an application. Every opening writes a slot of its own, so two tabs never write over or
// delete each other's work; what an earlier opening left is found, offered and taken over.
import type { StorageLike } from './types.ts'

type Listed = StorageLike & { readonly length?: number; key?: (index: number) => string | null }
export type TabSlots = {
  own: string
  found: () => string[]
  take: (key: string) => void
  wrote: () => void
  release: () => void
}

export function tabSlots(storage: Listed | null, base: string, session: StorageLike | null): TabSlots {
  const own = `${base}~${Math.random().toString(36).slice(2)}`
  let taken: { key: string; raw: string | null } | null = null
  const attempt = <X>(work: () => X, otherwise: X): X => { try { return work() } catch { return otherwise } }
  const when = (key: string): number => attempt(() => Number(JSON.parse(storage!.getItem(key)!).at) || 0, 0)
  // Only what still reads as it did when it was taken: its own tab may be open and have gone on.
  const release = () => {
    const from = taken
    taken = null
    if (from) attempt(() => { if (storage!.getItem(from.key) === from.raw) storage!.removeItem(from.key) }, undefined)
  }
  return {
    own,
    // This tab's last slot first (a reload), then the newest. The bare key is from before tabs had slots.
    found: () => attempt(() => {
      const keys = Array.from({ length: storage!.length ?? 0 }, (_, i) => storage!.key!(i)!).filter((k) => k !== own && (k === base || k.startsWith(base + '~')))
      const last = attempt(() => session!.getItem(base), null)
      return keys.map((key) => ({ key, at: key === last ? Infinity : when(key) })).sort((a, b) => b.at - a.at).map((x) => x.key)
    }, []),
    take(key) { release(); taken = attempt(() => ({ key, raw: storage!.getItem(key) }), null) },
    // This tab's slot now holds the work it took over.
    wrote() { attempt(() => session!.setItem(base, own), undefined); release() },
    release,
  }
}
