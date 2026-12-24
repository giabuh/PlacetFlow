// SPDX-License-Identifier: Apache-2.0
// What the person has just done, said where they land next (DoneNote.vue) and kept until they go on to another page.
import { ref } from 'vue'

export type Done = {
  text: string
  detail?: string
  approved?: string // the case it was about, when it goes on after an approval: where to is read from the list of what was handled
  left?: { title: string; why: string; href?: string }[] // of several, those that were not done
  applyNow?: { view: string; ticket: number } // a data source whose approved changes could go through without asking
  seen?: boolean
}
export const done = ref<Done | null>(null)
export const sayDone = (what: Done): void => { done.value = what }
// The page changed: what was already read there goes.
export const passDone = (): void => { if (done.value?.seen) done.value = null }
