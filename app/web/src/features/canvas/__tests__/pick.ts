// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Drives a UiSelect in the fake DOM (its id is on the button; the list is teleported to body): open, read or click an option by label.
import assert from 'node:assert/strict'

const text = (n) => n.text + n.children.map(text).join('')
const items = (page) => {
  const found = []
  const walk = (n) => { if (n.props.role === 'option') found.push(n); n.children.forEach(walk) }
  walk(page.find((p) => p.role === 'listbox'))
  return found
}
async function open(page, id) {
  page.need(id).props.onClick()
  await page.settle()
}
export async function pick(page, id, label) {
  await open(page, id)
  const li = items(page).find((n) => text(n).trim() === label)
  assert.ok(li, `no option ${label} in ${id}`)
  li.props.onClick()
  await page.settle()
}
// Labels of the options, in order; the list is closed again.
export async function labels(page, id) {
  await open(page, id)
  const all = items(page).map((n) => text(n).trim())
  page.need(id).props.onClick()
  await page.settle()
  return all
}
// What the closed button shows.
export const shown = (page, id) => text(page.need(id)).trim()
