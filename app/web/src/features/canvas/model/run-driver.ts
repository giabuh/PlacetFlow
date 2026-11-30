// SPDX-License-Identifier: Apache-2.0
// Drives one animated run: the player, the dot and the camera (spec 2026-11-11 §4). Pure: the board hands in everything that
// touches the DOM or Vue Flow through `env`, so a test drives it with a fake clock.
//   env.getView() / setView({ x, y, zoom })   the viewport (screen = flow * zoom + translate)
//   env.canvas() -> { width, height }          env.fitZoom() the zoom that shows the whole graph
//   env.edge(id) -> { length, at(t 0..1) -> { x, y }, box } | null   the rendered path of an edge, flow coordinates
//   env.box(nodeId, viaEdge) -> { x0, y0, x1, y1 } | null  a block's body        env.rowBox() -> { y, top, bottom } the start block's row, names included
//   env.topInset() px reserved at the top (the result card)             env.reduced() -> bool
//   env.onDot(pt | null) / env.onState(state)  what to draw / what changed (index, phase, paused, stepMode, done, speed)
import { LABEL_H } from './geometry.ts'
import { createPlayer, type PlayerHandle, type PlayerPhase, type PlayerState, type PlayerStep } from './run-player.ts'
import { cameraTarget, endView, fitView, lerpView, type RowBox } from './run-camera.ts'
import type { Box, CanvasPoint, Viewport, ViewportSize } from './types.ts'

export type RunDriverEdge = {
  length: number
  at: (t: number) => CanvasPoint
  box?: Box | null
}

export type RunDriverState = {
  index: number
  phase: PlayerPhase
  paused: boolean
  stepMode: boolean
  done: boolean
  speed: number
}

export type RunDriverEnv<TTimer = ReturnType<typeof setTimeout>> = {
  getView: () => Viewport
  setView: (v: Viewport) => void
  canvas: () => ViewportSize
  fitZoom: () => number
  edge: (id: string) => RunDriverEdge | null
  box: (nodeId: string, viaEdge?: string | null) => Box | null
  rowBox: () => RowBox
  topInset: () => number
  reduced: () => boolean
  onDot: (pt: CanvasPoint | null) => void
  onState: (state: RunDriverState) => void
  now?: () => number
  raf?: (cb: () => void) => unknown
  setTimeout?: (fn: () => void, ms: number) => TTimer
  clearTimeout?: (id: TTimer) => void
}

export type RunDriver = {
  start: (list: PlayerStep[], opts?: { step?: boolean }) => void
  stop: () => void
  pause: () => void
  resume: () => void
  next: () => void
  setStep: (on: boolean) => void
  setSpeed: (n: number) => void
  restart: () => void
  userMoved: () => void
  focusNode: (id: string) => void
  focusPoint: (c: CanvasPoint) => void
  viewPath: () => void
  glideTo: (target: Viewport) => void
  state: () => PlayerState | null
}

const HOLD_MS = 1000
const FOCUS_MS = 2500
const RAMP_MS = 400 // the camera eases in: its first frames would otherwise cover most of the distance at once
const FRAME = 1000 / 60
const TWEEN_MS = 700 // a move that starts from rest (the end of a run, a fit, a pan to a block) is timed, so its speed starts and ends at 0
const inOutCubic = (k: number): number => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2)
const mix = (a: CanvasPoint, b: CanvasPoint, k: number): CanvasPoint => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
const smooth = (k: number): number => k * k * (3 - 2 * k)
const union = (boxes: Box[]): Box => ({ x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)) })

export function createRunDriver<TTimer = ReturnType<typeof setTimeout>>(env: RunDriverEnv<TTimer>): RunDriver {
  const now = env.now ?? (() => performance.now())
  const raf = env.raf ?? ((cb: () => void) => requestAnimationFrame(cb))
  const later = env.setTimeout ?? ((fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as TTimer)
  const unlater = env.clearTimeout ?? ((id: TTimer) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>))
  let steps: PlayerStep[] = []
  let player: PlayerHandle | null = null
  let following = false
  let speed = 1
  let seen = ''
  let lastIndex = -1
  let hold: TTimer | null = null
  let ended = false
  let focus: { pt: CanvasPoint; until: number } | null = null // { pt, until }: a log line was clicked, the camera follows that block for a moment
  let glideGen = 0
  let cur: Viewport | null = null // the view we last set: Vue Flow's own answer lags a frame behind setViewport
  let curAt = -Infinity
  let lastT = 0
  let rampAt = 0
  let pulseK = 0 // how far across its block the dot has gone; the player's own progress falls back to 0 while it waits for a step
  let pulseAt = -1

  // Ours while we are moving it every frame; Vue Flow's own once something else may have moved it since.
  const view = (): Viewport => (cur && now() - curAt < 100 ? cur : env.getView())
  const put = (v: Viewport): void => { cur = v; curAt = now(); env.setView(v) }
  // A split end is drawn as one copy per edge into it: the box asked for is the copy of the edge this run came in by.
  const via = (id: string): string | null => { const i = steps.findLastIndex((s) => s.node === id); return i > 0 ? steps[i - 1].edge : null }
  const centre = (id: string): CanvasPoint | null => { const b = env.box(id, via(id)); return b && { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 } }
  const full = (id: string): Box | null => { const b = env.box(id, via(id)); return b && { ...b, y1: b.y1 + LABEL_H } }
  // One continuous track: along an edge, then across the next block from where the edge ended to where the next edge starts, so the
  // camera, which follows this point, never sees it jump.
  const pointAt = (s: PlayerState): CanvasPoint | null => {
    const st = steps[s.index]
    if (!st) return null
    const e = st.edge && env.edge(st.edge)
    if (e && s.phase === 'travel') return e.at(s.progress)
    const depart = e ? e.at(0) : centre(st.node)
    const into = s.index > 0 && steps[s.index - 1].edge ? env.edge(steps[s.index - 1].edge!) : null
    return into && depart ? mix(into.at(1), depart, smooth(pulseK)) : depart
  }

  function glide(target: Viewport): void {
    const g = ++glideGen
    if (env.reduced()) return put(target)
    const from = view()
    const t0 = now()
    const tick = (): void => {
      if (g !== glideGen) return
      const k = Math.min(1, (now() - t0) / TWEEN_MS)
      const e = inOutCubic(k)
      put(k >= 1 ? target : { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, zoom: from.zoom + (target.zoom - from.zoom) * e })
      if (k < 1) raf(tick)
    }
    tick()
  }
  const place = (c: CanvasPoint, zoom: number): Viewport => { const k = env.canvas(); return { x: k.width / 2 - c.x * zoom, y: k.height / 2 - c.y * zoom, zoom } }

  function pathBoxes(): Box[] {
    const ids = [...new Set(steps.map((s) => s.node))]
    const boxes = ids.map(full).filter(Boolean as unknown as (b: Box | null) => b is Box)
    for (const s of steps) { const b = s.edge && env.edge(s.edge)?.box; if (b) boxes.push(b) }
    return boxes
  }
  const pathBox = (): Box | null => { const b = pathBoxes(); return b.length ? union(b) : null }
  function viewPath(): void {
    const box = pathBox()
    if (box) glide(fitView(box, env.canvas(), 50, env.topInset()))
  }
  function endOfRun(): void {
    const box = pathBox()
    const end = full(steps.at(-1)?.node!)
    if (box && end) glide(endView({ pathBox: box, endBox: end, canvas: env.canvas(), topInset: env.topInset() }))
  }

  function onPlayer(s: PlayerState): void {
    const key = [s.index, s.phase, s.paused, s.stepMode, s.done, speed].join()
    if (key !== seen) { seen = key; env.onState({ index: s.index, phase: s.phase, paused: s.paused, stepMode: s.stepMode, done: s.done, speed }) }
    const reduced = env.reduced()
    const t = now()
    // A frame the page dropped (a re-render at a step) must not become one big leap: the camera lags a little instead.
    const dt = Math.min(2 * FRAME, lastT ? t - lastT : FRAME)
    lastT = t
    if (s.index !== pulseAt) { pulseAt = s.index; pulseK = 0 }
    if (s.phase === 'pulse') pulseK = Math.max(pulseK, s.progress)
    const dot = reduced || s.done ? null : pointAt(s)
    env.onDot(dot)
    if (following && !reduced && dot) {
      if (focus && now() >= focus.until) focus = null
      // Frame-rate independent, and eased in at the start of a run.
      const ease = smooth(Math.min(1, (t - rampAt) / RAMP_MS))
      const f = (rate: number): number => (1 - (1 - rate) ** (dt / FRAME)) * ease
      put(lerpView(view(), cameraTarget({ dot: focus ? focus.pt : dot, row: env.rowBox(), canvas: env.canvas(), fitZoom: env.fitZoom() }), { pos: f(0.18), zoom: f(0.08) }))
    } else if (following && reduced && s.index !== lastIndex) {
      const c = centre(steps[s.index]?.node!)
      if (c) put(cameraTarget({ dot: c, row: env.rowBox(), canvas: env.canvas(), fitZoom: env.fitZoom() }))
    }
    lastIndex = s.index
    if (s.done && !ended && steps.length) { ended = true; hold = later(() => { hold = null; if (following) endOfRun() }, HOLD_MS) }
  }

  const api: RunDriver = {
    start(list, { step = false } = {}) {
      api.stop()
      steps = list
      following = true
      lastIndex = -1
      ended = false
      seen = ''
      cur = null
      lastT = 0
      pulseAt = -1
      rampAt = now()
      player = createPlayer(steps, {
        speed, step, reduced: env.reduced(), now, raf, onChange: onPlayer,
        edgeLength: (id) => env.edge(id!)?.length ?? 0,
      })
      player.play()
    },
    stop() {
      // Whoever listens (the board's step keys, the log's buttons) must not keep believing the run goes on.
      if (player) env.onState({ ...player.state(), done: true, paused: false, stepMode: false, speed })
      player?.stop()
      player = null
      glideGen++
      focus = null
      if (hold !== null) unlater(hold)
      hold = null
      env.onDot(null)
    },
    pause: () => player?.pause(),
    resume: () => player?.resume(),
    next: () => player?.next(),
    setStep: (on) => player?.setStep(on),
    setSpeed(n) { speed = n; player?.setSpeed(n); seen = ''; if (player) onPlayer(player.state()) },
    restart() {
      glideGen++
      focus = null
      if (hold !== null) unlater(hold)
      hold = null
      following = true
      lastIndex = -1
      ended = false
      lastT = 0
      pulseAt = -1
      rampAt = now()
      player?.restart()
    },
    // The person panned or zoomed: let go of the camera until the next run.
    userMoved() {
      following = false
      focus = null
      glideGen++
      cur = null
      if (hold !== null) unlater(hold)
      hold = null
    },
    // A log line was clicked: follow that block for 2.5 s while the run goes on, else pan there.
    focusNode(id) {
      const c = centre(id)
      if (!c) return
      if (player && following && !player.state().done) focus = { pt: c, until: now() + FOCUS_MS }
      else glide(place(c, Math.max(env.fitZoom(), Math.min(1, view().zoom))))
    },
    focusPoint(c) { glide(place(c, Math.max(env.fitZoom(), Math.min(1, view().zoom)))) },
    viewPath,
    glideTo: glide,
    state: () => player?.state() ?? null,
  }
  return api
}
