// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlayer } from '../model/run-player.js'

const steps = [{ node: 'a', edge: 'e1' }, { node: 'b', edge: 'e2' }, { node: 'c', edge: null }]

// Manual clock: run(ms) advances time in 10 ms frames and fires the queued raf callback each frame.
function rig(opts = {}, len = { e1: 900, e2: 900 }) {
  let t = 0
  let cb = null
  const log = []
  const p = createPlayer(steps, { ...opts, now: () => t, raf: (f) => { cb = f }, edgeLength: (id) => len[id], onChange: (s) => log.push(s) })
  const run = (ms) => { for (let i = 0; i < ms / 10; i++) { t += 10; const f = cb; cb = null; f?.() } }
  return { p, run, log }
}

test('pulse 450 ms, then travel by length (900 px = 1000 ms), then the next block', () => {
  const { p, run } = rig()
  p.play()
  run(440)
  assert.equal(p.state().phase, 'pulse')
  run(10)
  assert.equal(p.state().phase, 'travel')
  assert.equal(p.state().index, 0)
  run(500)
  assert.ok(Math.abs(p.state().progress - 0.5) < 0.02)
  run(500)
  assert.deepEqual([p.state().index, p.state().phase], [1, 'pulse'])
})

test('travel time is clamped to 350..1600 ms', () => {
  const short = rig({}, { e1: 10, e2: 10 })
  short.p.play(); short.run(450 + 340)
  assert.equal(short.p.state().index, 0)
  short.run(20)
  assert.equal(short.p.state().index, 1)
  const long = rig({}, { e1: 99999, e2: 1 })
  long.p.play(); long.run(450 + 1590)
  assert.equal(long.p.state().index, 0)
  long.run(20)
  assert.equal(long.p.state().index, 1)
})

test('ends done after the last pulse', () => {
  const { p, run } = rig()
  p.play()
  run(450 + 1000 + 450 + 1000 + 450 + 20)
  assert.equal(p.state().done, true)
  assert.equal(p.state().index, 2)
})

test('x2 halves the pulse and the travel', () => {
  const { p, run } = rig({ speed: 2 })
  p.play()
  run(230)
  assert.equal(p.state().phase, 'travel')
  run(500)
  assert.deepEqual([p.state().index, p.state().phase], [1, 'pulse'])
  p.setSpeed(1)
  run(200)
  assert.equal(p.state().phase, 'pulse')
})

test('pause freezes time, resume continues', () => {
  const { p, run } = rig()
  p.play(); run(200); p.pause()
  run(5000)
  assert.equal(p.state().paused, true)
  assert.equal(p.state().index, 0)
  assert.equal(p.state().phase, 'pulse')
  p.resume(); run(260)
  assert.equal(p.state().phase, 'travel')
})

test('step mode holds at every block until next()', () => {
  const { p, run } = rig({ step: true })
  p.play(); run(3000)
  assert.deepEqual([p.state().index, p.state().phase], [0, 'pulse'])
  p.next(); run(1010)
  assert.deepEqual([p.state().index, p.state().phase], [1, 'pulse'])
  run(3000)
  assert.equal(p.state().index, 1)
  p.next(); run(1010)
  assert.equal(p.state().index, 2)
  run(500)
  assert.equal(p.state().done, true)
})

test('next() is ignored while the dot is moving; leaving step mode releases the hold', () => {
  const { p, run } = rig()
  p.play(); run(500)
  p.next()
  assert.equal(p.state().phase, 'travel')
  const s = rig({ step: true })
  s.p.play(); s.run(1000)
  s.p.setStep(false); s.run(10)
  assert.equal(s.p.state().phase, 'travel')
})

test('reduced motion: no travel, one block per 600 ms', () => {
  const { p, run, log } = rig({ reduced: true })
  p.play(); run(590)
  assert.equal(p.state().index, 0)
  run(20)
  assert.equal(p.state().index, 1)
  run(600)
  assert.equal(p.state().index, 2)
  run(600)
  assert.equal(p.state().done, true)
  assert.ok(log.every((s) => s.phase !== 'travel'))
})

test('restart replays from the first block; stop ends the loop', () => {
  const { p, run } = rig()
  p.play(); run(3000)
  p.restart()
  assert.deepEqual([p.state().index, p.state().phase, p.state().paused], [0, 'pulse', false])
  run(100)
  p.stop(); run(2000)
  assert.equal(p.state().index, 0)
})
