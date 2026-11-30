// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRunDriver, type RunDriverEdge, type RunDriverEnv, type RunDriverState } from '../model/run-driver.ts'
import type { Box, CanvasPoint, Viewport } from '../model/types.ts'

const steps = [{ node: 'a', edge: 'e1' }, { node: 'b', edge: null }]
const BOX: Record<string, Box> = { a: { x0: 0, y0: 0, x1: 96, y1: 96 }, b: { x0: 400, y0: 0, x1: 496, y1: 96 } }

// A manual clock: run(ms) advances 10 ms frames, firing the queued raf callback and due timers.
function rig(over: Partial<RunDriverEnv<number>> = {}) {
  let t = 0
  let cb: (() => void) | null = null
  const timers: ({ at: number; fn: () => void } | null)[] = []
  const log = { views: [] as Viewport[], dots: [] as (CanvasPoint | null)[], states: [] as RunDriverState[], times: [] as number[] }
  let view: Viewport = { x: 0, y: 0, zoom: 1 }
  const env: RunDriverEnv<number> = {
    getView: () => view, setView: (v) => { view = v; log.views.push(v); log.times.push(t) },
    canvas: () => ({ width: 1000, height: 600 }), fitZoom: () => 0.3,
    edge: (id) => (id === 'e1' ? { length: 900, at: (p) => ({ x: 96 + p * 300, y: 48 }), box: { x0: 96, y0: 40, x1: 400, y1: 56 } } : null),
    box: (id) => BOX[id] ?? null, rowBox: () => ({ y: 48, top: 0, bottom: 150 }), topInset: () => 60, reduced: () => false,
    onDot: (p) => log.dots.push(p), onState: (s) => log.states.push(s),
    now: () => t, raf: (f) => { cb = f },
    setTimeout: (fn, ms) => timers.push({ at: t + ms, fn }) - 1, clearTimeout: (i) => { timers[i] = null },
    ...over,
  }
  const run = (ms: number) => {
    for (let i = 0; i < ms / 10; i++) {
      t += 10
      const f = cb; cb = null; f?.()
      timers.forEach((x, k) => { if (x && x.at <= t) { timers[k] = null; x.fn() } })
    }
  }
  const lag = (ms: number) => { t += ms; const f = cb; cb = null; f?.() } // one frame that arrives late
  return { d: createRunDriver(env), run, lag, log, view: () => view, pending: () => cb !== null || timers.some(Boolean) }
}

test('the dot rides the edge while the player travels, and the camera follows it', () => {
  const { d, run, log } = rig()
  d.start(steps)
  run(450 + 500)
  const dot = log.dots.filter(Boolean).at(-1)!
  assert.ok(dot.x > 96 && dot.x < 396, 'between the two blocks')
  assert.ok(log.views.length > 0, 'the camera moved')
})

test('a person panning stops the camera but not the dot', () => {
  const { d, run, log } = rig()
  d.start(steps)
  run(200)
  d.userMoved()
  const n = log.views.length
  run(1500)
  assert.equal(log.views.length, n)
  assert.ok(log.dots.length > 0)
})

test('at the end it holds one second, then glides to the visited path below the card', () => {
  const { d, run, log } = rig()
  d.start(steps)
  run(450 + 1000 + 450 + 600) // pulse, travel, pulse on b
  assert.equal(log.states.at(-1)!.done, true)
  const n = log.views.length
  run(900)
  const following = log.views.length
  assert.ok(following > n, 'still following the dot during the first part of the hold')
  run(3000)
  const v = log.views.at(-1)!
  assert.ok(v.zoom <= 1 && v.zoom >= 0.6)
})

test('reduced motion: no dot, one jump per block', () => {
  const { d, run, log } = rig({ reduced: () => true })
  d.start(steps)
  run(1300)
  assert.ok(log.dots.every((p) => p === null))
  assert.ok(log.views.length >= 2)
})

test('focusNode follows that block for 2.5 s during a run', () => {
  const { d, run, log, view } = rig()
  d.start(steps)
  run(100)
  d.focusNode('b')
  run(600)
  assert.ok(view().x < 0, 'moved toward block b, which is far right')
  assert.equal(log.states[0].done, false)
})

test('pause, step and speed reach the player', () => {
  const { d, run, log } = rig()
  d.start(steps, { step: true })
  run(600)
  assert.equal(log.states.at(-1)!.stepMode, true)
  d.setSpeed(2)
  assert.equal(log.states.at(-1)!.speed, 2)
  d.pause()
  assert.equal(log.states.at(-1)!.paused, true)
})

// Frames that would run if anything were still queued.
const quiet = (r: ReturnType<typeof rig>, view = r.log.views.length) => { r.run(2000); assert.equal(r.log.views.length, view); assert.ok(!r.pending(), 'no timer left') }

test('stop during the one-second hold: no glide, no timer afterwards, and the state says done', () => {
  const r = rig()
  r.d.start(steps)
  r.run(450 + 1000 + 450 + 600)
  assert.equal(r.log.states.at(-1)!.done, true)
  r.d.stop()
  quiet(r)
  assert.deepEqual([r.log.states.at(-1)!.done, r.log.states.at(-1)!.stepMode], [true, false])
})

test('stop mid-run reports done and step mode off, so the step keys stand down', () => {
  const r = rig()
  r.d.start(steps, { step: true })
  r.run(600)
  assert.equal(r.log.states.at(-1)!.stepMode, true)
  r.d.stop()
  assert.deepEqual([r.log.states.at(-1)!.done, r.log.states.at(-1)!.stepMode], [true, false])
  r.d.next()
  quiet(r)
})

test('userMoved during the hold cancels the end glide', () => {
  const r = rig()
  r.d.start(steps)
  r.run(450 + 1000 + 450 + 600)
  r.d.userMoved()
  quiet(r)
})

test('a stop with no run says nothing', () => {
  const r = rig()
  r.d.stop()
  assert.equal(r.log.states.length, 0)
})

// Three steps along a straight row: the camera may only ever move by easing, so no frame jumps against the rest.
test('no single frame moves the camera far more than the typical frame, across three steps', () => {
  const geo = (x0: number): RunDriverEdge => ({ length: 600, at: (p) => ({ x: x0 + p * 300, y: 48 }), box: { x0, y0: 40, x1: x0 + 300, y1: 56 } })
  const three = [{ node: 'a', edge: 'e1' }, { node: 'b', edge: 'e2' }, { node: 'c', edge: null }]
  const boxes: Record<string, Box> = { a: { x0: 0, y0: 0, x1: 96, y1: 96 }, b: { x0: 400, y0: 0, x1: 496, y1: 96 }, c: { x0: 800, y0: 0, x1: 896, y1: 96 } }
  const r = rig({ edge: (id) => (({ e1: geo(96), e2: geo(496) } as Record<string, RunDriverEdge>)[id] ?? null), box: (id) => boxes[id] })
  r.d.start(three)
  r.run(450 * 3 + 700 * 2 + 300)
  const v = r.log.views
  // The first second is the camera easing in from wherever it was; the claim is about the steps after it.
  const moves = v.slice(61).map((p, i) => Math.hypot(p.x - v[i].x, p.y - v[i].y, (p.zoom - v[i].zoom) * 500))
  const typical = [...moves].filter((m) => m > 0.01).sort((a, b) => a - b)[Math.floor(moves.length / 2)]
  assert.ok(moves.length > 100)
  assert.ok(Math.max(...moves) <= 3 * typical, `max ${Math.max(...moves)} vs typical ${typical}`)
  // Whole run, easing-in included: a frame never moves the camera much more than the frame before it (a jump would).
  const all = v.slice(1).map((p, i) => Math.hypot(p.x - v[i].x, p.y - v[i].y, (p.zoom - v[i].zoom) * 500))
  const worst = Math.max(...all.slice(1).map((m, i) => Math.abs(m - all[i])))
  assert.ok(worst < 3, `a frame changed the camera speed by ${worst}px`)
})

// "Chạy lại" from the end of a run: the camera glides back to the start on the same easing, and one slow frame in the middle
// (the page re-rendering) does not turn into a leap.
test('restart glides back smoothly, even with one dropped frame', () => {
  const geo = (x0: number): RunDriverEdge => ({ length: 600, at: (p) => ({ x: x0 + p * 300, y: 48 }), box: { x0, y0: 40, x1: x0 + 300, y1: 56 } })
  const three = [{ node: 'a', edge: 'e1' }, { node: 'b', edge: 'e2' }, { node: 'c', edge: null }]
  const boxes: Record<string, Box> = { a: { x0: 0, y0: 0, x1: 96, y1: 96 }, b: { x0: 400, y0: 0, x1: 496, y1: 96 }, c: { x0: 800, y0: 0, x1: 896, y1: 96 } }
  const r = rig({ edge: (id) => (({ e1: geo(96), e2: geo(496) } as Record<string, RunDriverEdge>)[id] ?? null), box: (id) => boxes[id] })
  r.d.start(three)
  r.run(450 * 3 + 700 * 2 + 300 + 4000) // to the end and through the end glide
  const before = r.log.views.length
  r.d.restart()
  r.run(180)
  r.lag(90) // the page dropped about five frames here
  const v = r.log.views.slice(before)
  const moves = v.slice(1).map((p, i) => Math.hypot(p.x - v[i].x, p.y - v[i].y, (p.zoom - v[i].zoom) * 500))
  r.run(600)
  const w = r.log.views.slice(before)
  const ts = r.log.times.slice(before)
  // Speed in px per ms, so a frame the page dropped (which covers more time) is not mistaken for a leap.
  const speed = w.slice(1).map((p, i) => Math.hypot(p.x - w[i].x, p.y - w[i].y, (p.zoom - w[i].zoom) * 500) / Math.max(1, ts[i + 1] - ts[i]))
  assert.ok(moves.length > 5 && speed.length > 20)
  speed.slice(1, -1).forEach((m, i) => {
    const around = (speed[i] + speed[i + 2]) / 2
    if (around > 0.3) assert.ok(m <= 3 * around, `frame ${i + 1}: ${m} px/ms between ${speed[i]} and ${speed[i + 2]}`)
  })
})

test('the end-of-run glide is a timed tween: it starts from rest and ends at the target', () => {
  const geo = (x0: number): RunDriverEdge => ({ length: 600, at: (p) => ({ x: x0 + p * 300, y: 48 }), box: { x0, y0: 40, x1: x0 + 300, y1: 56 } })
  const three = [{ node: 'a', edge: 'e1' }, { node: 'b', edge: 'e2' }, { node: 'c', edge: null }]
  const boxes: Record<string, Box> = { a: { x0: 0, y0: 0, x1: 96, y1: 96 }, b: { x0: 400, y0: 0, x1: 496, y1: 96 }, c: { x0: 800, y0: 0, x1: 896, y1: 96 } }
  const r = rig({ edge: (id) => (({ e1: geo(96), e2: geo(496) } as Record<string, RunDriverEdge>)[id] ?? null), box: (id) => boxes[id] })
  r.d.start(three)
  while (!r.log.states.at(-1)?.done) r.run(10)
  const n = r.log.views.length
  const start = r.view()
  r.run(1000 + 800 + 200)
  const g = [start, ...r.log.views.slice(n)]
  const dist = (a: Viewport, b: Viewport) => Math.hypot(a.x - b.x, a.y - b.y, (a.zoom - b.zoom) * 500)
  const total = dist(start, g.at(-1)!)
  const moves = g.slice(1).map((p, i) => dist(p, g[i]))
  assert.ok(total > 100, 'it really moves')
  assert.ok(moves[0] + moves[1] < 0.1 * total, `the first frames moved ${moves[0] + moves[1]} of ${total}`)
  assert.ok(Math.max(...moves) < 0.25 * total, 'no frame covers a quarter of it')
})
