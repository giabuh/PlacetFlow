// SPDX-License-Identifier: Apache-2.0
// Esc in an open dropdown closes only the dropdown; a second Esc closes the dialog. Real Event objects go through
// the document's capture listeners (as in a browser) before reaching the focused control's own keydown handler.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc, type MountSfcOptions } from '../../../dev/mount-sfc.mts'
import { useModal } from '../modal.ts'

const options = [{ value: 'a', label: 'Một' }, { value: 'b', label: 'Hai' }]
const ROLES = [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]
const OUT = { name: 'cap', type: 'string', label: 'Cấp duyệt', values: [] }

async function scenario(file: string, props: MountSfcOptions, trigger: string, focusId: string) {
  const page = await mountSfc(file, props)
  const capture: ((e: Event) => void)[] = []
  globalThis.document = {
    ...globalThis.document,
    addEventListener: (t: string, fn: EventListenerOrEventListenerObject, cap?: boolean | AddEventListenerOptions) => { if (t === 'keydown' && cap) capture.push(fn as (e: Event) => void) },
    removeEventListener: (t: string, fn: EventListenerOrEventListenerObject) => { const i = capture.indexOf(fn as (e: Event) => void); if (i >= 0) capture.splice(i, 1) },
    querySelector: (sel: string) => (page.find((p) => p['aria-haspopup'] && p['aria-expanded'] === true) ? {} as Element : null),
  } as Document
  let closed = 0
  const open = ref(true)
  useModal(open, { box: ref(null), close: () => { closed++; open.value = false } })
  await page.settle()
  const esc = async () => {
    const e = new Event('keydown', { cancelable: true }) as Event & { key: string }; e.key = 'Escape'
    for (const fn of [...capture]) { fn(e); if (e.cancelBubble) break }
    if (!e.cancelBubble) (page.need(focusId).props.onKeydown as (e: Event) => void)(e)
    await page.settle()
  }
  await page.click(trigger); await page.settle()
  return { page, esc, closed: () => closed }
}

test('UiSelect: Esc closes the popup, not the dialog; a second Esc closes the dialog', async () => {
  const { page, esc, closed } = await scenario('ui/UiSelect.vue', { spec: null, id: 's', options, modelValue: 'a' }, 's', 's')
  assert.equal(page.need('s').props['aria-expanded'], true)
  await esc()
  assert.equal(page.need('s').props['aria-expanded'], false)
  assert.equal(closed(), 0)
  await esc()
  assert.equal(closed(), 1)
})

test('ValuePicker: Esc closes the popup, not the dialog; a second Esc closes the dialog', async () => {
  const { page, esc, closed } = await scenario('features/canvas/forms/ValuePicker.vue', { id: 'p', output: OUT, roles: ROLES, fieldChoices: [], dataVars: [], modelValue: '' }, 'p', 'p-q')
  assert.ok(page.el('p-q'))
  await esc()
  assert.equal(page.el('p-q'), null)
  assert.equal(closed(), 0)
  await esc()
  assert.equal(closed(), 1)
})

test('a dialog its page takes away gives the focus back, unless something else was given it meanwhile', async (t) => {
  let back = 0
  const opener = { isConnected: true, closest: () => null, focus: () => { back++ } }
  let active: unknown
  let held = globalThis.document
  // Every mount sets a document of its own; the focused element stays under the control of this test.
  Object.defineProperty(globalThis, 'document', { configurable: true, get: () => held,
    set: (d: Document) => { held = Object.defineProperty(d, 'activeElement', { configurable: true, get: () => active }) } })
  t.after(() => Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: held }))
  for (const moved of [false, true]) {
    back = 0
    active = opener
    const page = await mountSfc('ui/UiDialog.vue', { open: true, title: 'Hỏi' })
    active = moved ? {} : document.body
    page.unmount()
    assert.equal(back, moved ? 0 : 1)
  }
})

test('a sheet above a dialog: Esc closes the sheet alone, and the dialog below is out of reach until then', async () => {
  const app = { inert: false }, keys: ((e: Event) => void)[] = []
  const page = await mountSfc('ui/UiDialog.vue', { open: false, title: 'Nền' })
  globalThis.document = { ...globalThis.document, getElementById: (id: string) => (id === 'app' ? app : null), querySelector: () => null,
    addEventListener: (_: string, fn: (e: Event) => void) => { keys.push(fn) }, removeEventListener: (_: string, fn: (e: Event) => void) => { keys.splice(keys.indexOf(fn), 1) } } as unknown as Document
  const layer = () => { const open = ref(false), box = ref({ inert: false } as HTMLElement); useModal(open, { box, close: () => { open.value = false } }); return { open, box } }
  const below = layer(), above = layer()
  below.open.value = true
  await page.settle()
  above.open.value = true
  await page.settle()
  assert.deepEqual([app.inert, below.box.value.inert, above.box.value.inert], [true, true, false])
  const esc = async () => { const e = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }); for (const fn of [...keys]) fn(e); await page.settle() }
  await esc()
  assert.deepEqual([above.open.value, below.open.value, below.box.value.inert, app.inert], [false, true, false, true])
  await esc()
  assert.deepEqual([below.open.value, app.inert, keys.length], [false, false, 0])
})
