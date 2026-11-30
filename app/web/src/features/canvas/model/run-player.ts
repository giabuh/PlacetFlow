// SPDX-License-Identifier: Apache-2.0
// Time-driven playback of a dry-run path. Pure: no Vue, no DOM; `now` and `raf` are injected so tests drive time by hand.
// steps[i].edge is the edge taken out of block i (null on the last one). Per block: a pulse, then a dot travel along that edge.
export type PlayerStep = {
  node: string
  edge: string | null
  members?: unknown[]
}

export type PlayerPhase = 'pulse' | 'travel' | 'done'

export type PlayerState = {
  index: number
  phase: PlayerPhase
  paused: boolean
  stepMode: boolean
  done: boolean
  progress: number
}

export type PlayerOptions = {
  speed?: number
  step?: boolean
  reduced?: boolean
  onChange?: (state: PlayerState) => void
  edgeLength?: (id: string | null) => number
  now?: () => number
  raf?: (cb: () => void) => unknown
}

export type PlayerHandle = {
  state: () => PlayerState
  play: () => void
  pause: () => void
  resume: () => void
  next: () => void
  setSpeed: (n: number) => void
  setStep: (on: boolean) => void
  restart: () => void
  stop: () => void
}

const PX_PER_MS = 0.9
const TRAVEL_MIN = 350
const TRAVEL_MAX = 1600
const PULSE_MS = 450
const REDUCED_MS = 600
const GROUP_PULSE = 1.5 // a folded group stands for several blocks: its pulse lasts longer

export function createPlayer(steps: PlayerStep[], {
  speed = 1, step = false, reduced = false, onChange = () => {}, edgeLength = () => 0,
  now = () => performance.now(), raf = (cb) => requestAnimationFrame(cb),
}: PlayerOptions = {}): PlayerHandle {
  let k = speed
  let stepMode = step
  let index = 0
  let phase: PlayerPhase = steps.length ? 'pulse' : 'done'
  let elapsed = 0
  let paused = false
  let waiting = false // step mode: pulse finished, holding until next()
  let running = false
  let last = 0
  let gen = 0 // a stale raf callback from an earlier loop sees another generation and returns

  const travelMs = (i: number): number => Math.min(TRAVEL_MAX, Math.max(TRAVEL_MIN, edgeLength(steps[i].edge) / PX_PER_MS))
  const duration = (): number => (phase === 'travel' ? travelMs(index) : (reduced ? REDUCED_MS : PULSE_MS) * (steps[index]?.members ? GROUP_PULSE : 1)) / k
  const state = (): PlayerState => ({
    index, phase, paused, stepMode, done: phase === 'done',
    progress: phase === 'done' ? 1 : Math.min(1, elapsed / duration()),
  })
  const emit = (): void => onChange(state())

  function leave(): void { // leave a block: travel its edge, or jump straight to the next block under reduced motion
    waiting = false
    if (reduced) index++
    else phase = 'travel'
  }
  function advance(): void { // the current phase ran its time
    if (phase === 'travel') { index++; phase = 'pulse'; return }
    if (index >= steps.length - 1) { phase = 'done'; return }
    if (stepMode) waiting = true
    else leave()
  }
  function tick(g: number): void {
    if (!running || g !== gen) return
    const t = now()
    elapsed += paused || waiting ? 0 : t - last
    last = t
    while (phase !== 'done' && !waiting && elapsed >= duration()) {
      elapsed -= duration()
      advance()
    }
    if (phase === 'done' || waiting) elapsed = 0
    emit()
    if (phase === 'done') running = false
    else { const g2 = gen; raf(() => tick(g2)) }
  }
  function start(): void {
    if (running || phase === 'done') return
    running = true
    last = now()
    const g = ++gen
    raf(() => tick(g))
  }

  return {
    state,
    play() { start(); emit() },
    pause() { paused = true; emit() },
    resume() { paused = false; last = now(); start(); emit() },
    next() { // step mode: leave the block we are holding on
      if (!waiting) return
      elapsed = 0
      leave()
      emit()
    },
    setSpeed(n) { elapsed *= k / n; k = n }, // keeps progress unchanged
    setStep(on) {
      stepMode = on
      if (!on && waiting) { elapsed = 0; leave() }
      emit()
    },
    restart() {
      index = 0; phase = steps.length ? 'pulse' : 'done'; elapsed = 0; paused = false; waiting = false; running = false
      start(); emit()
    },
    stop() { running = false; gen++ },
  }
}
