// SPDX-License-Identifier: Apache-2.0
// Unsaved edits of one application open in several tabs: each tab writes its own slot, and takes over one it found.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tabSlots } from '../model/draft-slots.ts'

function memory() {
  const data = new Map<string, string>()
  return { data, get length() { return data.size }, key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v) }, removeItem: (k: string) => { data.delete(k) } }
}
const BASE = 'canvas.an.ung-dung+1'
const draft = (at: number, name = '') => JSON.stringify({ at, name })

test('two tabs never share a slot, and one cleaning up leaves the other alone', () => {
  const storage = memory()
  const [a, b] = [tabSlots(storage, BASE, memory()), tabSlots(storage, BASE, memory())]
  assert.notEqual(a.own, b.own)
  storage.setItem(a.own, draft(1)); a.wrote()
  storage.setItem(b.own, draft(2)); b.wrote()
  storage.removeItem(a.own); a.release()
  assert.deepEqual([...storage.data.keys()], [b.own])
})

test('a reload finds what this tab wrote first, a new tab finds the newest', () => {
  const [storage, session] = [memory(), memory()]
  const before = tabSlots(storage, BASE, session)
  storage.setItem(before.own, draft(1)); before.wrote()
  storage.setItem(BASE + '~other', draft(9))
  storage.setItem(BASE, 'broken')
  storage.setItem(BASE + '2~x', draft(99))
  assert.deepEqual(tabSlots(storage, BASE, session).found(), [before.own, BASE + '~other', BASE])
  assert.deepEqual(tabSlots(storage, BASE, memory()).found(), [BASE + '~other', before.own, BASE])
})

test('a slot taken over goes once this tab holds the work, unless its tab has written since', () => {
  const storage = memory()
  storage.setItem(BASE + '~old', draft(1))
  const a = tabSlots(storage, BASE, memory())
  a.take(BASE + '~old')
  storage.setItem(a.own, draft(2)); a.wrote()
  assert.equal(storage.getItem(BASE + '~old'), null)
  storage.setItem(BASE + '~live', draft(3))
  const b = tabSlots(storage, BASE, memory())
  b.take(BASE + '~live')
  storage.setItem(BASE + '~live', draft(4))
  b.release()
  assert.equal(storage.getItem(BASE + '~live'), draft(4))
})

test('blocked storage acts as an empty one', () => {
  const slots = tabSlots(null, BASE, null)
  assert.deepEqual(slots.found(), [])
  slots.take(BASE); slots.wrote(); slots.release()
})
