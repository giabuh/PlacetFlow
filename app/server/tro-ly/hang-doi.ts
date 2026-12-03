// SPDX-License-Identifier: Apache-2.0
// The queue in front of the AI (the only slow step): a few questions at once, a bounded wait, and a per-person rate, so many
// people asking together slow nobody down to nothing and one person cannot fill it. Rule answers never come here.
// shortcut: in memory, one app process; move to the database or Redis if the app ever runs as several replicas.
import type { AiQueue, BusyCode, QueueLimits } from './types.ts'

export const LIMITS: QueueLimits = { running: 2, waiting: 20, perMinute: 5 }
const MINUTE = 60_000

export class Busy extends Error {
  declare code: BusyCode
  declare retrySec: number | null

  // code: 'gioi-han' (this person asked too fast; retrySec until they may) or 'ban' (the queue is full).
  constructor(code: BusyCode, retrySec: number | null = null) {
    super(code)
    this.code = code
    this.retrySec = retrySec
  }
}

export function createQueue({ limits = LIMITS, now = Date.now }: { limits?: QueueLimits; now?: () => number } = {}): AiQueue {
  let running = 0
  const waiting: Array<() => void> = []
  const recent = new Map<string, number[]>()

  function admit(who: string): void {
    const t = now()
    const times = (recent.get(who) ?? []).filter((x) => t - x < MINUTE)
    if (times.length >= limits.perMinute) throw new Busy('gioi-han', Math.ceil((MINUTE - (t - times[0])) / 1000))
    if (running >= limits.running && waiting.length >= limits.waiting) throw new Busy('ban')
    times.push(t)
    recent.set(who, times)
  }

  async function run<T>(who: string, job: () => T | Promise<T>): Promise<T> {
    admit(who)
    // A finishing job hands its slot straight to the next one, so a newcomer cannot slip in between.
    if (running < limits.running) running++
    else await new Promise<void>((resolve) => waiting.push(resolve))
    try {
      return await job()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }

  return { run, size: () => ({ running, waiting: waiting.length }) }
}
