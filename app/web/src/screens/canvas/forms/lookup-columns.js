// SPDX-License-Identifier: Apache-2.0
// Columns of a catalog source in key order, and the `<lookup>_<column>` values the process's lookups offer to other blocks.
export const columnsIn = (source) => Object.entries(source?.cot ?? {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.thu_tu - b.thu_tu)
export const byOrder = (lookups) => [...lookups].sort((a, b) => a.order - b.order)

export function lookupColumns(graph, catalog) {
  return byOrder(graph.lookups).flatMap((l) => {
    const source = catalog.sources.find((s) => s.view === l.view)
    return columnsIn(source).map((c) => ({ id: `${l.name}_${c.id}`, label: `${source.nhan}: ${c.nhan}` }))
  })
}
