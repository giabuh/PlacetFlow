// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

const mount = async (answer: () => Promise<unknown>) => {
  const page = await mountSfc('features/requests/UnitRegisters.vue', { task: 't 1', callApi: async (path: string) => { assert.equal(path, '/tasks/t%201/registers'); return answer() } })
  for (let i = 0; i < 4; i++) await page.settle()
  return page
}
const books = (n: number) => ({ unit: 'Phòng Kho vận', registers: Array.from({ length: n }, (_, i) => ({ id: 'so-' + i, name: 'Sổ ' + i })) })

test('one line links the registers of the sender\'s unit; many are cut with a way to the rest', async () => {
  const page = await mount(async () => books(2))
  assert.equal(page.text.replace(/\s+/g, ' ').trim(), 'Sổ của Phòng Kho vận: Sổ 0, Sổ 1')
  assert.ok(page.find((p) => p.href === '#/so-du-lieu/so-1'))
  assert.match((await mount(async () => books(8))).text, /Sổ 4, và 3 sổ khác/)
})
test('nothing stands there when there is none, or when it cannot be read', async () => {
  assert.equal((await mount(async () => ({ unit: null, registers: [] }))).text.trim(), '')
  assert.equal((await mount(async () => { throw new Error('mất mạng') })).text.trim(), '')
})
