// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Modal layer shared by UiDialog and QuickSearch: while open, the page behind (#app; the modal is teleported outside it)
// is inert so Tab cannot leave the modal, Esc is caught on the document before any other layer sees it, and closing
// gives focus back to the element that opened it (or the first control left in its row).
import { watch, nextTick, onBeforeUnmount } from 'vue'

export function useModal(open, { box, close }) {
  let active = false
  let opener = null
  let openerRow = null

  function onKey(event) {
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
    if (openerRow?.isConnected) openerRow.querySelector('button, a[href], input')?.focus()
  }

  watch(open, async (isOpen) => {
    if (!isOpen) {
      if (!active) return
      release()
      return giveFocusBack()
    }
    active = true
    opener = document.activeElement ?? null
    openerRow = opener?.closest?.('tr, li') ?? null
    const app = document.getElementById?.('app')
    if (app) app.inert = true
    document.addEventListener?.('keydown', onKey, true)
    await nextTick()
    ;(box.value?.querySelector?.('[data-autofocus]') ?? box.value?.querySelector?.('input, textarea, select') ?? box.value?.querySelector?.('[data-confirm]'))?.focus()
  }, { immediate: true, flush: 'post' })
  onBeforeUnmount(release)
}
