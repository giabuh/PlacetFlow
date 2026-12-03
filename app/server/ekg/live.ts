// SPDX-License-Identifier: Apache-2.0
// In-process event hub for the live screen (spec 10, Decision 10): a minimal payload, and a publish never throws to its caller.
import type { EkgSyncResult, LiveEvent, LiveEventInput, LiveEventKind, LiveHub } from './types.ts'

const KINDS: LiveEventKind[] = ['gui', 'quyet-dinh', 'dong-bo']
const FIELDS = ['quyTrinh', 'buoc', 'ketQua', 'version'] as const

// kinds: the device page (server/ot) runs its own hub of 'ot' events, so the twin's screen never hears them.
export function createLive({ max = 50, perUser = 3, kinds = KINDS }: { max?: number; perUser?: number; kinds?: string[] } = {}): LiveHub {
  const subs = new Set<{ username: string; fn: (event: LiveEvent) => void }>()
  return {
    subscribe(username: string, fn: (event: LiveEvent) => void) {
      if (subs.size >= max) return null
      let own = 0
      for (const s of subs) if (s.username === username) own++
      if (own >= perUser) return null
      const s = { username, fn }
      subs.add(s)
      return () => subs.delete(s)
    },
    publish(event: LiveEventInput | null | undefined) {
      if (!kinds.includes(event?.loai as string)) return
      const out: LiveEvent = { loai: event!.loai as LiveEventKind, at: new Date().toISOString() }
      for (const f of FIELDS) {
        const v = event![f]
        if ((typeof v === 'string' && v !== '') || (f === 'version' && Number.isFinite(v))) (out as Record<string, unknown>)[f] = v
      }
      for (const s of [...subs]) {
        if (!subs.has(s)) continue // unsubscribed by an earlier subscriber in this publish
        try { s.fn(out) } catch { /* one bad subscriber must not stop the others */ }
      }
    },
    size: () => subs.size,
  }
}

// The sync hook: the screen reloads its skeleton only when the graph really changed.
export const publishSynced = (live: Pick<LiveHub, 'publish'>) => (written: EkgSyncResult | null | undefined): void => { if (written?.inserted || written?.closed) live.publish({ loai: 'dong-bo', version: written.version }) }
