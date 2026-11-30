// SPDX-License-Identifier: Apache-2.0
// Whether two canvas graphs are the same design: a moved or resized block is not a change the server has to hear about.
import type { CanvasPoint } from './types.ts'

type PlacedItem = { id: string; position?: CanvasPoint }
type PlacedGraph = { nodes?: PlacedItem[]; notes?: PlacedItem[] }

const sorted = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sorted((value as Record<string, unknown>)[k])]))
  return value
}
const bare = (list: unknown): unknown => (Array.isArray(list) ? list.map(({ position, size, ...rest }) => rest) : list)
export const sameGraph = (a: unknown, b: unknown): boolean => {
  const plain = (g: unknown): unknown => (g && typeof g === 'object' ? { ...g, nodes: bare((g as PlacedGraph).nodes), notes: bare((g as PlacedGraph).notes) } : g)
  return JSON.stringify(sorted(plain(a))) === JSON.stringify(sorted(plain(b)))
}
// A draft is finished with only when nothing differs, positions included: a moved block is work the person did. Sizes still follow the board.
const placed = (g: PlacedGraph): PlacedItem[] => [...(g.nodes ?? []), ...(g.notes ?? [])]
const samePlaces = (a: PlacedGraph, b: PlacedGraph): boolean => {
  const at = new Map(placed(b).map((x) => [x.id, x.position]))
  return placed(a).length === at.size && placed(a).every((x) => at.has(x.id) && at.get(x.id)?.x === x.position?.x && at.get(x.id)?.y === x.position?.y)
}
export const sameDraft = (a: PlacedGraph | null | undefined, b: PlacedGraph | null | undefined): boolean => sameGraph(a, b) && !!a && !!b && samePlaces(a, b)
