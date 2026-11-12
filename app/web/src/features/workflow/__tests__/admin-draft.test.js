// SPDX-License-Identifier: Apache-2.0
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { NAVIGATE, RUN, RELOAD } from '../../../core/run.js'
import { newGraph } from '../../canvas/model/blocks.js'

const KEY = 'placetflow.canvas.an.+moi'
const stored = (name = 'Của tôi') => { const g = newGraph({ managers: [] }); return JSON.stringify({ graph: { ...g, process: { ...g.process, name } }, baseVersion: null }) }

const items = new Map()
globalThis.localStorage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) }
afterEach(() => items.clear())

async function open() {
  const navigated = []
  const page = await mountSfc('features/workflow/Admin.vue', {
    spec: null, username: 'an', roles: [], busy: '',
    provide: { [NAVIGATE]: (...a) => navigated.push(a), [RUN]: async () => {}, [RELOAD]: ref(0) },
  })
  return { page, navigated }
}

test('no draft: "Tạo quy trình" goes straight to the canvas', async () => {
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  assert.deepEqual(navigated, [['canvas']])
  assert.ok(!page.text.includes('Có bản nháp'))
})

test('a draft asks first and nothing moves until the person answers', async () => {
  items.set(KEY, stored())
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  assert.ok(page.text.includes('Có bản nháp chưa triển khai'))
  assert.ok(page.text.includes('Của tôi'))
  assert.deepEqual(navigated, [])
  assert.ok(items.has(KEY))
})

test('"Vẽ tiếp bản nháp" opens the canvas on the draft and keeps it', async () => {
  items.set(KEY, stored())
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  await page.press('Vẽ tiếp bản nháp')
  assert.deepEqual(navigated, [['canvas', {}, { nhap: 'tiep' }]])
  assert.ok(items.has(KEY))
})

test('"Bỏ nháp, tạo mới" clears the draft and opens the canvas start screen', async () => {
  items.set(KEY, stored())
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  await page.press('Bỏ nháp, tạo mới')
  assert.deepEqual(navigated, [['canvas']])
  assert.equal(items.has(KEY), false)
})
