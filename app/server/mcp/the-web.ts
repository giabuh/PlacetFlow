// SPDX-License-Identifier: Apache-2.0
// The web cards of the MCP door: a tool lays down what it would change, the person confirms it on the web, once.
// A card holds only calls its kind allows, and every body field it sends is shown as a line on the page.
// shortcut: cards live in this process's memory, a restart loses them; move to the database if the app ever runs as several processes.
import { randomBytes } from 'node:crypto'
import { KINDS } from './the-loai.ts'
import { allowed } from './reach.ts'
import type { WebCard, WebCardPutResult, WebCardSpec, WebCardStore } from './types.ts'

export function createWebCards({ now = Date.now, ttlMs = 1_800_000, max = 20 }: { now?: () => number; ttlMs?: number; max?: number } = {}): WebCardStore {
  const byPerson = new Map<string, WebCard[]>()
  const open = (sub: string): WebCard[] => { const mine = (byPerson.get(sub) ?? []).filter((c) => c.state === 'open' && c.expiresAt > now()); byPerson.set(sub, mine); return mine }
  return {
    put(sub: string, { kind, title, lines, calls }: WebCardSpec): WebCardPutResult {
      const routes = Object.hasOwn(KINDS, kind) ? KINDS[kind] : null
      if (!routes) throw new Error('unknown card kind')
      if (!Array.isArray(calls) || calls.length < 1 || calls.length > 20 || !Array.isArray(lines)) throw new Error('bad card')
      for (const { method, path, body } of calls) {
        // No query: the page shows body fields only, so nothing may ride along in the URL.
        if (typeof path !== 'string' || path.includes('?') || !allowed(routes, method, path)) throw new Error('call not allowed for this kind')
        if (body !== undefined && (body === null || typeof body !== 'object' || Array.isArray(body))) throw new Error('bad body')
        for (const key of Object.keys(body ?? {})) if (!lines.some((l) => l.field === key)) throw new Error('body field not shown: ' + key)
      }
      const t = now()
      const card: WebCard = { id: randomBytes(16).toString('base64url'), sub, kind, title,
        lines: lines.map(({ label, before, after }) => ({ label, ...(before !== undefined && { before }), after })),
        calls: calls.map(({ method, path, body }) => ({ method, path, body: body ?? {} })), createdAt: t, expiresAt: t + ttlMs, state: 'open' }
      byPerson.set(sub, [...open(sub), card].slice(-max))
      return { id: card.id, expiresAt: card.expiresAt }
    },
    get: (sub: string, id: string): WebCard | null => open(sub).find((c) => c.id === id) ?? null,
    // Marks the card used before returning, with no await in between: two confirms at once run it once.
    take(sub: string, id: string): WebCard | null { const c = open(sub).find((x) => x.id === id); if (!c) return null; c.state = 'used'; return c },
    drop(sub: string, id: string): boolean { const c = open(sub).find((x) => x.id === id); if (!c) return false; c.state = 'dropped'; return true },
  }
}
