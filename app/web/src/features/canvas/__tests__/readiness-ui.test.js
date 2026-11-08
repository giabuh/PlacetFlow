// SPDX-License-Identifier: Apache-2.0
// The readiness checklist: the status chip counts what is left to do, and each row names its block.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'

const STATUS = 'features/canvas/components/StatusBar.vue'
const LIST = 'features/canvas/components/FindingList.vue'
const err = (m) => ({ severity: 'error', code: 'e', message: m })
const warn = { severity: 'warning', code: 'not-found-unhandled', node: 'a', var: 'v', message: 'Cảnh báo' }

test('StatusBar: only errors are jobs left; warnings do not make it contradict itself', async () => {
  const page = await mountSfc(STATUS, { findings: [err('A'), err('B'), warn], answered: true })
  assert.equal(page.need('c-todo').text.trim(), 'Còn 2 việc trước khi triển khai')
  assert.ok(!/Sẵn sàng triển khai/.test(page.text))
})

test('StatusBar: warnings alone are ready, with a separate "N lưu ý" button that opens the list', async () => {
  const opened = []
  const page = await mountSfc(STATUS, { findings: [warn], answered: true, onOpen: () => opened.push(1) })
  assert.match(page.text, /Sẵn sàng triển khai/)
  assert.doesNotMatch(page.text, /Còn \d+ việc/)
  assert.equal(page.need('c-todo').text.trim(), '1 lưu ý')
  await page.click('c-todo')
  assert.equal(opened.length, 1)
})

test('StatusBar: no findings is ready and shows no chip', async () => {
  const page = await mountSfc(STATUS, { findings: [], answered: true })
  assert.ok(!page.el('c-todo'))
  assert.match(page.text, /Sẵn sàng triển khai/)
})

test('FindingList: rows name their block, lead there, and offer the fix', async () => {
  const fixed = { severity: 'error', code: 'e', node: 'a', message: 'Thiếu nhóm duyệt', fix: { id: 'f', label: 'Gợi ý', ops: [{ op: 'removeEdge', id: 'f1' }] } }
  const graph = { nodes: [{ id: 'a', name: 'Duyệt hồ sơ' }] }
  const ev = []
  const page = await mountSfc(LIST, { findings: [warn, fixed], graph, onPick: (f) => ev.push(f.message), onFix: (o) => ev.push(o) })
  assert.match(page.text, /Duyệt hồ sơ/)
  assert.match(page.text, /Đi tới/)
  assert.match(page.text, /Sửa giúp tôi/)
  assert.equal(page.need('c-finding-0').props['aria-label'], 'Đi tới: Duyệt hồ sơ')
  assert.equal(page.need('c-finding-0-fix').props['aria-label'], 'Sửa giúp tôi: Gợi ý')
  assert.equal(page.need('c-finding-0-fix').props.title, 'Gợi ý')
  await page.click('c-finding-0')
  await page.click('c-finding-0-fix')
  assert.deepEqual(ev, ['Thiếu nhóm duyệt', [{ op: 'removeEdge', id: 'f1' }]])
})

test('FindingList: Esc and a click outside close it, a click on the status bar button does not', async () => {
  const listeners = {}
  // mountSfc assigns its own document: a setter that ignores it keeps this recorder.
  const recorder = { addEventListener: (n, f) => { listeners[n] = f }, removeEventListener: (n) => { delete listeners[n] } }
  Object.defineProperty(globalThis, 'document', { configurable: true, get: () => recorder, set() {} })
  try {
    const closed = []
    await mountSfc('features/canvas/components/FindingList.vue', { spec: null, findings: [], onClose: () => closed.push(1) })
    listeners.keydown({ key: 'Enter' })
    assert.equal(closed.length, 0)
    listeners.keydown({ key: 'Escape', defaultPrevented: true })
    assert.equal(closed.length, 0, 'a dialog above already took this Esc')
    recorder.querySelector = () => ({})
    listeners.keydown({ key: 'Escape' })
    assert.equal(closed.length, 0, 'a modal dialog is open')
    delete recorder.querySelector
    listeners.keydown({ key: 'Escape' })
    assert.equal(closed.length, 1)
    listeners.pointerdown({ target: { closest: () => ({}) } })
    assert.equal(closed.length, 1, 'the status bar button toggles it itself')
    listeners.pointerdown({ target: { closest: () => null } })
    assert.equal(closed.length, 2)
  } finally { delete globalThis.document }
})
