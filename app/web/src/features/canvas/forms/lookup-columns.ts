// SPDX-License-Identifier: Apache-2.0
// Columns of a catalog source in key order, and the `<lookup>_<column>` values the process's lookups offer to other blocks.
import type { CanvasCatalogColumn, CanvasCatalogSource, CanvasLookup } from '../model/types.ts'

export type OrderedColumn = CanvasCatalogColumn & { id: string }

export const columnsIn = (source: CanvasCatalogSource | null | undefined): OrderedColumn[] => Object.entries(source?.cot ?? {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => (Number.isFinite(a.thu_tu) ? a.thu_tu as number : Infinity) - (Number.isFinite(b.thu_tu) ? b.thu_tu as number : Infinity) || 0)
export const byOrder = (lookups: CanvasLookup[]): CanvasLookup[] => [...lookups].sort((a, b) => a.order - b.order)
