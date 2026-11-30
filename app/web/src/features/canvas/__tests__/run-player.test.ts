// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlayer, type PlayerOptions, type PlayerState } from '../model/run-player.ts'

const steps = [{ node: 'a', edge: 'e1' }, { node: 'b', edge: 'e2' }, { node: 'c', edge: null }]

// Manual clock: run(ms) advances time in 10 ms frames and fires the queued raf callback each frame.
function rig(opts: PlayerOptions = {}, len: Record<string, number> = { e1: 900, e2: 900 }) {
  let t = 0
  let cb: (() => void) | null = null
  const log: PlayerState[] = []
  const p = createPlayer(steps, { ...opts, now: () => t, raf: (f) => { cb = f }, edgeLength: (id) => len[id!], onChange: (s) => log.push(s) })
  const run = (ms: number): void => { for (let i = 0; i < ms / 10; i++) { t += 10; const f = cb; cb = null; f?.() } }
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

test('restart and stop-then-play keep a single loop', () => {
  let t = 0
  const q: (() => void)[] = []
  let emits = 0
  const p = createPlayer(steps, { now: () => t, raf: (f) => q.push(f), edgeLength: () => 900, onChange: () => { emits++ } })
  const frame = () => { t += 10; q.splice(0).forEach((f) => f()) }
  p.play(); frame()
  p.restart(); frame()
  p.stop(); p.play(); frame()
  emits = 0
  frame(); frame()
  assert.equal(q.length, 1)
  assert.equal(emits, 2)
})

test('setSpeed mid-phase keeps progress', () => {
  const { p, run } = rig()
  p.play(); run(180) // 40% of the 450 ms pulse
  const before = p.state().progress
  assert.ok(Math.abs(before - 0.4) < 1e-9)
  p.setSpeed(2)
  assert.ok(Math.abs(p.state().progress - 0.4) < 1e-9)
  run(100) // 225 ms left at x2... pulse lasts 225 ms, 90 elapsed
  assert.ok(Math.abs(p.state().progress - (90 + 100) / 225) < 1e-9)
})

test('empty steps are done at once; a single step pulses then is done', () => {
  const e = createPlayer([], { now: () => 0, raf: () => {} })
  e.play()
  assert.equal(e.state().done, true)
  let t = 0
  let cb: (() => void) | undefined
  const one = createPlayer([{ node: 'a', edge: null }], { now: () => t, raf: (f) => { cb = f } })
  one.play()
  t = 440; cb!()
  assert.equal(one.state().done, false)
  t = 460; cb!()
  assert.deepEqual([one.state().done, one.state().index], [true, 0])
})

test('restart after done plays again', () => {
  const { p, run } = rig()
  p.play(); run(4000)
  assert.equal(p.state().done, true)
  p.restart(); run(100)
  assert.deepEqual([p.state().done, p.state().index, p.state().phase], [false, 0, 'pulse'])
  run(400)
  assert.equal(p.state().phase, 'travel')
})

test('pause mid-travel freezes progress', () => {
  const { p, run } = rig()
  p.play(); run(950) // 500 ms into the 1000 ms travel
  p.pause()
  const at = p.state().progress
  run(2000)
  assert.equal(p.state().progress, at)
  p.resume(); run(100)
  assert.ok(p.state().progress > at)
})
