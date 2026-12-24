// SPDX-License-Identifier: Apache-2.0
// A link that names one thing on a page (a bulletin card's button) lands on it: the page scrolls to the element and rings it
// for a moment, a table cell ringing its whole row. False when the element is not on the page (yet).
const RING = ['ring-2', 'ring-amber', 'ring-offset-2', 'rounded-card', 'transition-shadow']
// A table renders its cells twice (desktop rows, phone cards): the copy on screen wins over the hidden one.
const visibleById = (id: string): Element | null => [...document.querySelectorAll(`[id="${CSS.escape(id)}"]`)].find((el) => el.getClientRects().length) ?? document.getElementById(id)

export function showTarget(id: string, { ms = 3000 }: { ms?: number } = {}): boolean {
  const found = typeof document !== 'undefined' && visibleById(id)
  if (!found) return false
  const el = found.closest('tr') ?? found
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  el.classList.add(...RING)
  setTimeout(() => el.classList.remove(...RING), ms)
  return true
}

// As showTarget, but an element inside a folded section first opens it: a closed <details>, or a [hidden] part through the button that
// controls it.
export async function revealTarget(id: string): Promise<boolean> {
  const el = typeof document !== 'undefined' && document.getElementById(id)
  if (!el) return false
  for (let d = el.closest<HTMLDetailsElement>('details:not([open])'); d; d = d.parentElement?.closest<HTMLDetailsElement>('details:not([open])') ?? null) d.open = true
  const shut = el.closest('[hidden]')
  if (shut?.id) {
    document.querySelector<HTMLElement>(`[aria-controls~="${shut.id}"]`)?.click()
    await new Promise((r) => setTimeout(r, 80))
  }
  return showTarget(id)
}
