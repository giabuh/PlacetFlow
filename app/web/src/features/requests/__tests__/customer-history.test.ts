// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, RELOAD, ROUTE } from '../../../core/run.ts'

const entry = { id: '1', course: 'Lớp A', received: '2026-12-01T00:00:00Z', heading: 'Đăng ký', revision: 1, state: 'received' }
async function text(callApi: () => Promise<object>) {
  const page = await mountSfc('features/requests/CustomerHistory.vue', { callApi, provide: { [RELOAD]: ref(0), [NAVIGATE]: () => {}, [ROUTE]: ref({ name: 'mine', params: {}, query: {} }) } } as Parameters<typeof mountSfc>[1])
  await page.settle()
  return page.text
}

test('nothing about enrollment shows where no enrollment application is in use and nothing was sent', async () => {
  assert.equal((await text(async () => ({ account: null, items: [] }))).trim(), '')
})

test('the account code shows when the server answers one, with or without earlier entries', async () => {
  assert.match(await text(async () => ({ account: 'tk-1', items: [] })), /tk-1/)
  const both = await text(async () => ({ account: 'tk-1', items: [entry] }))
  assert.match(both, /Lớp A/)
  assert.match(both, /tk-1/)
})

test('earlier entries show without a code once the application closed', async () => {
  const shown = await text(async () => ({ account: null, items: [entry] }))
  assert.match(shown, /Lớp A/)
  assert.doesNotMatch(shown, /Mã tài khoản/)
})

test('a failed load says so and offers another try', async () => {
  const shown = await text(async () => { throw new Error('mất kết nối') })
  assert.match(shown, /Chưa tải được/)
  assert.match(shown, /Tải lại/)
})
