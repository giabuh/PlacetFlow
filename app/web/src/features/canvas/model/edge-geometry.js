// SPDX-License-Identifier: Apache-2.0
// Where a flow edge puts its ⊕.
const BEFORE_TARGET = 18 // ⊕ centre this far before the arrowhead

const BACK = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }
export function insertSpot({ targetX, targetY, targetPosition }) {
  const [dx, dy] = BACK[targetPosition] ?? BACK.left
  return { x: targetX + dx * BEFORE_TARGET, y: targetY + dy * BEFORE_TARGET }
}

