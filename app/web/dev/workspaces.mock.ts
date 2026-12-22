// SPDX-License-Identifier: Apache-2.0
// The applications of the mock: the shipped templates, turned into pages by the server's own resolver, with invented cases.
// ?as=nv is an employee (starts cases, handles the first step), ?as=ql a manager (sees every case, handles none), any other
// account has no application. ?empty=1: no cases, ?many=1: a long and cut list, ?mo=page|panel|dialog and ?xem=<view> change
// how cases open and are listed, ?gap=1: twice as many applications, ?muon=1: someone else finishes the step first.
import type { CanvasField } from '../../server/canvas/types.ts'
import type { ProcessCatalogItem, TaskDetailResponse } from '../../server/requests/types.ts'
import { flowOf, resolveApp } from '../../server/studio/app.ts'
import { applicationTemplates } from '../../server/studio/templates.ts'
import { views, type Block, type Workspace } from '../../server/studio/workspace.ts'
import type { RecordDetail, RecordPage, RecordRow, RecordValue, WorkspaceSummary, WorkspaceView } from '../../server/workspaces/types.ts'
import { apiError } from '../src/core/api-error.ts'

const MANAGER = 'quan-tri-quy-trinh', STARTER = 'nhan-vien', MINE = 'nhom-mot', OTHERS = 'nhom-hai'
// Kept out of fixtures.ts, whose accounts shots.mts walks one by one.
export const ACCOUNTS = {
  nv: { name: 'Đỗ Minh Anh', preferred_username: 'nv.minhanh', realm_access: { roles: [STARTER, MINE] } },
  ql: { name: 'Hoàng Gia Linh', preferred_username: 'ql.gialinh', realm_access: { roles: [STARTER, MANAGER] } },
}
type Case = { id: string; title: string; by: string; at: number; since: number; step: number; outcome: RecordRow['outcome']; values: Record<string, RecordValue>; past: { at: number; step: string; by: string }[] }

// A page of one's own for the first application, so the mock shows what an administrator can add.
const report = (number: string): Block[] => [
  { id: 'gioi-thieu', type: 'text', tone: 'accent', title: 'Số liệu trong tháng', text: 'Trang này do quản trị tự ghép từ các khối.\nSố liệu lấy từ những gì bạn được xem.' },
  { id: 'hai-cot', type: 'columns', children: [
    { id: 'theo-buoc', type: 'chart', measure: { by: 'stage' } }, { id: 'theo-thang', type: 'chart', measure: { sum: number, by: 'month' } }] },
  { id: 'tong', type: 'stats', measure: { sum: number } },
  { id: 'cac-the', type: 'tabs', children: [
    { id: 'the-bang', type: 'section', title: 'Dạng bảng', children: [{ id: 'bang', type: 'records', view: 'table' }] },
    { id: 'the-lich', type: 'section', title: 'Dạng lịch', children: [{ id: 'lich', type: 'records', view: 'calendar' }] },
    { id: 'the-the', type: 'section', title: 'Dạng thẻ', children: [{ id: 'the', type: 'records', view: 'gallery', scope: 'done' }] }] },
  { id: 'them', type: 'button', tone: 'accent', action: { kind: 'create' } },
]

const DAY = 86400_000
const iso = (at: number) => new Date(at).toISOString()
const valueOf = (f: CanvasField, i: number, now: number): RecordValue => f.type === 'long' ? ((i * 7) % 23 + 1) * (/phí|giá/i.test(f.name) ? 250_000 : 5)
  : f.type === 'enum' ? f.values![i % f.values!.length]!.id : /ngày/i.test(f.name) ? iso(now + (i % 20) * DAY).slice(0, 10) : `${f.name} ${String.fromCharCode(65 + (i % 6))}${i + 1}`

export function workspacesMock(params: URLSearchParams, user: { preferred_username: string; realm_access: { roles: string[] } }) {
  const me = user.preferred_username
  const roles = user.realm_access.roles
  const known = roles.includes(MINE) || (roles.includes(MANAGER) && roles.includes(STARTER))
  const manager = known && roles.includes(MANAGER)
  const now = Date.now()
  let made = 0

  const kinds = params.has('gap') ? [...applicationTemplates, ...applicationTemplates.map((t) => ({ ...t, id: t.id + '-2', name: t.name + ' 2' }))] : applicationTemplates
  const apps = known ? kinds.map((t, n) => {
    const graph = t.create({ manager: MANAGER, starter: STARTER, steps: t.steps.map((_, i) => i % 2 ? OTHERS : MINE) })
    graph.process.name = t.name
    const flow = flowOf(graph)
    const inputs = (id: string): CanvasField[] => (graph.nodes.find((x) => x.id === id)?.props as { fields?: CanvasField[] } | undefined)?.fields ?? []
    const start = inputs(graph.nodes.find((x) => x.kind === 'start')!.id)
    const number = start.find((f) => f.type === 'long')
    const w: Workspace = structuredClone(graph.process.workspace!)
    const view = views.find((v) => v === params.get('xem'))
    const open = (['page', 'panel', 'dialog'] as const).find((o) => o === params.get('mo'))
    if (view) w.view = view
    w.open = open ?? (['panel', 'page', 'dialog', 'page'] as const)[n % 4]!
    w.palette = (['blue', 'teal', 'indigo'] as const)[n % 3]!
    if (t.id === 'nhap-kho' && number) w.pages.push({ id: 'bao-cao', kind: 'custom', title: 'Báo cáo', audience: [], nav: true, blocks: report(number.id) })
    const app = resolveApp(flow, w)
    const count = params.has('empty') ? 0 : params.has('many') ? 400 : 26
    const cases = Array.from({ length: count }, (_, i): Case => {
      const place = i % (flow.steps.length + 2)
      const step = Math.min(place, flow.steps.length)
      const at = now - (i * 1.7 + 0.2) * DAY
      const handled = flow.steps.slice(0, step)
      const rejects = flow.steps.some((s) => s.kind === 'review') && i % 11 === 6
      return { id: `${t.id}-${i + 1}`, title: `${app.subject} ${String(i + 1).padStart(3, '0')}`, by: i % 3 ? 'nv.khac' : me, at, since: at + 0.1 * DAY, step,
        outcome: step < flow.steps.length ? 'open' : rejects ? 'rejected' : 'approved',
        values: Object.fromEntries([...start, ...handled.flatMap((s) => inputs(s.id))].filter((f) => f.id !== 'title').map((f) => [f.id, valueOf(f, i, now)])),
        past: handled.map((s, k) => ({ at: at + (k + 1) * 0.02 * DAY, step: s.name, by: k % 2 ? 'nv.khac' : me })) }
    })
    const item: ProcessCatalogItem = { id: `${t.id}:1:mock`, key: t.id, name: t.name, description: t.summary, department: '', starters: [STARTER], document: null, congKhai: null,
      fields: start.map(formField), steps: flow.steps.map((s) => ({ id: s.id, name: s.name, state: 'next' })) }
    return { id: t.id, app, flow, w, inputs, start, cases, item }
  }) : []
  type App = typeof apps[number]

  function formField(f: CanvasField) {
    return { id: f.id, name: f.name, type: f.type === 'long' ? 'long' : f.type === 'enum' ? 'enum' : 'string', required: f.required, readable: true, writable: true,
      ...(f.type === 'enum' && { enumValues: f.values!.map(({ id, name }) => ({ id, name })) }), ...(!['string', 'long', 'enum', 'file'].includes(f.type) && { device: f.type as 'photo' }) }
  }
  const mayDo = (a: App, c: Case) => !manager && c.outcome === 'open' && c.step % 2 === 0
  const sees = (a: App, c: Case) => manager || c.by === me || mayDo(a, c) || c.past.some((p) => p.by === me)
  const rowOf = (a: App, c: Case): RecordRow => {
    const step = c.outcome === 'open' ? a.flow.steps[c.step]! : null
    const names = new Map([...a.start, ...a.flow.steps.flatMap((s) => a.inputs(s.id))].map((f) => [f.id, f]))
    const shown = Object.fromEntries(Object.entries(c.values).map(([id, v]) => [id, names.get(id)?.values?.find((x) => x.id === v)?.name ?? v]))
    return { id: c.id, title: c.title, step: step && { id: step.id, name: step.name }, outcome: c.outcome, startedAt: iso(c.at), since: step ? iso(c.since) : null, endedAt: step ? null : iso(c.since),
      mine: c.by === me, taskId: mayDo(a, c) ? `wt-${c.id}-${c.step}` : null, values: { title: c.title, ...shown } }
  }
  const summary = (a: App): WorkspaceSummary => ({ key: a.id, name: a.app.name, subject: a.app.subject, create: a.app.create, palette: a.w.palette, waiting: a.cases.filter((c) => mayDo(a, c)).length, canStart: !manager, manage: manager })
  const pageOf = (a: App, query: URLSearchParams): RecordPage => {
    const scope = query.get('scope') ?? 'all', stages = query.get('stage')?.split(',') ?? [], q = (query.get('q') ?? '').toLocaleLowerCase('vi')
    const rows = a.cases.filter((c) => sees(a, c)).map((c) => rowOf(a, c)).filter((r) => scope === 'all' || (scope === 'mine' ? r.mine : scope === 'waiting' ? r.taskId : r.outcome !== 'open'))
      .sort((x, y) => y.startedAt.localeCompare(x.startedAt))
    const placeOf = (r: RecordRow) => r.step?.id ?? r.outcome
    const counts: Record<string, number> = Object.fromEntries([...a.flow.steps.map((s) => s.id), 'approved', 'rejected'].map((id) => [id, rows.filter((r) => placeOf(r) === id).length]))
    const hits = rows.filter((r) => (!stages.length || stages.includes(placeOf(r))) && (!q || Object.values(r.values).some((v) => String(v).toLocaleLowerCase('vi').includes(q))))
    const offset = Number(query.get('offset') ?? 0)
    return { rows: hits.slice(offset, offset + Number(query.get('limit') ?? 50)), total: hits.length, counts, truncated: params.has('many') }
  }
  const taskOf = (id: string) => { for (const a of apps) for (const c of a.cases) if (rowOf(a, c).taskId === id) return { a, c }; return null }
  const closed = () => apiError(404, { message: 'Việc này không còn chờ bạn xử lý.' })
  function advance(a: App, c: Case, values: Record<string, RecordValue>, by: string) {
    const step = a.flow.steps[c.step]!
    for (const f of a.inputs(step.id)) if (Object.hasOwn(values, f.id)) c.values[f.id] = f.type === 'long' ? Number(values[f.id]) : values[f.id]!
    c.past.push({ at: Date.now(), step: step.name, by })
    c.since = Date.now()
    if (values.decision === 'tu-choi') c.outcome = 'rejected'
    else if (++c.step >= a.flow.steps.length) c.outcome = 'approved'
  }
  function detail(id: string): TaskDetailResponse {
    const found = taskOf(id)
    if (!found) throw closed()
    const { a, c } = found
    const step = a.flow.steps[c.step]!
    const review = step.kind === 'review'
    const shown = rowOf(a, c).values
    const described = (fields: CanvasField[]) => fields.filter((f) => Object.hasOwn(shown, f.id)).map((f) => ({ id: f.id, name: f.name, value: String(shown[f.id]) }))
    return { id, taskDefinitionKey: step.id, processDefinitionId: a.item.id, name: step.name, process: a.app.name, processKey: a.id, initiator: c.by, ownRequest: false,
      form: [...a.inputs(step.id).map(formField), ...(review ? [{ id: 'decision', name: 'Quyết định', type: 'enum', required: true, writable: true, enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'tu-choi', name: 'Từ chối' }] },
        { id: 'comment', name: 'Ý kiến', type: 'string', required: false, writable: true }] : [])],
      details: described(a.start), staffData: a.flow.steps.slice(0, c.step).map((s) => ({ step: s.name, fields: described(a.inputs(s.id)) })).filter((s) => s.fields.length),
      ai: null, ruleReasons: null, issueError: null, escalation: null, lastComment: null, changes: [], revisions: [], linked: [], rule: null, mode: review ? 'review' : 'staff', ghi: [], needsPasskey: false } as TaskDetailResponse
  }

  return {
    processes: (): ProcessCatalogItem[] => manager ? [] : apps.map((a) => a.item),
    owns: (route: string, body: unknown): boolean => route === '/workspaces' || route.startsWith('/workspaces/') || route.startsWith('/tasks/wt-')
      || (['/requests', '/agent/preflight'].includes(route) && apps.some((a) => a.item.id === (body as { processId?: string } | undefined)?.processId)),
    respond(route: string, get: boolean, body: unknown, query: string): unknown {
      const input = (body ?? {}) as { processId?: string; values?: Record<string, RecordValue> }
      if (route === '/workspaces') return apps.map(summary)
      if (route.startsWith('/tasks/')) {
        const [, , id, tail] = route.split('/')
        if (tail) throw apiError(404, { message: 'Không có' })
        if (get) return detail(id!)
        const found = taskOf(id!)
        if (!found) throw closed()
        advance(found.a, found.c, params.has('muon') ? {} : input.values ?? {}, params.has('muon') ? 'nv.khac' : me)
        if (params.has('muon')) throw closed()
        return { ok: true }
      }
      if (route === '/agent/preflight') return { missing: [], rule: null, ai: null, verdict: 'hop-le', review: 'Đã đủ thông tin bắt buộc.', nextSteps: [] }
      if (route === '/requests') {
        const a = apps.find((x) => x.item.id === input.processId)!
        const { title, ...values } = input.values ?? {}
        const at = Date.now()
        const c: Case = { id: `${a.id}-moi-${++made}`, title: String(title), by: me, at, since: at, step: 0, outcome: 'open', past: [],
          values: Object.fromEntries(a.start.filter((f) => f.id in values).map((f) => [f.id, f.type === 'long' ? Number(values[f.id]) : values[f.id]!])) }
        a.cases.unshift(c)
        return { process_instance_id: c.id, title: c.title }
      }
      const [, , key, , id] = route.split('/').map(decodeURIComponent)
      const a = apps.find((x) => x.id === key)
      if (!a) throw apiError(404, { message: 'Không tìm thấy ứng dụng' })
      if (route.split('/').length === 3) return { ...summary(a), definition: a.item.id, open: a.w.open, steps: a.flow.steps.map(({ id, name, kind }) => ({ id, name, kind })),
        pages: a.app.pages.filter((p) => !manager || p.kind !== 'create') } satisfies WorkspaceView
      if (!id) return pageOf(a, new URLSearchParams(query))
      const c = a.cases.find((x) => x.id === id)
      if (!c || !sees(a, c)) throw apiError(404, { message: 'Không tìm thấy' })
      return { row: rowOf(a, c), events: [{ at: iso(c.at), text: a.app.create }, ...c.past.map((p) => ({ at: iso(p.at), text: p.step + (p.by === me ? ' (bạn)' : '') }))] } satisfies RecordDetail
    },
  }
}
