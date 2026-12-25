// SPDX-License-Identifier: Apache-2.0
// What the blocks of an application page read and do. The employee application answers from the API (live.ts), the Page
// Builder and the previews from sampleData: the same components draw both.
import type { Action, Measure, Scope } from '../../../../server/studio/workspace.ts'
import type { FlowField, ResolvedBlock } from '../../../../server/studio/app.ts'
import type { MeasureGroup, MeasurePage, RecordDetail, RecordPage, RecordRow, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { Sheet } from '../../../../server/registers/model.ts'
import { showDay } from '../../../../server/workflow/day.ts'
import { tallyOf } from '../../../../server/workspaces/tally.ts'
import { OUTCOME, dayOf, monthName } from './view.ts'

export type RecordQuery = { scope?: Scope; stages?: string[]; q?: string; limit?: number; offset?: number }
export type MeasureQuery = Measure & Pick<RecordQuery, 'scope' | 'stages'>
// record: open a case to read it. task: open a case on the step that waits for the viewer. Both carry the case id.
// list: the application's list, narrowed to this (view.ts placeCode).
export type BlockAct = Action | { kind: 'record'; id: string } | { kind: 'task'; id: string } | { kind: 'list'; at: string }
// A new object means the data may have changed: every block reads again.
export interface BlockData {
  records(q: RecordQuery): Promise<RecordPage>
  measure(q: MeasureQuery): Promise<MeasurePage>
  record?: RecordDetail
  register(id: string): Promise<Sheet>
  // The file a field of a case holds, by place when it holds several photos. A preview has none and shows the count or the name.
  file?(id: string, field: string, at?: number): Promise<Blob>
  act(action: BlockAct): void
  // Whether the server lets the viewer start this workflow; unknown counts as no.
  mayStart?(workflow: string): boolean
}

const walk = (blocks: ResolvedBlock[]): ResolvedBlock[] => blocks.flatMap((b) => [b, ...walk(b.children ?? [])])
// Every field some page of the application shows, once.
export function fieldsOf(app: Pick<WorkspaceView, 'pages'>): FlowField[] {
  const all = app.pages.flatMap((p) => walk(p.blocks)).flatMap((b) => b.fields ?? [])
  return [...new Map(all.map((f) => [f.id, f])).values()]
}

// Within the last two weeks, so an open case has waited for days and not for months.
const DAY = 86_400_000
const day = (i: number) => new Date(Date.now() - (1 + i % 13) * DAY).toISOString().slice(0, 10)
// Sums of money look like sums of money; every other number is a small one (days, pieces).
const MONEY = /(?<!\p{L})(tiền|phí|(?<!đánh )giá|(?<!hợp )đồng|vnđ|ngân sách|doanh thu|lương)(?!\p{L})/iu
const SUMS = [1_500_000, 3_200_000, 4_750_000, 8_400_000, 12_600_000, 2_150_000, 26_000_000]
function sampleValue(f: FlowField, i: number): RecordValue {
  if (f.type === 'long' || f.type === 'integer' || f.type === 'double') return MONEY.test(f.name) ? SUMS[i % SUMS.length]! : 1 + i % 5
  if (f.type === 'photo') return (i % 3) + 1
  if (f.type === 'signature') return 1
  if (f.type === 'date') return day(i)
  if (f.type === 'boolean') return i % 2 === 0
  return `${f.name} ${i + 1}`
}

// Counts invented rows the way GET /measure counts real ones (server/workspaces/routes.ts).
export function measureRows(rows: RecordRow[], steps: { id: string; name: string }[], { by, field, sum }: MeasureQuery): MeasurePage {
  const groups = new Map<string, MeasureGroup>()
  const add = (key: string, name: string, count: number, more: number) => {
    const g = groups.get(key) ?? { key, name, count: 0, sum: sum ? 0 : null }
    groups.set(key, { ...g, count: g.count + count, sum: g.sum === null ? null : g.sum + more })
  }
  const valueOf = (r: RecordRow) => sum ? Number(r.values[sum]) || 0 : 0
  if (by === 'stage') for (const s of [...steps, ...Object.entries(OUTCOME).map(([id, name]) => ({ id, name }))]) add(s.id, s.name, 0, 0)
  for (const r of rows) {
    const month = dayOf(r.startedAt).slice(0, 7), value = String(r.values[field ?? ''] ?? '').trim()
    if (by === 'stage') add(r.step?.id ?? r.outcome, r.step?.name ?? '', 1, valueOf(r))
    if (by === 'month') add(month, monthName(month), 1, valueOf(r))
    if (by === 'field') add(value, String(showDay(value)) || 'Chưa điền', 1, valueOf(r))
  }
  const list = [...groups.values()]
  if (by === 'month') list.sort((a, b) => a.key.localeCompare(b.key))
  if (by === 'field') list.sort((a, b) => Number(!a.key) - Number(!b.key) || (b.sum ?? b.count) - (a.sum ?? a.count))
  return { groups: list, count: rows.length, sum: sum ? rows.reduce((n, r) => n + valueOf(r), 0) : null, truncated: false }
}

// Invented rows for a preview: the same application always gives the same rows on one day, and no text comes from a real case.
export function sampleData(app: WorkspaceView): BlockData {
  const fields = fieldsOf(app)
  const places: (WorkspaceView['steps'][number] | 'approved' | 'rejected')[] = [
    ...app.steps.flatMap((s) => [s, s]), 'approved', 'approved', ...(app.steps.some((s) => s.kind === 'review') ? ['rejected' as const] : [])]
  const rows = places.map((place, i): RecordRow => {
    const ended = typeof place === 'string'
    const at = day(i) + 'T02:00:00.000Z'
    return {
      id: `mau-${i + 1}`, title: `${app.subject} ${i + 1}`, step: ended ? null : { id: place.id, name: place.name }, holder: null,
      outcome: ended ? place : 'open', ending: ended ? OUTCOME[place] : null, startedAt: at, since: ended ? null : at, endedAt: ended ? at : null,
      mine: i % 2 === 0, taskId: !ended && i % 2 === 0 ? `mau-viec-${i + 1}` : null,
      values: Object.fromEntries(fields.map((f) => [f.id, sampleValue(f, i)])),
    }
  })
  const first = rows[0]!
  const inScope = (scope: Scope) => rows.filter((r) => scope === 'all' || (scope === 'mine' ? r.mine : scope === 'waiting' ? r.taskId : (r.outcome === 'open') === (scope === 'open')))
  return {
    async records({ scope = 'all', stages, q = '', limit = 50, offset = 0 }) {
      const seen = inScope(scope)
      const counts: Record<string, number> = {}
      for (const r of seen) { const k = r.step?.id ?? r.outcome; counts[k] = (counts[k] ?? 0) + 1 }
      const found = seen.filter((r) => (!stages?.length || stages.includes(r.step?.id ?? r.outcome)) && r.title.toLocaleLowerCase('vi').includes(q.trim().toLocaleLowerCase('vi')))
      return { rows: found.slice(offset, offset + limit), total: found.length, counts, tally: tallyOf(rows), truncated: false }
    },
    async measure(q) { return measureRows(inScope(q.scope ?? 'all').filter((r) => !q.stages?.length || q.stages.includes(r.step?.id ?? r.outcome)), app.steps, q) },
    record: { row: first, events: [{ at: first.startedAt, text: app.create }, ...(first.step ? [{ at: first.startedAt, text: first.step.name }] : [])], done: [],
      steps: app.steps.map((s) => ({ id: s.id, name: s.name, state: s.id === first.step?.id ? 'current' as const : 'next' as const })) },
    async register(id) {
      return { id, name: 'Sổ dữ liệu', revision: 1, parent: null, manage: false, edit: false, links: [],
        fields: [{ name: 'Nội dung', type: 'text', required: true }, { name: 'Ngày', type: 'date', required: false }],
        rows: [1, 2, 3].map((n) => ({ id: `mau-${n}`, code: `M${n}`, fields: [`Dòng mẫu ${n}`, day(n)], linked: null })) }
    },
    act() {},
  }
}
