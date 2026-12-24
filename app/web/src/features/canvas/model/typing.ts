// SPDX-License-Identifier: Apache-2.0
// The text boxes of the Canvas send their text when they are left, and redrawing one before that puts the old text back. So what
// comes from the server waits until the box being typed in is done. A box that only filters a list holds nothing to lose.
const TEXT = 'textarea, input:not([type=checkbox], [type=radio], [type=file], [type=button], [role=combobox], [type=search])'
const LOOK_AGAIN_MS = 150

export function watchTyping(doc: Document) {
  let box: Element | null = null
  const typed = (e: Event) => { const el = e.target as Element; if (el.matches?.(TEXT)) box = el }
  const sent = () => { box = null }
  doc.addEventListener('input', typed, true)
  doc.addEventListener('change', sent, true)
  // A box can also go away with its dialog, which tells nobody.
  const busy = () => !!box && box.isConnected && doc.activeElement === box
  return {
    async done(): Promise<void> { while (busy()) await new Promise((resolve) => { setTimeout(resolve, LOOK_AGAIN_MS) }) },
    stop() { sent(); doc.removeEventListener('input', typed, true); doc.removeEventListener('change', sent, true) },
  }
}
