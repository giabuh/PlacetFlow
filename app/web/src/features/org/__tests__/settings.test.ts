// SPDX-License-Identifier: Apache-2.0
// The organization page: saved only when something changed, kept over a look elsewhere, and it shows where a word is read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { RUN } from '../../../core/run.ts'
import { applyConfig, config } from '../../../core/terms.ts'

applyConfig({ orgName: 'Công ty Mẫu' })

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)
type Body = { orgName: string; phone: string; terms: Record<string, string> }
const sent: Body[] = []
const stored = () => ({ orgName: config.value.orgName, phone: config.value.phone, printNationalHeader: config.value.printNationalHeader, terms: config.value.terms })
;(globalThis as unknown as { __api: unknown }).__api = async (_: string, o: { method?: string; body?: Body } = {}) => {
  if (o.method !== 'PUT') return stored()
  sent.push(JSON.parse(JSON.stringify(o.body)))
  return { ...stored(), ...o.body, terms: Object.fromEntries(Object.entries(o.body!.terms).filter(([, v]) => v)) }
}
const open = async (setup = false) => { const page = await mountSfc('features/org/Settings.vue', { busy: '', setup, provide: { [RUN]: (_: string, fn: () => unknown) => fn() } }); for (let i = 0; i < 3; i++) await page.settle(); return page }
const type = async (page: MountedPage, id: string, value: string) => { (page.need(id).props['onUpdate:modelValue'] as (v: string) => void)(value); await page.settle() }
const save = async (page: MountedPage) => { (page.need('settings-form').props.onSubmit as (e: unknown) => void)({ preventDefault() {} }); for (let i = 0; i < 4; i++) await page.settle() }

test('saving is in sight and rests until something changed; what was typed is there after a look at another page, and can be dropped', async () => {
  const page = await open()
  assert.equal(page.need('settings-save').props.disabled, true)
  await type(page, 'settings-phone', '028 1234')
  assert.equal(page.need('settings-save').props.disabled, false)
  page.unmount()
  const again = await open()
  assert.equal(again.need('settings-phone').value, '028 1234')
  await again.click('settings-undo')
  assert.equal(again.need('settings-save').props.disabled, true)
  assert.equal(again.el('settings-undo'), null)
  again.unmount()
  assert.equal((await open()).need('settings-phone').value, config.value.phone)
})

test('while the organization has no telephone number the page says who misses it', async () => {
  const page = await open()
  assert.ok(page.el('settings-no-phone'))
  await type(page, 'settings-phone', '028 1234')
  await save(page)
  assert.equal(page.el('settings-no-phone'), null)
  page.unmount()
})

test('a word shows where it is read while it is typed, and is saved', async () => {
  const page = await open()
  await page.click('settings-wording')
  await type(page, 'settings-word-hoSo', 'phiếu')
  assert.match(page.text, /Theo dõi phiếu/)
  await save(page)
  assert.equal(sent.at(-1)!.terms.hoSo, 'phiếu')
  assert.equal(page.need('settings-save').props.disabled, true)
  assert.match(page.text, /phiếu/)
  page.unmount()
})

test('without a name nothing is sent; setting up from files is offered only to whoever may', async () => {
  const page = await open()
  const before = sent.length
  await type(page, 'settings-name', ' ')
  await save(page)
  assert.equal(sent.length, before)
  assert.match(page.text, /Nhập tên tổ chức\./)
  assert.equal(page.el('settings-setup'), null)
  await page.click('settings-undo')
  page.unmount()
  assert.ok((await open(true)).el('settings-setup'))
})
