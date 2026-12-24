// SPDX-License-Identifier: Apache-2.0
// Where the reader stands when a page opens. A new page starts at its top, with the focus on its heading, so a screen reader says where it
// is. Going back finds the row that was opened, at the height the page had. Kept in memory only, by address.
export type Places = {
  // Before the page at `from` leaves the screen.
  leave: (from: string) => void
  // The page at `to` is on screen. heading: puts the focus on its name. form: opened by a link it is a new start, also when it was the page
  // before; only the Back of the browser finds the old place.
  arrive: (to: string, heading: () => void, form?: boolean) => Promise<void>
  // The address changed but the page did not (a filter).
  stay: () => void
}

const TRIES = 20
const WAIT = 100

export function createPlaces(): Places {
  const kept = new Map<string, { y: number; mark: string | null }>()
  let last: string | null = null // the page left last, and the one left before it
  let before: string | null = null
  let left: Element | null = null // what had the focus on the page left last
  const active = () => document.activeElement
  // An entry of the history that was visited before carries this sign; a new one does not.
  const visited = () => !!(history.state as { placetflow?: boolean } | null)?.placetflow
  const sign = () => history.replaceState({ ...history.state as object | null, placetflow: true }, '')
  const markOf = (el: Element | null): string | null => {
    const href = el?.getAttribute?.('href')
    return !el?.closest('main') ? null : el.id ? `[id="${CSS.escape(el.id)}"]` : href ? `main a[href="${CSS.escape(href)}"]` : null
  }
  // A list may hold a row twice, for wide screens and for phones: the one on screen counts.
  const find = (mark: string) => [...document.querySelectorAll<HTMLElement>(mark)].find((el) => el.getClientRects().length)
  // No window (a test): nothing to do.
  if (typeof history === 'undefined' || typeof document === 'undefined') return { leave() {}, arrive: async () => {}, stay() {} }
  history.scrollRestoration = 'manual'
  sign()

  return {
    stay: sign,
    leave(from) {
      before = last
      last = from
      left = active()
      kept.set(from, { y: scrollY, mark: markOf(left) })
    },
    async arrive(to, heading, form = false) {
      const back = visited() || (to === before && !form)
      sign()
      const place = back ? kept.get(to) : undefined
      const now = active()
      // The page may have put the focus somewhere itself, such as on its first field.
      if (now === left || !now || now === document.body || !now.closest('main')) heading()
      scrollTo(0, place?.y ?? 0)
      if (!place?.mark) return
      const start = active()
      // A list that is read again shows its rows a moment later, and a row is off while something loads. Whoever moved on meanwhile is
      // left alone.
      for (let i = 0; i < TRIES && active() === start; i++) {
        const row = find(place.mark)
        row?.focus({ preventScroll: true })
        if (row && active() === row) {
          scrollTo(0, place.y)
          const { top, bottom } = row.getBoundingClientRect()
          if (top < 0 || bottom > innerHeight) row.scrollIntoView({ block: 'center' })
          return
        }
        await new Promise((done) => setTimeout(done, WAIT))
      }
    },
  }
}
