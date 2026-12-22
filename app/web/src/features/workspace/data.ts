// SPDX-License-Identifier: Apache-2.0
// What the blocks of an application page read and do. The employee application answers from the API (live.ts), the Page
// Builder and the previews from sampleData: the same components draw both.
import type { Action, Scope } from '../../../../server/studio/workspace.ts'
import type { FlowField, ResolvedBlock } from '../../../../server/studio/app.ts'
import type { RecordDetail, RecordPage, RecordRow, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { Sheet } from '../../../../server/registers/model.ts'

export type RecordQuery = { scope?: Scope; stages?: string[]; q?: string; limit?: number; offset?: number }
// record: open a case to read it. task: open a case on the step that waits for the viewer. Both carry the case id.
export type BlockAct = Action | { kind: 'record'; id: string } | { kind: 'task'; id: string }
// A new object means the data may have changed: every block reads again.
export interface BlockData {
  records(q: RecordQuery): Promise<RecordPage>
  record?: RecordDetail
  register(id: string): Promise<Sheet>
  act(action: BlockAct): void
}

const walk = (blocks: ResolvedBlock[]): ResolvedBlock[] => blocks.flatMap((b) => [b, ...walk(b.children ?? [])])
// Every field some page of the application shows, once.
export function fieldsOf(app: Pick<WorkspaceView, 'pages'>): FlowField[] {
  const all = app.pages.flatMap((p) => walk(p.blocks)).flatMap((b) => b.fields ?? [])
  return [...new Map(all.map((f) => [f.id, f])).values()]
}

const day = (i: number) => `2026-01-${String(28 - (i % 27)).padStart(2, '0')}`
function sampleValue(f: FlowField, i: number): RecordValue {
  if (f.type === 'long' || f.type === 'integer' || f.type === 'double') return (i + 1) * 10
  if (f.type === 'photo') return (i % 3) + 1
  if (f.type === 'signature') return 1
  if (f.type === 'date') return day(i)
  if (f.type === 'boolean') return i % 2 === 0
  return `${f.name} ${i + 1}`
}

// Invented rows for a preview: the same application always gives the same rows, and no text comes from a real case.
export function sampleData(app: WorkspaceView): BlockData {
  const fields = fieldsOf(app)
  const places: (WorkspaceView['steps'][number] | 'approved' | 'rejected')[] = [
    ...app.steps.flatMap((s) => [s, s]), 'approved', 'approved', ...(app.steps.some((s) => s.kind === 'review') ? ['rejected' as const] : [])]
  const rows = places.map((place, i): RecordRow => {
    const ended = typeof place === 'string'
    const at = day(i) + 'T02:00:00.000Z'
    return {
      id: `mau-${i + 1}`, title: `${app.subject} ${i + 1}`, step: ended ? null : { id: place.id, name: place.name },
      outcome: ended ? place : 'open', startedAt: at, since: ended ? null : at, endedAt: ended ? at : null,
      mine: i % 2 === 0, taskId: !ended && i % 2 === 0 ? `mau-viec-${i + 1}` : null,
      values: Object.fromEntries(fields.map((f) => [f.id, sampleValue(f, i)])),
    }
  })
  const first = rows[0]!
  return {
    async records({ scope = 'all', stages, q = '', limit = 50, offset = 0 }) {
      const seen = rows.filter((r) => scope === 'all' || (scope === 'mine' ? r.mine : scope === 'waiting' ? r.taskId : r.outcome !== 'open'))
      const counts: Record<string, number> = {}
      for (const r of seen) { const k = r.step?.id ?? r.outcome; counts[k] = (counts[k] ?? 0) + 1 }
      const found = seen.filter((r) => (!stages?.length || (r.step && stages.includes(r.step.id))) && r.title.toLocaleLowerCase('vi').includes(q.trim().toLocaleLowerCase('vi')))
      return { rows: found.slice(offset, offset + limit), total: found.length, counts, truncated: false }
    },
    record: { row: first, events: [{ at: first.startedAt, text: app.create }, ...(first.step ? [{ at: first.startedAt, text: first.step.name }] : [])] },
    async register(id) {
      return { id, name: 'Sổ dữ liệu', revision: 1, parent: null, manage: false, edit: false, links: [],
        fields: [{ name: 'Nội dung', type: 'text', required: true }, { name: 'Ngày', type: 'date', required: false }],
        rows: [1, 2, 3].map((n) => ({ id: `mau-${n}`, code: `M${n}`, fields: [`Dòng mẫu ${n}`, day(n)], linked: null })) }
    },
    act() {},
  }
}
