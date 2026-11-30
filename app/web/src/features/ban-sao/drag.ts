// SPDX-License-Identifier: Apache-2.0
// Pan state of the drawing, pure. A press that moves more than `threshold` is a drag; the click that follows it must not
// select. `settle` ends that suppression (called after the click), so the keyboard is never affected by an old drag.
export function createDrag<T = Record<string, number>>(threshold = 4) {
  let start: { x: number; y: number; pan: T } | null = null
  let moved = false
  return {
    down(x: number, y: number, pan: T) { start = { x, y, pan }; moved = false },
    // The new pan offset in pixels once the press is a drag, else null.
    move(x: number, y: number): { dx: number; dy: number; pan: T } | null {
      if (!start) return null
      const dx = x - start.x
      const dy = y - start.y
      if (Math.abs(dx) + Math.abs(dy) > threshold) moved = true
      return moved ? { dx, dy, pan: start.pan } : null
    },
    up() { start = null },
    settle() { moved = false },
    get moved() { return moved },
    get active() { return start !== null },
  }
}
