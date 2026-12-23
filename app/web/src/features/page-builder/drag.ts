// SPDX-License-Identifier: Apache-2.0
// Pointer dragging over the page and over the structure list. Both are measured the same way, so both take the same drops.
import { onBeforeUnmount, ref } from 'vue'
import type { Block, BlockType } from '../../../../server/studio/workspace.ts'
import { clip, dropAt, scrollStep, type Box, type Zone } from './drop.ts'
import type { Place, Refusal } from './ops.ts'

export type Held = { kind: 'new'; type: BlockType } | { kind: 'move'; id: string }
// attr: the attribute that carries a block id. view: the part that scrolls.
export type Surface = { root: HTMLElement; view: HTMLElement; attr: string }
type Options = {
  surfaces: () => Surface[]
  blocks: () => Block[]
  refuse: (held: Held, at: Place) => Refusal | null
  drop: (held: Held, at: Place) => void
}

const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
function zonesOf({ root, view, attr }: Surface, blocks: Block[]): Zone[] {
  const walk = (parent: string | null, box: Box, children: Block[]): Zone[] => {
    const seen = children.flatMap((block, index) => {
      const el = root.querySelector(`[${attr}="${block.id}"]`)
      // A block behind a closed tab has no place to drop beside.
      return el?.getClientRects().length ? [{ index, box: boxOf(el), block }] : []
    })
    return [{ parent, box, items: seen }, ...seen.flatMap((s) => (s.block.children ? walk(s.block.id, s.box, s.block.children) : []))]
  }
  return walk(null, boxOf(view), blocks)
}

export function useDrag({ surfaces, blocks, refuse, drop }: Options) {
  const drag = ref<{ held: Held; x: number; y: number; at: Place | null; line: Box | null; refusal: Refusal | null } | null>(null)
  let start: { held: Held; x: number; y: number } | null = null
  let frame = 0

  function aim(x: number, y: number) {
    const held = start!.held
    const surface = surfaces().find(({ view }) => { const b = boxOf(view); return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h })
    const found = surface ? dropAt(zonesOf(surface, blocks()), { x, y }) : null
    const refusal = found && refuse(held, found.place)
    // Over itself a block simply stays; that needs no message.
    const idle = !found || refusal === 'inside-itself'
    drag.value = { held, x, y, at: idle || refusal ? null : found.place, line: idle ? null : clip(found.line, boxOf(surface!.view)), refusal: idle ? null : refusal }
    return surface
  }
  function tick() {
    if (!drag.value) return
    const { x, y } = drag.value
    const view = aim(x, y)?.view
    if (view) { const b = boxOf(view); view.scrollTop += scrollStep(y, b.y, b.y + b.h) }
    frame = requestAnimationFrame(tick)
  }
  function move(e: PointerEvent) {
    if (!start) return
    if (!drag.value && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return
    e.preventDefault()
    const first = !drag.value
    aim(e.clientX, e.clientY)
    if (first) frame = requestAnimationFrame(tick)
  }
  function up() {
    const done = drag.value
    // The click that follows a drag is part of the drag.
    if (done) {
      const swallow = (e: Event) => { e.stopPropagation(); e.preventDefault() }
      addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => removeEventListener('click', swallow, { capture: true }))
    }
    stop()
    if (done?.at) drop(done.held, done.at)
  }
  function key(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !drag.value) return
    e.preventDefault()
    e.stopPropagation()
    stop()
  }
  // Without this Chrome reads the end of a drag by finger as a fling, and ignores the next tap.
  const hold = (e: Event) => e.preventDefault()
  function listen(on: boolean) {
    const m = on ? 'addEventListener' : 'removeEventListener'
    document[m]('pointermove', move as EventListener)
    document[m]('pointerup', up)
    document[m]('pointercancel', stop)
    document[m]('keydown', key as EventListener, true)
    document[m]('touchmove', hold, { passive: false })
  }
  function stop() {
    if (start) listen(false)
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    start = null
    drag.value = null
  }
  // A finger scrolls the page unless it is on a grip.
  function press(e: PointerEvent, held: Held, grip = false) {
    if (e.button !== 0 || (e.pointerType === 'touch' && !grip)) return
    stop()
    start = { held, x: e.clientX, y: e.clientY }
    listen(true)
  }
  onBeforeUnmount(stop)
  return { drag, press }
}
