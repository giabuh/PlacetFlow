// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The queue in front of the AI (the only slow step): a few questions at once, a bounded wait, and a per-person rate, so many
// people asking together slow nobody down to nothing and one person cannot fill it. Rule answers never come here.
// shortcut: in memory, one app process; move to the database or Redis if the app ever runs as several replicas.
export const LIMITS = { running: 2, waiting: 20, perMinute: 5 }
const MINUTE = 60_000

export class Busy extends Error {
  // code: 'gioi-han' (this person asked too fast; retrySec until they may) or 'ban' (the queue is full).
  constructor(code, retrySec = null) {
    super(code)
    this.code = code
    this.retrySec = retrySec
  }
}

export function createQueue({ limits = LIMITS, now = Date.now } = {}) {
  let running = 0
  const waiting = []
  const recent = new Map()

  function admit(who) {
    const t = now()
    const times = (recent.get(who) ?? []).filter((x) => t - x < MINUTE)
    if (times.length >= limits.perMinute) throw new Busy('gioi-han', Math.ceil((MINUTE - (t - times[0])) / 1000))
    if (running >= limits.running && waiting.length >= limits.waiting) throw new Busy('ban')
    times.push(t)
    recent.set(who, times)
  }

  async function run(who, job) {
    admit(who)
    // A finishing job hands its slot straight to the next one, so a newcomer cannot slip in between.
    if (running < limits.running) running++
    else await new Promise((resolve) => waiting.push(resolve))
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
