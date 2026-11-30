// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pan state of the drawing, pure. A press that moves more than `threshold` is a drag; the click that follows it must not
// select. `settle` ends that suppression (called after the click), so the keyboard is never affected by an old drag.
export function createDrag(threshold = 4) {
  let start = null
  let moved = false
  return {
    down(x, y, pan) { start = { x, y, pan }; moved = false },
    // The new pan offset in pixels once the press is a drag, else null.
    move(x, y) {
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
