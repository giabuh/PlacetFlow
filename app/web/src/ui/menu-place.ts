// SPDX-License-Identifier: Apache-2.0
// Where a menu opens beside its button: its right edge under the button's where there is room, and never past an edge of the screen.
type Box = { top: number; right: number; bottom: number }
type Size = { width: number; height: number }
export type MenuPlace = { left: string; maxWidth: string; maxHeight: string; top?: string; bottom?: string }

const GAP = 4

export function placeMenu(button: Box, menu: Size, screen: Size): MenuPlace {
  const maxWidth = screen.width - 2 * GAP
  const left = Math.max(GAP, Math.min(button.right, screen.width - GAP) - Math.min(menu.width, maxWidth))
  const above = button.bottom + GAP + menu.height > screen.height && button.top > screen.height / 2
  return { left: `${left}px`, maxWidth: `${maxWidth}px`, maxHeight: `${(above ? button.top : screen.height - button.bottom) - 2 * GAP}px`,
    ...above ? { bottom: `${screen.height - button.top + GAP}px` } : { top: `${button.bottom + GAP}px` } }
}
