// SPDX-License-Identifier: Apache-2.0
// The one-time-code cards of the MCP door: a prepare tool lays a card down for one person, the confirm tool picks it up
// once, within five minutes. A card is never read by another person, twice, or late.
// shortcut: cards live in this process's memory, a restart loses them; move to the database if the app ever runs as several processes.
import { randomBytes } from 'node:crypto'
import type { TheStore } from './types.ts'

export function createThe<T = unknown>({ now = Date.now, ttlMs = 300_000, max = 5 }: { now?: () => number; ttlMs?: number; max?: number } = {}): TheStore<T> {
  const byPerson = new Map<string, Array<{ ma: string; card: T; until: number }>>()
  return {
    dat(sub: string, card: T): string {
      const mine = (byPerson.get(sub) ?? []).filter((x) => x.until > now())
      const ma = randomBytes(4).toString('hex')
      mine.push({ ma, card, until: now() + ttlMs })
      byPerson.set(sub, mine.slice(-max))
      return ma
    },
    lay(sub: string, ma: string): T | null {
      const mine = (byPerson.get(sub) ?? []).filter((x) => x.until > now())
      byPerson.set(sub, mine)
      const i = mine.findIndex((x) => x.ma === ma && x.until > now())
      if (i < 0) return null
      const [{ card }] = mine.splice(i, 1)
      return card
    },
  }
}
