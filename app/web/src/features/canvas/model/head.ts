// SPDX-License-Identifier: Apache-2.0
// "Trưởng đơn vị của người gửi" as an approver: one choice for the person, a lookup of the sender's own row and its column in the graph.
import { HEAD } from '../../../../../server/canvas/sentences.ts'
import { t } from '../../../core/terms.ts'
import { newLookupName } from './blocks.ts'
import { LOOKUP_LIMIT } from './contract.ts'
import { insertOnEdgeOps, insertOnPortOps } from './insert.ts'
import { keyColumn } from './lookup-key.ts'
import { applyOps } from './ops.ts'
import type { CanvasCatalog, CanvasGraph, CanvasLookup, GraphOp } from './types.ts'

function headSource(catalog: CanvasCatalog) {
  for (const s of catalog.sources ?? []) {
    const column = s.ca_nhan ? s.cot_nhom_duyet?.find((c) => HEAD.test(c)) : undefined, key = keyColumn(s.cot as Parameters<typeof keyColumn>[0])
    if (column && key) return { view: s.view, key: key.id, column }
  }
  return null
}
// The variable of a step already set that way, whatever its lookup is called.
export const isHead = ({ lookups }: CanvasGraph, from: string | null): boolean => !!from && lookups.some((l) => l.from === 'initiator' && from.startsWith(l.name + '_') && HEAD.test(from.slice(l.name.length + 1)))

// Can a case reach the step without passing a lookup block?
function unread(graph: CanvasGraph, id: string): boolean {
  const seen = new Set<string>(), kinds = new Map(graph.nodes.map((n) => [n.id, n.kind]))
  const go = (at: string): boolean => at === id || (!seen.has(at) && !!seen.add(at) && kinds.get(at) !== 'lookup' && graph.edges.some((e) => e.source === at && go(e.target)))
  return go(graph.nodes.find((n) => n.kind === 'start')!.id)
}

// null when this organization has no such data (headGaps says so) or the process already reads as many sources as it may.
export function headOps(graph: CanvasGraph, catalog: CanvasCatalog, id: string): GraphOp[] | null {
  const source = headSource(catalog)
  if (!source) return null
  let now = graph
  const all: GraphOp[] = []
  const step = (ops: GraphOp[]) => { now = applyOps(now, ops); all.push(...ops) }
  let lookup: CanvasLookup | undefined = graph.lookups.find((l) => l.view === source.view && l.from === 'initiator')
  if (!lookup) {
    if (graph.lookups.length >= LOOKUP_LIMIT) return null
    lookup = { order: Math.max(0, ...graph.lookups.map((l) => l.order)) + 1, name: newLookupName(graph, source.view), view: source.view, column: source.key, from: 'initiator' }
    step([{ op: 'setProcess', path: 'lookups', value: [...graph.lookups, lookup] }])
  }
  if (unread(now, id)) {
    const start = now.nodes.find((n) => n.kind === 'start')!, edge = now.edges.find((e) => e.source === start.id)
    step((edge ? insertOnEdgeOps(now, edge.id, 'lookup') : insertOnPortOps(now, { source: start.id, port: 'out' }, 'lookup')).ops)
  }
  step([{ op: 'setProps', id, path: 'props.groupFrom', value: `${lookup.name}_${source.column}` }, { op: 'setProps', id, path: 'props.groups', value: null }])
  return all
}

// Why the choice cannot be made (stop), or whose requests would reach nobody. Empty when all is well or nobody could ask.
export function headGaps(catalog: CanvasCatalog): { stop: boolean; text: string }[] {
  if (!headSource(catalog)) return [{ stop: true, text: `Tổ chức chưa có danh sách nhân sự cho biết ai là trưởng của từng ${t('donVi')}. Hãy chọn một nhóm, hoặc nhờ quản trị hệ thống khai báo.` }]
  const org = catalog.org
  if (!org) return []
  if (!org.units) return [{ stop: false, text: `Chưa khai báo ${t('donVi')} nào, nên chưa biết ai là trưởng của ${t('nguoiGui')}.` }]
  const names = org.unitsWithoutHead.slice(0, 3).map((x) => x.ten).join(', ') + (org.unitsWithoutHead.length > 3 ? '…' : '')
  return [
    ...(org.usersWithoutUnit ? [{ stop: false, text: `${org.usersWithoutUnit} người chưa thuộc ${t('donVi')} nào: ${t('deNghi')} của họ sẽ không tới ai.` }] : []),
    ...(names ? [{ stop: false, text: `${org.unitsWithoutHead.length} ${t('donVi')} chưa có trưởng (${names}): ${t('deNghi')} từ đó chuyển tới Ban Giám đốc.` }] : []),
  ]
}
