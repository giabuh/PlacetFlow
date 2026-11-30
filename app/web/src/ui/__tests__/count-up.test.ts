// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countUp } from '../count-up.ts'

test('without a frame clock the number lands on its value at once', () => {
  const seen: number[] = []
  countUp(0, 48, (n) => seen.push(n))
  assert.deepEqual(seen, [48])
})

test('with a frame clock it eases from the old value to the new one and ends exactly on it', () => {
  const frames: FrameRequestCallback[] = []
  globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length }
  globalThis.cancelAnimationFrame = () => {}
  try {
    const seen: number[] = []
    countUp(10, 20, (n) => seen.push(n), { ms: 100 })
    const t0 = performance.now()
    frames.shift()!(t0 + 50)
    frames.shift()!(t0 + 200)
    assert.ok(seen[0] > 10 && seen[0] < 20)
    assert.equal(seen.at(-1), 20)
    assert.equal(frames.length, 0)
  } finally {
    delete (globalThis as Partial<typeof globalThis>).requestAnimationFrame
    delete (globalThis as Partial<typeof globalThis>).cancelAnimationFrame
  }
})
