// SPDX-License-Identifier: Apache-2.0
// Opens a file that must be fetched first. A browser lets a press open a tab, not an answer that comes later: the tab is made in the
// press and filled when the file is there. Call open straight from the handler, before anything is awaited.
import { onBeforeUnmount, ref } from 'vue'
import { saveBlob } from './pdf.ts'

const DRAWN = /^(application\/pdf|image\/(png|jpeg))$/

export function useOpenFile() {
  // The file whose tab the browser refused, and where it is: BlockedTab.vue tells it, with a link.
  const blocked = ref<{ id: string; url: string } | null>(null)
  const empty = new Set<Window>()
  let gone = false
  const drop = () => { if (blocked.value) URL.revokeObjectURL(blocked.value.url); blocked.value = null }
  onBeforeUnmount(() => { gone = true; for (const tab of empty) tab.close(); drop() })

  // A failure closes the empty tab and is thrown on: the screen says it in its own way.
  async function open(id: string, name: string, read: () => Promise<Blob>): Promise<void> {
    drop()
    // A text file is always saved, so it gets no tab.
    const tab = /\.txt$/i.test(name) ? null : window.open('', '_blank')
    if (tab) { empty.add(tab); tab.opener = null; tab.document.title = name }
    try {
      const blob = await read()
      if (gone) return
      if (!DRAWN.test(blob.type)) { tab?.close(); saveBlob(blob, name); return }
      // Closed by the person meanwhile: they no longer want it.
      if (tab?.closed) return
      const url = URL.createObjectURL(blob)
      if (!tab) { drop(); blocked.value = { id, url }; return }
      tab.location.href = url
      setTimeout(() => URL.revokeObjectURL(url), 60_000)?.unref?.()
    } catch (e) {
      tab?.close()
      throw e
    } finally {
      if (tab) empty.delete(tab)
    }
  }
  return { blocked, open }
}
