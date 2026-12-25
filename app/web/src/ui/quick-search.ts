// SPDX-License-Identifier: Apache-2.0
// Tìm nhanh (Ctrl+K): search over the lists the BFF already answered for the viewer, so nothing new is asked and
// nothing the viewer may not see can turn up. No DOM; the palette renders what quickSearch returns.
// shortcut: a leader or an administrator finds only what is in their own lists, not every request of the organization;
// upgrade with a BFF route that checks the viewer's scope if that is ever needed.
import { plain } from './table.ts'
import { t, T } from '../core/terms.ts'
import { parseRoute } from '../core/router.ts'
import { handledNow, requestStatus, type RequestStatusLike } from './status.ts'
import { decisionLabel } from '../features/ekg/hop-den.ts'
import { APPS, processTitle } from '../layout/nav.ts'
import { inline } from '../features/workspace/view.ts'
import { docCode } from '../features/documents/thu-hoi.ts'

export type QuickRouteTarget = {
  name: string
  params: Record<string, string>
  query: Record<string, string>
}

export type QuickItem = {
  group: string
  label: string
  sub: string
  words?: string // found by, never shown
  to: QuickRouteTarget
}

export type QuickGroup = {
  group: string
  items: QuickItem[]
}

export type QuickPageInput = { id?: string; title?: string; sub?: string; words?: string }
export type QuickDataInput = { name: string; sub: string; to: QuickRouteTarget } // a file of the unit or a register
export type QuickProcessInput = { key?: string; name?: string | null; department?: string | null }
export type QuickRequestInput = Partial<RequestStatusLike> & { process_instance_id?: string; title?: string; process?: string | null }
export type QuickTaskInput = { id?: string; title?: unknown; name?: string; process?: string | null }
export type QuickHandledInput = { processInstanceId?: string; title?: unknown; waitingFor?: string | null; ending?: string | null; decision?: string | null; process?: string | null; href?: string | null }
export type QuickDocumentInput = { id?: string; title?: string | null; doc_type_label?: string; full_name?: string; holder_id?: string; issued_at?: string }

export type QuickAppInput = { key: string; name: string; subject: string; canStart: boolean }
export type QuickAppPageInput = { app: string; id: string; title: string }

export type QuickSources = {
  apps?: QuickAppInput[] | null
  appPages?: QuickAppPageInput[] | null
  pages?: QuickPageInput[] | null
  data?: QuickDataInput[] | null
  processes?: QuickProcessInput[] | null
  requests?: QuickRequestInput[] | null
  tasks?: QuickTaskInput[] | null
  handled?: QuickHandledInput[] | null
  documents?: QuickDocumentInput[] | null
  docsPage?: boolean // this person has the page of the papers; otherwise a paper of theirs opens the page that checks it
  assistant?: boolean
}

// In the words of the menu: what a person sees there is what a group is called.
export const GROUPS = (): [string, string, string, string, string, string, string] => ['Trang', T('hopViec'), 'Đã xử lý', `${T('deNghi')} của tôi`, `Tạo ${t('deNghi')}`, `${T('vanBan')} đã cấp`, 'Dữ liệu']
export const ASK = 'Hỏi Trợ lý'
// What people look for by a word no page of theirs carries, as a question the assistant answers from what they may read.
const QUESTIONS = ['Nhà cung cấp nào được mua nhiều nhất?']
// Applications come first in the list.
const ORDER = () => [APPS, ...GROUPS(), ASK]
const PER_GROUP = 5
const TOTAL = 20

const item = (group: string, label: unknown, sub: unknown, name: string, params: Record<string, string> = {}, query: Record<string, string> = {}): QuickItem => ({ group, label: String(label ?? ''), sub: sub ? String(sub) : '', to: { name, params, query } })
const list = <T>(rows: T[] | null | undefined): T[] => (Array.isArray(rows) ? rows : [])

// Every source may still be null (not loaded yet) or fail to load: it then adds nothing. A row without what it
// opens with (an id, a key) is left out, so Enter never leads nowhere.
export function quickItems({ apps, appPages, pages, data, processes, requests, tasks, handled, documents, docsPage = true, assistant }: QuickSources = {}): QuickItem[] {
  const [PAGE, TASK, DONE, REQUEST, PROCESS, DOCUMENT, DATA] = GROUPS()
  const mine = new Map(list(apps).map((a) => [a.key, a]))
  return [
    ...[...mine.values()].flatMap((a) => [
      item(APPS, a.name, a.subject !== a.name && a.subject, 'app', { key: a.key }),
      ...(a.canStart ? [item(APPS, `Tạo ${inline(a.subject)}`, a.name, 'appPage', { key: a.key, page: 'create' })] : []),
      ...list(appPages).filter((p) => p.app === a.key).map((p) => item(APPS, p.title, a.name, 'appPage', { key: a.key, page: p.id })),
    ]),
    // The sidebar lists the applications among the pages.
    ...list(pages).filter((p) => p.id && !(p.id.startsWith('app:') && mine.has(p.id.slice(4)))).map((p) => ({ ...item(PAGE, p.title, p.sub, p.id!), ...p.words && { words: p.words } })),
    ...list(data).map((d) => item(DATA, d.name, d.sub, d.to.name, d.to.params)),
    ...list(tasks).filter((x) => x.id).map((x) => item(TASK, x.title || x.name, [x.name, x.process].filter(Boolean).join(' · '), 'task', { id: x.id! })),
    // Only with the address the server gave: the tracking page is the sender's.
    ...list(handled).filter((x) => x.href).map((x) => { const to = parseRoute(x.href); return { ...item(DONE, x.title, [handledNow(x), x.process].filter(Boolean).join(' · '), to.name, to.params), ...(x.decision && { words: `Bạn đã ${decisionLabel(x.decision)}` }) } }),
    ...list(requests).filter((r) => r.process_instance_id).map((r) => item(REQUEST, r.title, [r.status && requestStatus(r as RequestStatusLike), r.process].filter(Boolean).join(' · '), 'track', { id: r.process_instance_id! })),
    ...list(processes).filter((p) => p.key && !mine.get(p.key)?.canStart).map((p) => item(PROCESS, processTitle(p), p.department, 'start', { key: p.key! })),
    // A paper is known by what it was asked for, and by both codes that stand on it. The documents page finds it by the short one, which no
    // other of the list shares, so the item opens it already narrowed to it.
    ...list(documents).filter((d) => d.id).map((d) => {
      const code = docCode(d.id, d.issued_at), sub = [d.title && d.doc_type_label, d.full_name, d.holder_id].filter(Boolean).join(' · ')
      return { ...item(DOCUMENT, d.title || d.doc_type_label, sub, docsPage ? 'docs' : 'verify', docsPage ? {} : { id: d.id! }, docsPage ? { q: code } : {}), words: `${code} ${code.replaceAll('-', '')} ${d.id}` }
    }),
    ...(assistant ? QUESTIONS.map((q) => item(ASK, q, '', 'assistant', {}, { q })) : []),
  ]
}

// 0: the label starts with the query, 1: a word of the label does, 2: the label holds it, 3: only the line below or the other words do,
// 4: every word of the query begins a word of theirs, in any order.
function rank(it: QuickItem, q: string): number {
  const label = plain(it.label)
  if (label.startsWith(q)) return 0
  if (label.split(/\s+/).some((w) => w.startsWith(q))) return 1
  if (label.includes(q)) return 2
  const rest = plain(`${it.sub} ${it.words ?? ''}`)
  if (rest.includes(q)) return 3
  const words = `${label} ${rest}`.split(/[^a-z0-9]+/), asked = q.split(/\s+/)
  return asked.length > 1 && asked.every((a) => words.some((w) => (a.length > 2 ? w.startsWith(a) : w === a))) ? 4 : -1
}

// The groups in a fixed order, each with its best matches; an empty query gives the applications and the pages only, as shortcuts.
export function quickSearch(items: QuickItem[], query: unknown): QuickGroup[] {
  const q = plain(query).trim()
  const found = q
    ? items.map((it, i) => ({ it, i, r: rank(it, q) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.it)
    : items.filter((it) => it.group === GROUPS()[0] || it.to.name === 'app')
  let left = TOTAL
  return ORDER().map((group) => {
    const take = found.filter((it) => it.group === group).slice(0, Math.min(PER_GROUP, left))
    left -= take.length
    return { group, items: take }
  }).filter((g) => g.items.length)
}
