// SPDX-License-Identifier: Apache-2.0
// The filters of the front page: what the address says, what a choice leaves, and how many each choice would leave.
import { groups, resources, type ResourceKind } from '../../resources.ts'
import type { ItemSummary, Tag } from '../../worker/types.ts'

export type Filter = { q: string; group: string; tag: string }
type Query = Record<string, unknown>
const text = (v: unknown): string => (typeof v === 'string' ? v : '')
const groupOf = (kind: ResourceKind): string => groups.find((g) => g.kinds.includes(kind))!.id

// Older links say kind=plugin, kind=pack or resource=<kind>.
export function readFilter(query: Query): Filter {
  const kind = text(query.kind), resource = text(query.resource)
  const group = groups.some((g) => g.id === kind) ? kind : kind === 'plugin' ? 'tien-ich' : Object.hasOwn(resources, resource) ? groupOf(resource as ResourceKind) : ''
  return { q: text(query.q), group, tag: text(query.tag) }
}
export const queryOf = ({ q, group, tag }: Filter): Record<string, string> => ({ ...(q.trim() && { q: q.trim() }), ...(group && { kind: group }), ...(tag && { tag }) })

export const narrow = (rows: ItemSummary[], { group, tag }: Pick<Filter, 'group' | 'tag'>): ItemSummary[] =>
  rows.filter((r) => (!group || groupOf(r.resource) === group) && (!tag || r.tags.includes(tag)))

type Chip = { id: string; label: string; count: number }
// all: everything on the hub, which decides what is offered; found: what the search left, which is counted.
export const groupChips = (all: ItemSummary[], found: ItemSummary[], tag: string): Chip[] => [{ id: '', label: 'Tất cả' }, ...groups.filter((g) => narrow(all, { group: g.id, tag: '' }).length)]
  .map(({ id, label }) => ({ id, label, count: narrow(found, { group: id, tag }).length }))
export const tagChips = (all: ItemSummary[], found: ItemSummary[], group: string, tags: Tag[]): Chip[] => [{ id: '', label: 'Tất cả' }, ...tags.filter((t) => all.some((r) => r.tags.includes(t.id)))]
  .map(({ id, label }) => ({ id, label, count: narrow(found, { group, tag: id }).length }))

// A card has room for one sentence.
export const firstSentence = (s: string): string => /^[\s\S]*?[.!?](?=\s|$)/.exec(s.trim())?.[0] ?? s.trim()

export const readyLabel = (r: Pick<ItemSummary, 'ready' | 'kind'>): string => (r.kind === 'plugin' ? r.ready ? 'Cài được' : 'Chưa cài được' : r.ready ? 'Dùng được ngay' : 'Cần thêm tiện ích')
