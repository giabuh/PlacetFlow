// SPDX-License-Identifier: Apache-2.0
// A list the whole app reads (the tasks, one's requests, ...). Each stands alone: one that fails keeps its last answer and says so in its
// own place, and the others go on. Neither loaded nor failed: the first answer is still on its way, so nothing may be said about it.
// A page left open learns of what is new by itself (peek, whileSeen): quietly, and without moving the rows a person is reading.
import { shallowReactive } from 'vue'

export type SharedList<T> = {
  value: T
  loaded: boolean
  failed: string
  load: () => Promise<void>
  // Reads again without a sign of it: no error, no lock. hold: whether this answer would move what is on screen; it then waits in `news`.
  peek: (hold?: (shown: T, next: T) => boolean) => Promise<void>
  news: T | null
  showNews: () => void
}

export function sharedList<T>(read: () => Promise<T>, empty: T): SharedList<T> {
  let turn = 0
  let asking = 0
  const list: SharedList<T> = shallowReactive({
    value: empty, loaded: false, failed: '', news: null,
    async load() {
      const mine = ++turn
      asking++
      try {
        const value = await read()
        if (mine === turn) Object.assign(list, { value, loaded: true, failed: '', news: null })
      } catch (e) {
        // An older answer than the last one asked for says nothing any more.
        if (mine === turn) list.failed = (e as Error)?.message || 'Lỗi không rõ'
      } finally { asking-- }
    },
    async peek(hold) {
      if (asking) return
      const mine = turn
      try {
        const next = await read()
        if (mine !== turn) return
        if (list.loaded && hold?.(list.value, next)) list.news = next
        else Object.assign(list, { value: next, loaded: true, failed: '', news: null })
      } catch { /* the last answer stands; only a read that somebody asked for says that it failed */ }
    },
    showNews() {
      if (list.news !== null) Object.assign(list, { value: list.news, news: null })
    },
  })
  return list
}

type Row = { id: string }
// Rows that came or went move the others; a change inside a row does not.
export const otherRows = (shown: Row[], next: Row[]): boolean => shown.length > 0 && (shown.length !== next.length || shown.some((row, i) => row.id !== next[i]!.id))
export const newRows = (shown: Row[], next: Row[]): number => next.filter((row) => !shown.some((x) => x.id === row.id)).length

const EVERY = 60_000
const PAUSE = 5_000 // coming back to a window fires both events, and moving between two windows fires them again and again
// Calls `again` when the person comes back to the page, and once a minute while it is in sight. Returns a stop.
export function whileSeen(again: () => void, now = Date.now): () => void {
  let last = now()
  const ask = (least: number) => {
    if (document.visibilityState !== 'visible' || now() - last < least) return
    last = now()
    again()
  }
  const back = () => ask(PAUSE)
  const timer = setInterval(() => ask(EVERY - PAUSE), EVERY)
  addEventListener('focus', back)
  document.addEventListener('visibilitychange', back)
  return () => { clearInterval(timer); removeEventListener('focus', back); document.removeEventListener('visibilitychange', back) }
}

// Asks now, and every few seconds for a minute as long as something is still on its way. Returns a stop.
export function untilSettled(ask: () => void, moving: () => boolean, every = 5_000, times = 12): () => void {
  ask()
  const timer = setInterval(() => { if (times-- > 0 && moving()) ask(); else clearInterval(timer) }, every)
  return () => clearInterval(timer)
}
