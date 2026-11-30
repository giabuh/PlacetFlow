// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// In-process event hub for the live screen (spec 10, Decision 10): a minimal payload, and a publish never throws to its caller.
const KINDS = ['gui', 'quyet-dinh', 'dong-bo']
const FIELDS = ['quyTrinh', 'buoc', 'ketQua', 'version']

export function createLive({ max = 50, perUser = 3 } = {}) {
  const subs = new Set()
  return {
    subscribe(username, fn) {
      if (subs.size >= max) return null
      let own = 0
      for (const s of subs) if (s.username === username) own++
      if (own >= perUser) return null
      const s = { username, fn }
      subs.add(s)
      return () => subs.delete(s)
    },
    publish(event) {
      if (!KINDS.includes(event?.loai)) return
      const out = { loai: event.loai, at: new Date().toISOString() }
      for (const f of FIELDS) {
        const v = event[f]
        if ((typeof v === 'string' && v !== '') || (f === 'version' && Number.isFinite(v))) out[f] = v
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
export const publishSynced = (live) => (written) => { if (written?.inserted || written?.closed) live.publish({ loai: 'dong-bo', version: written.version }) }
