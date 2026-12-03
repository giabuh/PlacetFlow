// SPDX-License-Identifier: Apache-2.0
// Drives a UiSelect in the fake DOM (its id is on the button; the list is teleported to body): open, read or click an option by label.
import assert from 'node:assert/strict'
import type { MountedElement, MountedPage } from '../../../../dev/mount-sfc.mts'

type ClickableEl = MountedElement & { props: { onClick: () => void; role?: string } }

const text = (n: MountedElement): string => n.text + n.children.map(text).join('')
const items = (page: MountedPage): ClickableEl[] => {
  const found: ClickableEl[] = []
  const walk = (n: MountedElement) => { if (n.props.role === 'option') found.push(n as ClickableEl); n.children.forEach(walk) }
  walk(page.find((p) => p.role === 'listbox')!)
  return found
}
async function open(page: MountedPage, id: string) {
  (page.need(id).props.onClick as () => void)()
  await page.settle()
}
export async function pick(page: MountedPage, id: string, label: string) {
  await open(page, id)
  const li = items(page).find((n) => text(n).trim() === label)
  assert.ok(li, `no option ${label} in ${id}`)
  li.props.onClick()
  await page.settle()
}
// Labels of the options, in order; the list is closed again.
export async function labels(page: MountedPage, id: string): Promise<string[]> {
  await open(page, id)
  const all = items(page).map((n) => text(n).trim());
  (page.need(id).props.onClick as () => void)()
  await page.settle()
  return all
}
// What the closed button shows.
export const shown = (page: MountedPage, id: string): string => text(page.need(id)).trim()
