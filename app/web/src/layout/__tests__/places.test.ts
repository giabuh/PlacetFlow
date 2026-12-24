// SPDX-License-Identifier: Apache-2.0
// Where a page opens: at its top, unless the reader came back to it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlaces } from '../places.ts'

// A window that is as high as it was scrolled, with a history of entries.
function browser() {
  const entries: { state: object | null }[] = [{ state: null }]
  let at = 0, y = 0
  const history = { scrollRestoration: 'auto', get state() { return entries[at]!.state }, replaceState(state: object) { entries[at]!.state = state } }
  Object.assign(globalThis, { history, document: { activeElement: null, body: null, querySelectorAll: () => [] }, scrollTo: (_: number, to: number) => { y = to } })
  Object.defineProperty(globalThis, 'scrollY', { configurable: true, get: () => y })
  const places = createPlaces()
  let here = 'a'
  const go = async (to: string, form = false) => { places.leave(here); here = to; await places.arrive(to, () => {}, form) }
  return { scroll: (to: number) => { y = to }, y: () => y, link: (to: string, form?: boolean) => { entries.splice(at + 1, 9, { state: null }); at++; return go(to, form) }, back: (to: string, form?: boolean) => { at--; return go(to, form) } }
}

test('a link back to the list finds the old place; a new form starts at its top, also when a form was the page before', async () => {
  const b = browser()
  b.scroll(300)
  await b.link('form', true)
  assert.equal(b.y(), 0)
  b.scroll(700)
  await b.link('request')
  await b.link('form', true)
  assert.equal(b.y(), 0, 'Sửa và gửi lại')
  b.scroll(500)
  await b.link('request')
  await b.back('form', true)
  assert.equal(b.y(), 500, 'the Back of the browser')
  await b.link('list')
  b.scroll(200)
  await b.link('row')
  await b.link('list')
  assert.equal(b.y(), 200)
})
