// SPDX-License-Identifier: Apache-2.0
// The applications of the mock: the shipped templates, turned into pages by the server's own resolver, with invented cases.
// ?as=nv is an employee (starts cases, handles the first step), ?as=ql a manager (sees every case, handles none), any other
// account has no application. ?empty=1: no cases, ?many=1: a long and cut list, ?mo=page|panel|dialog and ?xem=<view> change
// how cases open and are listed, ?chuaRo=1: the first answer to a new case is lost, ?gap=1: twice as many applications, ?ungdung=<n>: exactly n of them, ?muon=1: someone else finishes the step first,
// ?tep=1: photos, a signature and a file in the first form (?tep=hong: they do not open),
// ?long=1: long names for applications and their cases (and for the organization's words).
import type { CanvasField, CanvasGraph } from '../../server/canvas/types.ts'
import type { HandledRequestItem, ProcessCatalogItem, RequestListItem, RequestTimelineResponse, TaskDetailResponse, TaskSummary } from '../../server/requests/types.ts'
import { requestGuidance } from '../../server/requests/assistance.ts'
import { whoDecides } from '../../server/requests/level-up.ts'
import type { Holder } from '../../server/requests/holder.ts'
import { flowOf, resolveApp, type ResolvedBlock } from '../../server/studio/app.ts'
import { applicationTemplates } from '../../server/studio/templates.ts'
import { defaultWorkspace, views, type Block, type Workspace } from '../../server/studio/workspace.ts'
import type { MeasurePage, RecordDetail, RecordPage, RecordRow, RecordValue, ToldCase, WorkspaceSummary, WorkspaceView } from '../../server/workspaces/types.ts'
import { apiError } from '../src/core/api-error.ts'
import { daysCounted, showDay, wrongOrder } from '../../server/workflow/day.ts'
import { endWord, WITHDRAWN } from '../../server/workflow/progress.ts'
import { measureRows } from '../src/features/workspace/data.ts'
import { tallyOf } from '../../server/workspaces/tally.ts'

const MANAGER = 'quan-tri-quy-trinh', STARTER = 'nhan-vien', MINE = 'nhom-mot', OTHERS = 'nhom-hai'
// Kept out of fixtures.ts, whose accounts shots.mts walks one by one.
export const ACCOUNTS = {
  nv: { name: 'Đỗ Minh Anh', preferred_username: 'nv.minhanh', realm_access: { roles: [STARTER, MINE] } },
  ql: { name: 'Hoàng Gia Linh', preferred_username: 'ql.gialinh', realm_access: { roles: [STARTER, MANAGER] } },
}
// The names behind the logins and the groups of these invented cases (GET /api/roles carries the groups).
export const GROUPS = [{ ma: MINE, ten: 'Tổ Kho', phong_ban: '' }, { ma: OTHERS, ten: 'Tổ Vận hành', phong_ban: '' }]
const PEOPLE: Record<string, string> = { 'nv.minhanh': 'Đỗ Minh Anh', 'nv.khac': 'Lê Quốc Khánh' }
type Case = { id: string; title: string; by: string; at: number; since: number; step: number; outcome: RecordRow['outcome']; values: Record<string, RecordValue>; past: { at: number; step: string; by: string; comment?: string; exception?: string }[] }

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

// What an administrator adds around a form or a case: a note that follows a number, and starts of two other workflows, one of
// which nobody here may start.
const linked = (p: { kind: string; step?: string }, start: CanvasField[], counted: string): ResolvedBlock[] => {
  const [name, code, number] = start as [CanvasField, CanvasField, CanvasField]
  if (p.kind === 'create' || p.step === 'stage1') return [{ id: 'luu-y', type: 'text', tone: 'accent', title: 'Lô lớn', text: 'Trên 100 thì cần hai người cùng kiểm đếm.', when: [{ field: p.step ? counted : number.id, op: 'gt', value: 100 }] }]
  return p.kind === 'record' ? [{ id: 'ban', type: 'button', title: 'Tạo đơn bán cho lô này', action: { kind: 'start', workflow: 'ban-hang', map: { product: name.id, title: code.id } } },
    { id: 'ke-toan', type: 'button', title: 'Gửi kế toán', action: { kind: 'start', workflow: 'ke-toan', map: {} } }] : []
}
// A register row a case belongs to: the start field with its code, and those copied to it.
const RECORDS: Record<string, NonNullable<WorkspaceView['record']>> = { 'thiet-bi': { register: 'so-mau', code: 'assetCode', fields: ['title', 'assetCode'] } }
const KEPT = [['MAY-01', 'Máy in tầng 2'], ['MAY-02', 'Máy chiếu phòng họp'], ['MAY-10', 'Máy lạnh sảnh chính']].map(([code, title]) => ({ code: code!, fields: { title: title!, assetCode: code! } }))

const DAY = 86400_000
const FILES: CanvasField[] = [{ id: 'scene', name: 'Ảnh hiện trường', type: 'photo', required: false }, { id: 'attachment', name: 'Biên bản', type: 'file', required: false }, { id: 'receiver', name: 'Người nhận ký', type: 'signature', required: false }]
const picture = (text: string, hue: number) => new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="hsl(${hue} 40% 78%)"/><path d="M0 900 420 380 700 700 880 520 1200 900" fill="hsl(${hue} 35% 45%)"/><circle cx="930" cy="220" r="90" fill="white"/><text x="60" y="120" font-size="64" font-family="sans-serif">${text}</text></svg>`], { type: 'image/svg+xml' })
const iso = (at: number) => new Date(at).toISOString()
const valueOf = (f: CanvasField, i: number, now: number): RecordValue => f.type === 'photo' ? i % 4 === 3 ? null : (i % 3) + 1 : f.type === 'signature' ? 1 : f.type === 'file' ? `bien-ban-${i + 1}.pdf` : f.type === 'long' ? ((i * 7) % 23 + 1) * (/phí|giá/i.test(f.name) ? 250_000 : 5)
  : f.type === 'enum' ? f.values![i % f.values!.length]!.id : f.type === 'date' ? iso(now + (i % 20) * DAY).slice(0, 10) : `${f.name} ${String.fromCharCode(65 + (i % 6))}${i + 1}`

// The days between two dates of the form, as the server counts them; in the samples the last day is a few after the first.
const counted = (start: CanvasField[], values: Record<string, RecordValue>, sample?: number) => {
  for (const { id, count } of start) if (count) {
    if (sample !== undefined) values[count.to] = iso(Date.parse(String(values[count.from])) + (sample % 4) * DAY).slice(0, 10)
    values[id] = daysCounted(values[count.from], values[count.to])
  }
  return values
}

// As the server: a refusal, like a call for a supplement, goes to the sender with its reason.
export function needReason(values?: Record<string, unknown>): void {
  if (values?.decision === 'tu-choi' && !String(values.comment ?? '').trim()) throw apiError(400, { message: 'Hãy nêu lý do từ chối để người gửi được biết' })
}

export const withdrawnTooLate = () => apiError(409, { code: 'withdraw-late', message: 'Đã có người xử lý hồ sơ này nên không rút lại được nữa. Hồ sơ vẫn đi tiếp như bình thường.' })

export function workspacesMock(params: URLSearchParams, user: { preferred_username: string; realm_access: { roles: string[] } }) {
  const me = user.preferred_username
  const roles = user.realm_access.roles
  const known = roles.includes(MINE) || (roles.includes(MANAGER) && roles.includes(STARTER))
  const manager = known && roles.includes(MANAGER)
  // ?bao=1: an account with no part in these applications, whose group is told of their results.
  const toldOnly = params.has('bao') && !known
  const read = new Set<string>()
  const now = Date.now()
  let made = 0
  // As the BFF: one request id, one case.
  const sent = new Map<string, string>()
  // ?chuaRo=tre: the first case arrives only while it is asked about the second time. ?chuaRo=mat: it never does.
  const lost = params.get('chuaRo') ?? ''
  let late: { id: string; asked: number; over?: boolean; arrive: () => void } | undefined

  const wanted = params.get('ungdung')
  const nth = (i: number) => { const t = applicationTemplates[i % applicationTemplates.length]!, turn = Math.floor(i / applicationTemplates.length) + 1; return turn === 1 ? t : { ...t, id: `${t.id}-${turn}`, name: `${t.name} ${turn}` } }
  const kinds = wanted !== null ? Array.from({ length: Number(wanted) }, (_, i) => nth(i)) : params.has('gap') ? [...applicationTemplates, ...applicationTemplates.map((t) => ({ ...t, id: t.id + '-2', name: t.name + ' 2' }))] : applicationTemplates
  const long = params.has('long')
  // One application as the pages, the lists and the catalog read it. fresh: this account put it into use in this session.
  function entry(id: string, name: string, description: string, graph: CanvasGraph, w: Workspace, fresh = false) {
    const flow = flowOf(graph)
    const inputs = (step: string): CanvasField[] => (graph.nodes.find((x) => x.id === step)?.props as { fields?: CanvasField[] } | undefined)?.fields ?? []
    const start = inputs(graph.nodes.find((x) => x.kind === 'start')!.id)
    const item: ProcessCatalogItem = { workspace: w, id: `${id}:1:mock`, key: id, name, description, department: '', starters: graph.process.starters ?? [], document: null, congKhai: null,
      fields: start.map(formField), steps: flow.steps.map((s) => ({ id: s.id, name: s.name, state: 'next' })) }
    return { id, app: resolveApp(flow, w), flow, w, inputs, start, cases: [] as Case[], item, graph, fresh, stopped: false }
  }
  const apps = known || toldOnly ? kinds.map((k, n) => {
    const t = long ? { ...k, name: `${k.name} dành cho các chi nhánh và điểm làm việc ở xa` } : k
    const graph = t.create({ manager: MANAGER, starter: STARTER, steps: t.steps.map((_, i) => i % 2 ? OTHERS : MINE) })
    graph.process.name = t.name
    if (params.has('tep')) (graph.nodes.find((x) => x.kind === 'start')!.props as { fields: CanvasField[] }).fields.push(...FILES)
    const number = (graph.nodes.find((x) => x.kind === 'start')!.props as { fields: CanvasField[] }).fields.find((f) => f.type === 'long')
    const w: Workspace = structuredClone(graph.process.workspace!)
    const view = views.find((v) => v === params.get('xem'))
    const open = (['page', 'panel', 'dialog'] as const).find((o) => o === params.get('mo'))
    if (view) w.view = view
    if (long) { w.subject += ' của chi nhánh ở xa'; w.create += ' của chi nhánh ở xa' }
    w.open = open ?? (['panel', 'page', 'dialog', 'page'] as const)[n % 4]!
    w.palette = (['blue', 'teal', 'indigo'] as const)[n % 3]!
    if (t.id === 'nhap-kho' && number) w.pages.push({ id: 'bao-cao', kind: 'custom', title: 'Báo cáo', audience: [], nav: true, blocks: report(number.id) })
    const made = entry(t.id, t.name, t.summary, graph, w), { app, flow, inputs, start } = made
    if (t.id === 'nhap-kho') for (const p of app.pages) p.blocks.push(...linked(p, start, flow.steps[0]!.fields[0]!.id))
    const count = params.has('empty') ? 0 : params.has('many') ? 400 : 26
    const cases = Array.from({ length: count }, (_, i): Case => {
      const place = i % (flow.steps.length + 2)
      const step = Math.min(place, flow.steps.length)
      const at = now - (i * 1.7 + 0.2) * DAY
      const handled = flow.steps.slice(0, step)
      const rejects = flow.steps.some((s) => s.kind === 'review') && i % 11 === 6
      return { id: `${t.id}-${i + 1}`, title: `${app.subject} ${String(i + 1).padStart(3, '0')}${long ? ' cần kiểm tra lại số lượng, tình trạng và người nhận trước khi chuyển sang bước sau, mã LO-2026-12-CHI-NHANH-MIEN-TRUNG-0001' : ''}`, by: i % 3 || toldOnly ? 'nv.khac' : me, at, since: at + 0.1 * DAY, step,
        outcome: step < flow.steps.length ? 'open' : rejects ? 'rejected' : i % 13 === 11 ? 'cancelled' : 'approved',
        values: counted(start, Object.fromEntries([...start, ...handled.flatMap((s) => inputs(s.id))].filter((f) => f.id !== 'title').map((f) => [f.id, valueOf(f, i, now)])), i),
        past: handled.map((s, k) => ({ at: at + (k + 1) * 0.02 * DAY, step: s.name, by: k % 2 || toldOnly ? 'nv.khac' : me,
          ...(s.kind === 'review' && { comment: 'Đồng ý, nhớ giữ lại hóa đơn.', ...(i % 2 === 0 && { exception: 'Máy cũ hỏng, không chờ báo giá thứ ba được.' }) }) })) }
    })
    return { ...made, cases }
  }) : []
  type App = typeof apps[number]
  const maySend = (a: App) => !toldOnly && !a.stopped && (a.fresh ? !a.graph.process.starters || a.graph.process.starters.some((r) => roles.includes(r)) : !manager)

  function formField(f: CanvasField) {
    return { id: f.id, name: f.name, type: ['long', 'date', 'enum'].includes(f.type) ? f.type : 'string', required: f.required, readable: true, writable: true, ...(f.count && { count: f.count }),
      ...(f.type === 'enum' && { enumValues: f.values!.map(({ id, name }) => ({ id, name })) }), ...(!['string', 'long', 'date', 'enum', 'file'].includes(f.type) && { device: f.type as 'photo' }) }
  }
  // ?moiBuoc=1: every step waits for this person, so one that closes opens the next.
  const mayDo = (a: App, c: Case) => (a.fresh ? c.outcome === 'open' && !!(a.graph.nodes.find((x) => x.id === a.flow.steps[c.step]!.id)!.props as { groups?: string[] }).groups?.some((g) => roles.includes(g))
    : !manager && !toldOnly && c.outcome === 'open' && (params.has('moiBuoc') || c.step % 2 === 0))
  const told = (c: Case) => toldOnly && ['approved', 'rejected'].includes(c.outcome) && now - c.since < 30 * DAY
  const sees = (a: App, c: Case) => told(c) || manager || c.by === me || mayDo(a, c) || c.past.some((p) => p.by === me)
  const takenBack = (c: Case) => c.outcome === 'withdrawn' ? [{ at: iso(c.since), text: 'Rút lại đề nghị' }] : []
  const varsOf = (a: App, c: Case) => ({ initiator: me, approvalTrail: JSON.stringify(a.flow.steps.slice(0, c.step).filter((s) => s.kind === 'review').map((s) => ({ step: s.name, decision: 'duyet' }))) })
  const endingOf = (a: App, c: Case) => c.outcome === 'open' ? null : endWord({ approved: 'end-approved', rejected: 'end-rejected', cancelled: null, withdrawn: null }[c.outcome], varsOf(a, c), c.outcome === 'withdrawn' ? WITHDRAWN : null)
  // As the server: every third open case stands with somebody else than its group, and only its sender and a manager read with whom.
  const holderOf = (a: App, c: Case): Holder | null => {
    if (c.outcome !== 'open') return null
    const work = a.flow.steps[c.step]!.kind === 'review' ? {} : { work: true as const }, group = GROUPS[c.step % 2]!.ten
    return a.cases.indexOf(c) % 6 !== 3 ? { name: group, ...work } : c.by === me || manager ? { name: 'Ban Giám đốc', instead: group, ...work } : null
  }
  const rowOf = (a: App, c: Case): RecordRow => {
    const step = c.outcome === 'open' ? a.flow.steps[c.step]! : null
    const names = new Map([...a.start, ...a.flow.steps.flatMap((s) => a.inputs(s.id))].map((f) => [f.id, f]))
    const shown = Object.fromEntries(Object.entries(c.values).map(([id, v]) => [id, names.get(id)?.values?.find((x) => x.id === v)?.name ?? v]))
    return { id: c.id, title: c.title, step: step && { id: step.id, name: step.name }, holder: holderOf(a, c), outcome: c.outcome, ending: endingOf(a, c), startedAt: iso(c.at), since: step ? iso(c.since) : null, endedAt: step ? null : iso(c.since),
      mine: c.by === me, taskId: mayDo(a, c) ? `wt-${c.id}-${c.step}` : null, values: { title: c.title, ...shown } }
  }
  const summary = (a: App): WorkspaceSummary => ({ key: a.id, name: a.app.name, subject: a.app.subject, create: a.app.create, palette: a.w.palette, waiting: a.cases.filter((c) => mayDo(a, c)).length, canStart: maySend(a), manage: a.fresh || manager })
  const LATE = 3 * DAY
  const pageOf = (a: App, query: URLSearchParams): RecordPage => {
    const scope = query.get('scope') ?? 'all', stages = query.get('stage')?.split(',') ?? [], q = (query.get('q') ?? '').toLocaleLowerCase('vi')
    const all = a.cases.filter((c) => sees(a, c)).map((c) => rowOf(a, c))
    const rows = all.filter((r) => scope === 'all' || (scope === 'mine' ? r.mine : scope === 'waiting' ? r.taskId : (r.outcome === 'open') === (scope === 'open')))
      .sort((x, y) => scope === 'waiting' ? x.since!.localeCompare(y.since!) : y.startedAt.localeCompare(x.startedAt))
    const placeOf = (r: RecordRow) => r.step?.id ?? r.outcome
    const counts: Record<string, number> = Object.fromEntries([...a.flow.steps.map((s) => s.id), 'approved', 'rejected', 'cancelled', 'withdrawn'].map((id) => [id, rows.filter((r) => placeOf(r) === id).length]))
    const hits = rows.filter((r) => (!stages.length || stages.includes(placeOf(r))) && (!q || Object.values(r.values).some((v) => [v, showDay(v)].some((x) => String(x).toLocaleLowerCase('vi').includes(q)))))
    const offset = Number(query.get('offset') ?? 0)
    return { rows: hits.slice(offset, offset + Number(query.get('limit') ?? 50)), total: hits.length, counts, tally: tallyOf(all), truncated: params.has('many') }
  }
  const measureOf = (a: App, query: URLSearchParams): MeasurePage => {
    const [by, field, sum] = ['by', 'field', 'sum'].map((k) => query.get(k) ?? undefined)
    const all = new URLSearchParams([...query, ['limit', '100000']])
    return { ...measureRows(pageOf(a, all).rows, a.flow.steps, { by: by as 'stage', field, sum }), truncated: params.has('many') }
  }
  const toldCases = (): ToldCase[] => apps.flatMap((a) => a.cases.filter((c) => told(c) && !read.has(c.id)).map((c) => ({ id: c.id, key: a.id, title: c.title, process: a.app.name, sender: PEOPLE[c.by] ?? c.by,
    outcome: c.outcome as ToldCase['outcome'], ending: endingOf(a, c)!, endedAt: iso(c.since) }))).sort((x, y) => y.endedAt.localeCompare(x.endedAt)).slice(0, Number(params.get('bao')) || 3)
  const taskOf = (id: string) => { for (const a of apps) for (const c of a.cases) if (rowOf(a, c).taskId === id) return { a, c }; return null }
  const closed = () => apiError(404, { message: 'Việc này không còn chờ bạn xử lý.' })
  function advance(a: App, c: Case, values: Record<string, RecordValue>, by: string) {
    const step = a.flow.steps[c.step]!
    for (const f of a.inputs(step.id)) if (Object.hasOwn(values, f.id)) c.values[f.id] = f.type === 'long' ? Number(values[f.id]) : values[f.id]!
    c.past.push({ at: Date.now(), step: step.name, by, ...(values.comment && { comment: String(values.comment) }) })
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
    return { id, taskDefinitionKey: step.id, processDefinitionId: a.item.id, processInstanceId: c.id, name: step.name, process: a.app.name, processKey: a.id, initiator: c.by, initiatorName: PEOPLE[c.by] ?? null, amount: null, ownRequest: false, ownRequestNote: whoDecides(undefined), reminder: null,
      form: [...a.inputs(step.id).map(formField), ...(review ? [{ id: 'decision', name: 'Quyết định', type: 'enum', required: true, writable: true, enumValues: [{ id: 'duyet', name: 'Duyệt' }, { id: 'tu-choi', name: 'Từ chối' }] },
        { id: 'comment', name: 'Ý kiến', type: 'string', required: false, writable: true }] : [])],
      details: described(a.start), empty: a.start.filter((f) => f.type !== 'photo' && [null, undefined, ''].includes(shown[f.id] as string)).map((f) => ({ id: f.id, name: f.name, ...(f.required && { asked: true as const }) })), expense: false, staffData: a.flow.steps.slice(0, c.step).map((s) => ({ step: s.name, fields: described(a.inputs(s.id)) })).filter((s) => s.fields.length),
      ai: null, ruleReasons: null, issueError: null, approvedAt: null, escalation: null, lastComment: null, changes: [], revisions: [], linked: [], rule: null, mode: review ? 'review' : 'staff', ghi: [], needsPasskey: false } as TaskDetailResponse
  }

  const caseOf = (id: string) => { for (const a of apps) for (const c of a.cases) if (c.id === id && c.by === me) return { a, c }; return null }
  const statusOf = (a: App, c: Case) => c.outcome === 'open' ? a.flow.steps[c.step]!.name : endingOf(a, c)!
  // What the sender entered, as the BFF gives it back; a photo is counted here, so its field is left out.
  const entered = (a: App, c: Case) => a.start.filter((f) => f.id !== 'title' && f.type !== 'photo' && ![null, undefined, ''].includes(c.values[f.id] as string))
  const described = (a: App, c: Case) => [...a.start.filter((f) => f.id === 'title').map((f) => ({ id: f.id, name: f.name, value: c.title })),
    ...entered(a, c).map((f) => { const { device } = formField(f) as { device?: 'photo' }; return { id: f.id, name: f.name, value: (f.type === 'long' ? Number(c.values[f.id]).toLocaleString('vi-VN') : f.type === 'date' ? showDay(c.values[f.id]) : f.values?.find((v) => v.id === c.values[f.id])?.name ?? c.values[f.id]) as string, ...(device && { device }) } })]
  const resend = (a: App, c: Case) => { const once = entered(a, c).filter((f) => f.type === 'signature' || f.type === 'location')
    return { definition: a.item.id, again: once.map((f) => f.name), fields: a.start.map((f) => { const { id, name, type, device } = formField(f) as { id: string; name: string; type: string; device?: 'photo' }; return { id, name, type, ...(device && { device }) } }),
      values: { title: c.title, ...Object.fromEntries(entered(a, c).filter((f) => !once.includes(f)).map((f) => [f.id, String(c.values[f.id])])) } } }
  const guidanceOf = (a: App, c: Case) => requestGuidance(c.outcome === 'open' ? {} : { endTime: iso(c.since), endActivityId: { approved: 'end-approved', rejected: 'end-rejected', cancelled: null, withdrawn: null }[c.outcome], deleteReason: c.outcome === 'withdrawn' ? WITHDRAWN : null }, varsOf(a, c), null, { hoSo: a.app.subject, deNghi: a.app.subject }, { hasIssue: false, holder: holderOf(a, c) })
  function timeline(id: string): RequestTimelineResponse {
    const { a, c } = caseOf(id)!
    const state = (i: number) => i < c.step ? 'done' : c.outcome !== 'open' ? 'skipped' : i === c.step ? 'current' : 'next'
    return { processInstanceId: id, process: a.app.name, processKey: a.id, title: c.title, status: statusOf(a, c), done: c.outcome !== 'open', running: false, waitingSince: c.outcome === 'open' ? iso(c.since) : null, overdue: c.outcome === 'open' && now - c.since >= LATE, taskId: null, documentId: null, paper: null,
      steps: c.outcome === 'withdrawn' ? [] : a.flow.steps.map((s, i) => ({ id: s.id, name: s.name, state: state(i), ...(c.past[i] && { at: iso(c.past[i]!.at), byName: PEOPLE[c.past[i]!.by] ?? c.past[i]!.by }) })), progress: null,
      events: [{ at: iso(c.at), text: a.app.create }, ...c.past.map((p) => ({ at: iso(p.at), text: p.step })), ...takenBack(c)], seals: [], sent: described(a, c),
      guidance: guidanceOf(a, c), resend: ['open', 'approved'].includes(c.outcome) ? null : resend(a, c), passedOver: null, canWithdraw: c.outcome === 'open' && !c.past.length, asksMore: false } as unknown as RequestTimelineResponse
  }

  return {
    // The everyday lists (GET /api/tasks, /api/requests) carry the same cases.
    tasks: (): TaskSummary[] => apps.flatMap((a) => a.cases.filter((c) => mayDo(a, c)).slice(0, 4).map((c) => { const step = a.flow.steps[c.step]!; return { workspace: a.w, id: rowOf(a, c).taskId!, name: step.name, taskDefinitionKey: step.id,
      processDefinitionId: a.item.id, mode: step.kind === 'review' ? 'review' : 'staff', createTime: iso(c.since), title: c.title, initiator: c.by, initiatorName: PEOPLE[c.by] ?? null, amount: null, overdue: Date.now() - c.since >= 72 * 3600_000, reminder: null, ruleWhy: null, question: null, impactWhy: null, aiVerdict: undefined, ownRequest: false, escalation: null, processKey: a.id, process: a.app.name,
      impactLevel: null, impactFailed: false, review: step.kind === 'review' } as TaskSummary })),
    handled: (): HandledRequestItem[] => apps.flatMap((a) => a.cases.filter((c) => c.past.some((p) => p.by === me)).map((c) => {
      const k = c.past.findLastIndex((p) => p.by === me)
      return { processInstanceId: c.id, process: a.app.name, title: c.title, initiatorName: PEOPLE[c.by] ?? null, amount: null, decision: a.flow.steps[k]?.kind === 'review' ? c.outcome === 'rejected' && k === c.past.length - 1 ? 'tu-choi' : 'duyet' : null, decidedAt: iso(c.past[k]!.at),
        waitingFor: c.outcome === 'open' ? a.flow.steps[c.step]!.name : null, holder: holderOf(a, c), withSender: false, ahead: [], ending: endingOf(a, c), endedAt: c.outcome === 'open' ? null : iso(c.since), escalation: null, issueError: null, paper: null, href: `#/ung-dung/${a.id}/ho-so/${c.id}` }
    })),
    requests: (): RequestListItem[] => apps.flatMap((a) => a.cases.filter((c) => c.by === me).slice(0, 4).map((c) => ({ owner: me, process_instance_id: c.id, process_key: a.id, title: c.title, created_at: iso(c.at), process: a.app.name, status: statusOf(a, c),
      amount: null, done: c.outcome !== 'open', running: false, comment: null, taskId: null, waitingSince: c.outcome === 'open' ? iso(c.since) : null, overdue: c.outcome === 'open' && now - c.since >= LATE, escalation: null, guidance: guidanceOf(a, c), revisions: [] }) as RequestListItem)),
    processes: (): ProcessCatalogItem[] => apps.filter(maySend).map((a) => a.item),
    // What an administrator does here: puts an application into use, stops one and lists them.
    publish(key: string, graph: CanvasGraph) {
      const next = entry(key, graph.process.name, graph.process.description, graph, graph.process.workspace ?? defaultWorkspace(), true), at = apps.findIndex((a) => a.id === key)
      if (at < 0) apps.push(next)
      else apps[at] = { ...next, cases: apps[at]!.cases }
    },
    intake(key: string, open: boolean): boolean { const a = apps.find((x) => x.id === key); if (a) a.stopped = !open; return !!a },
    deployed: (key: string) => { const a = apps.find((x) => x.id === key)!; return { stopped: a.stopped, graph: a.graph } },
    owns: (route: string, body: unknown): boolean => route === '/told' || route.startsWith('/told/') || route === '/registers/so-mau/match' || route === '/workspaces' || route.startsWith('/workspaces/') || route.startsWith('/tasks/wt-') || (/^\/requests\/[\w-]+\/(timeline|withdraw)$/.test(route) && !!caseOf(route.split('/')[2]!))
      || route === '/requests/sent' || (['/requests', '/agent/preflight'].includes(route) && apps.some((a) => a.item.id === (body as { processId?: string } | undefined)?.processId)),
    respond(route: string, get: boolean, body: unknown, query: string): unknown {
      const input = (body ?? {}) as { processId?: string; requestId?: string; values?: Record<string, RecordValue> }
      if (route === '/told') return toldCases()
      if (route.startsWith('/told/')) { read.add(decodeURIComponent(route.split('/')[2]!)); return { ok: true } }
      if (route === '/workspaces') return toldOnly ? [] : apps.map(summary)
      if (route === '/registers/so-mau/match') {
        const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(\D)0+/g, '$1')
        const { code, fields } = body as { code: string; fields: Record<string, string> }
        return KEPT.filter((r) => bare(r.code).startsWith(bare(code))).map((r) => ({ code: r.code, fields: r.fields.title === fields.title ? { title: r.fields.title } : {} }))
      }
      if (route === '/requests/sent') {
        const run = sent.get(input.requestId ?? '')
        if (run) return { state: 'received', process_instance_id: run }
        if (late?.id !== input.requestId || late?.over) return { state: 'none' }
        if (!late!.asked++) return { state: 'waiting' }
        if (lost === 'mat') { late!.over = true; return { state: 'none' } }
        late!.arrive()
        return { state: 'received', process_instance_id: sent.get(input.requestId!) }
      }
      if (route.endsWith('/withdraw')) {
        const { a, c } = caseOf(route.split('/')[2]!)!
        // ?tranh=1: somebody acts on the case first.
        if (params.has('tranh') && c.outcome === 'open' && !c.past.length) advance(a, c, {}, 'nv.khac')
        if (c.past.length) throw withdrawnTooLate()
        if (c.outcome === 'open') Object.assign(c, { outcome: 'withdrawn', since: Date.now() })
        return { ok: true }
      }
      if (route.startsWith('/requests/')) return timeline(route.split('/')[2]!)
      if (route.startsWith('/tasks/')) {
        const [, , id, tail] = route.split('/')
        if (tail) throw apiError(404, { message: 'Không có' })
        if (get) return detail(id!)
        const found = taskOf(id!)
        if (!found) throw closed()
        needReason(input.values)
        advance(found.a, found.c, params.has('muon') ? {} : input.values ?? {}, params.has('muon') ? 'nv.khac' : me)
        if (params.has('muon')) throw closed()
        return { ok: true }
      }
      if (route === '/agent/preflight') return { missing: [], rule: null, ai: null, verdict: 'hop-le', by: 'luat', review: 'Đã đủ thông tin bắt buộc.', nextSteps: [] }
      if (route === '/requests') {
        const a = apps.find((x) => x.item.id === input.processId)!
        const { title, ...values } = input.values ?? {}
        for (const { count } of a.start) if (count && wrongOrder(values[count.from], values[count.to])) throw apiError(400, { message: `"${a.start.find((f) => f.id === count.to)!.name}" phải từ "${a.start.find((f) => f.id === count.from)!.name}" trở đi` })
        counted(a.start, values)
        const at = Date.now()
        const c: Case = { id: `${a.id}-moi-${++made}`, title: String(title), by: me, at, since: at, step: 0, outcome: 'open', past: [],
          values: Object.fromEntries(a.start.filter((f) => f.id in values).map((f) => [f.id, f.type === 'long' ? Number(values[f.id]) : values[f.id]!])) }
        const again = sent.get(input.requestId ?? '')
        const first = again && a.cases.find((x) => x.id === again)
        if (first && JSON.stringify([first.title, first.values]) !== JSON.stringify([c.title, c.values])) throw apiError(409, { code: 'record-conflict', message: `Biểu mẫu này đã được gửi trước đó thành “${first.title}” với nội dung khác, nên nội dung vừa sửa chưa được gửi. Mở đề nghị đó để xem, hoặc gửi thành đề nghị mới.`, process_instance_id: again })
        if (again) return { process_instance_id: again, title: c.title }
        const arrive = () => { a.cases.unshift(c); if (input.requestId) sent.set(input.requestId, c.id) }
        if (late && !late.over && late.id === input.requestId) throw apiError(409, { code: 'record-conflict', message: 'Biểu mẫu này đã được gửi với nội dung khác và chưa rõ kết quả, nên nội dung vừa sửa chưa được gửi.' })
        if (['tre', 'mat'].includes(lost) && !late && !sent.size) {
          late = { id: input.requestId!, asked: 0, arrive }
          throw apiError(502, { code: 'start-uncertain', message: 'Chưa xác nhận được đã gửi hay chưa. Gửi lại để kiểm tra, hệ thống không tạo trùng.' })
        }
        arrive()
        if (params.has('chuaRo') && !lost && sent.size === 1) throw apiError(502, { code: 'start-uncertain', message: 'Chưa xác nhận được đã gửi hay chưa. Gửi lại để kiểm tra, hệ thống không tạo trùng.' })
        // A register keeps its own values when a new case names a row it already has.
        const row = RECORDS[a.id] && KEPT.find((r) => r.code === values.assetCode)
        return { process_instance_id: c.id, title: c.title, ...(row && { record: { code: row.code, created: false, differences: row.fields.title === c.title ? [] : [{ field: 'title', name: a.start[0]!.name }] } }) }
      }
      const [, , key, , id, files, field, at = '0'] = route.split('/').map(decodeURIComponent)
      const a = apps.find((x) => x.id === key)
      if (!a) throw apiError(404, { message: 'Không tìm thấy ứng dụng' })
      if (route.split('/').length === 3) return { ...summary(a), definition: a.item.id, open: a.w.open, steps: a.flow.steps.map(({ id, name, kind }) => ({ id, name, kind })),
        pages: (toldOnly ? a.app.pages.filter((p) => p.kind === 'record').map((p) => ({ ...p, blocks: p.blocks.map((b) => (b.fields ? { ...b, fields: b.fields.filter((f) => a.start.some((x) => x.id === f.id)) } : b)) })) : a.app.pages).filter((p) => toldOnly || a.fresh || !manager || p.kind !== 'create'), ...(!manager && RECORDS[a.id] && { record: RECORDS[a.id] }), ...(a.stopped && { stopped: true as const }) } satisfies WorkspaceView
      if (route.endsWith('/measure')) return measureOf(a, new URLSearchParams(query))
      if (!id) return pageOf(a, new URLSearchParams(query))
      const c = a.cases.find((x) => x.id === id)
      if (!c || !sees(a, c)) throw apiError(404, { message: 'Không tìm thấy' })
      if (files) {
        if (params.get('tep') === 'hong') throw apiError(502, { message: 'Lỗi thử nghiệm' })
        const type = a.start.find((f) => f.id === field)?.type, held = c.values[field!]
        if (type === 'file' && held) return new Blob(['%PDF-1.7 mock'], { type: 'application/pdf' })
        if (!['photo', 'signature'].includes(type!) || Number(at) >= Number(held)) throw apiError(404, { message: 'Không tìm thấy' })
        return picture(`${c.title} · ${Number(at) + 1}`, (a.cases.indexOf(c) * 47 + Number(at) * 90) % 360)
      }
      if (told(c)) {
        const row = rowOf(a, c), own = ['title', ...a.start.map((f) => f.id)]
        return { row: { ...row, values: Object.fromEntries(Object.entries(row.values).filter(([id]) => own.includes(id))) }, events: [{ at: iso(c.at), text: a.app.create }, { at: iso(c.since), text: row.ending! }], done: [], steps: [],
          told: { sender: PEOPLE[c.by] ?? c.by, read: read.has(c.id) } } satisfies RecordDetail
      }
      const decided = c.outcome === 'approved' && c.past.some((p, i) => p.by === me && a.flow.steps[i]!.kind === 'review')
      return { row: rowOf(a, c), ...(c.by !== me && { sender: PEOPLE[c.by] ?? c.by }), ...(decided && { paper: { id: 'vb-' + c.id, issuedAt: iso(c.since), revoked: false } }), events: [{ at: iso(c.at), text: a.app.create }, ...c.past.map((p) => ({ at: iso(p.at), text: p.step + (p.by === me ? ' (bạn)' : '') })), ...takenBack(c)], done: c.past.flatMap((p, i) => p.by === me ? [`wt-${c.id}-${i}`] : []),
        steps: [...c.past.map((p, i) => ({ id: a.flow.steps[i]!.id, name: p.step, state: 'done' as const, at: iso(p.at), ...(a.flow.steps[i]!.kind === 'review' && { decision: c.outcome === 'rejected' && i === c.past.length - 1 ? 'tu-choi' : 'duyet' }),
          ...(p.by === me ? { byName: 'Bạn', ...(p.comment && { comment: p.comment }), ...(p.exception && { exception: p.exception }) } : (manager || c.by === me) && a.flow.steps[i]!.kind === 'review' && { byName: PEOPLE[p.by] ?? p.by }) })),
        ...(c.outcome === 'open' ? a.flow.steps.slice(c.step).map((s, i) => ({ id: s.id, name: s.name, state: i ? 'next' as const : 'current' as const })) : [])] } satisfies RecordDetail
    },
  }
}
