// SPDX-License-Identifier: Apache-2.0
// Tìm nhanh (Ctrl+K): search over the lists the BFF already answered for the viewer, so nothing new is asked and
// nothing the viewer may not see can turn up. No DOM; the palette renders what quickSearch returns.
// shortcut: a leader or an administrator finds only what is in their own lists, not every request of the organization;
// upgrade with a BFF route that checks the viewer's scope if that is ever needed.
import { plain } from './table.ts'
import { T } from '../core/terms.ts'
import { processTitle } from '../layout/nav.ts'

export type QuickRouteTarget = {
  name: string
  params: Record<string, string>
  query: Record<string, string>
}

export type QuickItem = {
  group: string
  label: string
  sub: string
  to: QuickRouteTarget
}

export type QuickGroup = {
  group: string
  items: QuickItem[]
}

export type QuickPageInput = { id?: string; title?: string; sub?: string }
export type QuickProcessInput = { key?: string; name?: string | null; department?: string | null }
export type QuickRequestInput = { process_instance_id?: string; title?: string; status?: string; process?: string | null }
export type QuickTaskInput = { id?: string; title?: unknown; name?: string; process?: string | null }
export type QuickHandledInput = { processInstanceId?: string; title?: unknown; waitingFor?: string | null; process?: string | null }
export type QuickDocumentInput = { id?: string; doc_type_label?: string; full_name?: string; holder_id?: string }

export type QuickSources = {
  pages?: QuickPageInput[] | null
  processes?: QuickProcessInput[] | null
  requests?: QuickRequestInput[] | null
  tasks?: QuickTaskInput[] | null
  handled?: QuickHandledInput[] | null
  documents?: QuickDocumentInput[] | null
}

export const GROUPS = (): [string, string, string, string, string] => ['Trang', 'Việc', T('deNghi'), T('quyTrinh'), T('vanBan')]
const PER_GROUP = 5
const TOTAL = 20

const item = (group: string, label: unknown, sub: unknown, name: string, params: Record<string, string> = {}, query: Record<string, string> = {}): QuickItem => ({ group, label: String(label ?? ''), sub: sub ? String(sub) : '', to: { name, params, query } })
const list = <T>(rows: T[] | null | undefined): T[] => (Array.isArray(rows) ? rows : [])

// Every source may still be null (not loaded yet) or fail to load: it then adds nothing. A row without what it
// opens with (an id, a key) is left out, so Enter never leads nowhere.
export function quickItems({ pages, processes, requests, tasks, handled, documents }: QuickSources = {}): QuickItem[] {
  const [PAGE, TASK, REQUEST, PROCESS, DOCUMENT] = GROUPS()
  return [
    ...list(pages).filter((p) => p.id).map((p) => item(PAGE, p.title, p.sub, p.id!)),
    ...list(tasks).filter((x) => x.id).map((x) => item(TASK, x.title || x.name, [x.name, x.process].filter(Boolean).join(' · '), 'task', { id: x.id! })),
    ...list(handled).filter((x) => x.processInstanceId).map((x) => item(TASK, x.title, [x.waitingFor && `Chờ ${x.waitingFor}`, x.process].filter(Boolean).join(' · '), 'track', { id: x.processInstanceId! })),
    ...list(requests).filter((r) => r.process_instance_id).map((r) => item(REQUEST, r.title, [r.status, r.process].filter(Boolean).join(' · '), 'track', { id: r.process_instance_id! })),
    ...list(processes).filter((p) => p.key).map((p) => item(PROCESS, processTitle(p), p.department, 'start', { key: p.key! })),
    // The documents page filters by the same words, so the item opens it already narrowed to this paper.
    ...list(documents).filter((d) => d.id).map((d) => item(DOCUMENT, d.doc_type_label, [d.full_name, d.holder_id].filter(Boolean).join(' · '), 'docs', {}, { q: d.holder_id || d.full_name || d.id! })),
  ]
}

// 0: the label starts with the query, 1: a word of the label does, 2: the label holds it, 3: only the line below does.
function rank(it: QuickItem, q: string): number {
  const label = plain(it.label)
  if (label.startsWith(q)) return 0
  if (label.split(/\s+/).some((w) => w.startsWith(q))) return 1
  if (label.includes(q)) return 2
  return plain(it.sub).includes(q) ? 3 : -1
}

// The groups in a fixed order, each with its best matches; an empty query gives the pages only, as shortcuts.
export function quickSearch(items: QuickItem[], query: unknown): QuickGroup[] {
  const q = plain(query).trim()
  const found = q
    ? items.map((it, i) => ({ it, i, r: rank(it, q) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.it)
    : items.filter((it) => it.group === GROUPS()[0])
  let left = TOTAL
  return GROUPS().map((group) => {
    const take = found.filter((it) => it.group === group).slice(0, Math.min(PER_GROUP, left))
    left -= take.length
    return { group, items: take }
  }).filter((g) => g.items.length)
}
