// SPDX-License-Identifier: Apache-2.0
// Whether two canvas graphs are the same design: a moved or resized block is not a change the server has to hear about.
const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sorted(value[k])]))
  return value
}
const bare = (list) => (Array.isArray(list) ? list.map(({ position, size, ...rest }) => rest) : list)
export const sameGraph = (a, b) => {
  const plain = (g) => (g && typeof g === 'object' ? { ...g, nodes: bare(g.nodes), notes: bare(g.notes) } : g)
  return JSON.stringify(sorted(plain(a))) === JSON.stringify(sorted(plain(b)))
}
// A draft is finished with only when nothing differs, positions included: a moved block is work the person did. Sizes still follow the board.
const positions = (g) => JSON.stringify([...(g.nodes ?? []), ...(g.notes ?? [])].map((x) => [x.id, x.position?.x, x.position?.y]).sort((p, q) => (p[0] < q[0] ? -1 : 1)))
export const sameDraft = (a, b) => sameGraph(a, b) && !!a && !!b && positions(a) === positions(b)
