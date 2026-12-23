// SPDX-License-Identifier: Apache-2.0
// Modal layer shared by UiDialog, UiSheet and QuickSearch: while open, the page behind (#app; the modal is teleported outside it)
// is inert so Tab cannot leave the modal, Esc is caught on the document before any other layer sees it, and closing
// gives focus back to the element that opened it (or the first control left in its row).
import { watch, nextTick, onBeforeUnmount, type Ref, type WatchSource } from 'vue'

export function useModal(open: WatchSource<boolean | undefined>, { box, close }: { box: Ref<HTMLElement | null>; close: () => void }): void {
  let active = false
  let opener: HTMLElement | null = null
  let openerRow: Element | null = null

  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    // An open dropdown/popup inside the dialog gets this Esc first (its own handler closes it); the next one closes the dialog.
    if (document.querySelector?.('[aria-haspopup][aria-expanded="true"]')) return
    event.stopPropagation()
    event.preventDefault()
    close()
  }
  function release() {
    if (!active) return
    active = false
    const app = document.getElementById?.('app')
    if (app) app.inert = false
    document.removeEventListener?.('keydown', onKey, true)
  }
  function giveFocusBack() {
    if (opener?.isConnected) return opener.focus()
    if (openerRow?.isConnected) openerRow.querySelector<HTMLElement>('button, a[href], input')?.focus()
  }

  watch(open, async (isOpen) => {
    if (!isOpen) {
      if (!active) return
      release()
      return giveFocusBack()
    }
    active = true
    opener = document.activeElement as HTMLElement | null ?? null
    openerRow = opener?.closest?.('tr, li') ?? null
    const app = document.getElementById?.('app')
    if (app) app.inert = true
    document.addEventListener?.('keydown', onKey, true)
    await nextTick()
    // The first field that can be typed in, else the safe button, else the title: something in the dialog always has the focus.
    const pick = (sel: string) => box.value?.querySelector?.<HTMLElement>(sel)
    ;(pick('[data-autofocus]') ?? pick('input:not(:disabled), textarea:not(:disabled), select:not(:disabled)') ?? pick('[data-confirm]:not(:disabled)') ?? pick('[data-dialog-title]'))?.focus()
  }, { immediate: true, flush: 'post' })
  // A dialog its page simply takes away closes here. Whatever was given the focus meanwhile keeps it.
  onBeforeUnmount(() => {
    if (!active) return
    const now = document.activeElement
    release()
    if (!now || now === document.body || box.value?.contains?.(now)) giveFocusBack()
  })
}
