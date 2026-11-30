// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { debounce } from '../debounce.ts'

test('three schedules within 800 ms run the function once, 800 ms after the last', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let runs = 0
  const d = debounce(() => runs++, 800)
  d.schedule(); t.mock.timers.tick(500)
  d.schedule(); t.mock.timers.tick(500)
  d.schedule(); t.mock.timers.tick(799)
  assert.equal(runs, 0)
  t.mock.timers.tick(1)
  assert.equal(runs, 1)
})

test('cancel stops a scheduled run', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let runs = 0
  const d = debounce(() => runs++, 800)
  d.schedule(); d.cancel(); t.mock.timers.tick(2000)
  assert.equal(runs, 0)
})
