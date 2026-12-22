// SPDX-License-Identifier: Apache-2.0
// Where a block goes and whether it shows. Pure: the page, the previews and the Page Builder place a block the same way.
import type { Condition, Device, Width } from '../../../../server/studio/workspace.ts'
import type { ResolvedBlock } from '../../../../server/studio/app.ts'
import type { RecordValue } from '../../../../server/workspaces/types.ts'

// The breakpoints of theme.css (md, lg).
export const deviceOf = (width: number): Device => width < 760 ? 'phone' : width < 1100 ? 'tablet' : 'desktop'

// Literal class names, so the stylesheet contains them.
export const SPAN: Record<Width, string> = { 3: 'col-span-3', 4: 'col-span-4', 6: 'col-span-6', 8: 'col-span-8', 12: 'col-span-12' }
// siblings: how many blocks share the row of a "columns" block. A phone never inherits a narrow width meant for a wide
// screen; a tablet does.
export function widthOf(block: Pick<ResolvedBlock, 'width'>, device: Device, siblings = 1): Width {
  const { phone, tablet, desktop } = block.width ?? {}
  if (device === 'phone') return phone ?? 12
  const set = device === 'tablet' ? tablet ?? desktop : desktop
  if (set) return set
  if (siblings < 2) return 12
  if (siblings === 2 || device === 'tablet') return 6
  return siblings === 3 ? 4 : 3
}

const isBlank = (v: RecordValue | undefined) => v === null || v === undefined || String(v).trim() === ''
const asNumber = (v: RecordValue | undefined) => isBlank(v) || typeof v === 'boolean' ? NaN : Number(v)
function holds({ field, op, value }: Condition, values: Record<string, RecordValue>): boolean {
  const found = Object.hasOwn(values, field) ? values[field] : null
  if (op === 'empty') return isBlank(found)
  if (op === 'filled') return !isBlank(found)
  const a = asNumber(found)
  const b = asNumber(value)
  const numbers = !Number.isNaN(a) && !Number.isNaN(b)
  if (op === 'eq' || op === 'ne') return (numbers ? a === b : String(found ?? '').trim() === String(value ?? '').trim()) === (op === 'eq')
  if (isBlank(found)) return false
  // Dates are ISO text, so text order is date order.
  const order = numbers ? a - b : String(found) < String(value) ? -1 : String(found) > String(value) ? 1 : 0
  return op === 'gt' ? order > 0 : order < 0
}
// All conditions must hold. Presentation only: the server already left out what the viewer may not read.
export const conditionsHold = (when: Condition[] | undefined, values: Record<string, RecordValue> = {}): boolean =>
  (when ?? []).every((c) => holds(c, values))
export const shows = (block: Pick<ResolvedBlock, 'when' | 'hideOn'>, device: Device, values?: Record<string, RecordValue>): boolean =>
  !block.hideOn?.includes(device) && conditionsHold(block.when, values)
