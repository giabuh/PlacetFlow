// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRun } from '../run.ts'

const state = () => ({ busy: { value: '' }, error: { value: '' } })
const deferred = () => { let done!: () => void; const promise = new Promise<void>((r) => { done = r }); return { promise, done } }

test('busy stays set until the outermost run ends', async () => {
  const s = state()
  const run = createRun(s)
  let during
  await run('Đang lưu…', async () => {
    await run('Đang tải…', async () => {})
    during = s.busy.value
  })
  assert.notEqual(during, '')
  assert.equal(s.busy.value, '')
})

test('overlapping runs keep busy until both end, and keep each other\'s error', async () => {
  const s = state()
  const run = createRun(s)
  const a = deferred()
  const first = run('a', () => a.promise)
  await run('b', async () => { throw new Error('Lỗi b') })
  assert.equal(s.busy.value, 'b')
  assert.equal(s.error.value, 'Lỗi b')
  a.done()
  await first
  assert.equal(s.busy.value, '')
  assert.equal(s.error.value, 'Lỗi b')
})
