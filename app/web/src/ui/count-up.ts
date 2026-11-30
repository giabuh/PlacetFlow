// SPDX-License-Identifier: Apache-2.0
// A number counting from one value to another over a short time, for a figure arriving on screen. Without a browser
// frame clock (server render, tests) or with reduced motion asked for, it lands on the value at once. Returns a cancel.
export function countUp(from: number, to: number, onFrame: (value: number) => void, { ms = 700 }: { ms?: number } = {}): () => void {
  const still = typeof requestAnimationFrame !== 'function' || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (still || from === to) { onFrame(to); return () => {} }
  let id: number
  const t0 = performance.now()
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / ms)
    onFrame(from + (to - from) * (1 - (1 - k) ** 3))
    if (k < 1) id = requestAnimationFrame(tick)
  }
  id = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(id)
}
