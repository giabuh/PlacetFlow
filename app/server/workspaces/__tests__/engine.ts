// SPDX-License-Identifier: Apache-2.0
// A small engine for the application tests: definitions, cases and open tasks in memory, answering the queries the routes send
// with the filters they carry. The process is an equipment request, a business no template or bundled process knows.
import type { TestContext } from 'node:test'
import { buildApp, type AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import type { Grant } from '../../registers/link.ts'
import type { Book } from '../../registers/model.ts'
import type { FlowableProcessDefinition } from '../../workflow/types.ts'

export const KEY = 'cap-thiet-bi'
const ADMIN = 'quan-tri-quy-trinh'
// The names of the groups, for a test that reads who has a step (engine's `first`).
export const NAMES = async (path: string): Promise<unknown> => (path.startsWith('/data/vai_tro?') ? [{ ma: 'kho', ten: 'Tổ Kho' }, { ma: 'truong-phong', ten: 'Trưởng phòng Hành chính' }] : undefined)
export const PEOPLE = {
  'khach': ['khach'], // no part in anything
  'an': ['nhan-vien'], 'binh': ['nhan-vien'], 'dung': ['nhan-vien'], // may send; dung never did
  'kho.moi': ['kho'], // holds the open check step
  'sep': ['truong-phong'],
  'kho.cu': [], // completed the check of c2, then left the group
  'sep.cu': [], // approved c3, then left the group
  'quan.ly': [ADMIN, 'quan-ly'],
  'quan.tri.khac': [ADMIN, 'phong-khac'],
} satisfies Record<string, string[]>
export type Person = keyof typeof PEOPLE

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const object = (id: string, value: string) => `<dataObject id="${id}"><extensionElements><flowable:value>${esc(value)}</flowable:value></extensionElements></dataObject>`
const field = (id: string, name: string, type = 'string', body = '') => `<flowable:formProperty id="${id}" name="${name}" type="${type}">${body}</flowable:formProperty>`
const form = (...f: string[]) => `<extensionElements>${f.join('')}</extensionElements>`
const flow = (from: string, to: string, when = '') => `<sequenceFlow id="${from}-${to}" sourceRef="${from}" targetRef="${to}">${when && `<conditionExpression>\${decision == '${when}'}</conditionExpression>`}</sequenceFlow>`
export type Shape = { start: string[]; rules: object; workspace?: object; managers?: string; starters?: string; extra?: string }
export const xmlOf = ({ start, rules, workspace, managers = 'quan-ly', extra = '' }: Shape) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="${KEY}" name="Cấp thiết bị">
${object('quanLyNhom', managers)}${object('taskFields', JSON.stringify(rules))}${object('deviceFields', '{"photo":"photo"}')}${object('caNhan', '{"idCard":{"mode":"mask"}}')}
${workspace ? object('giaoDien', JSON.stringify(workspace)) : ''}${extra}
<startEvent id="start" name="Đề nghị thiết bị">${form(...start)}</startEvent>
<userTask id="check" name="Kiểm kho" flowable:candidateGroups="kho">${form(field('counted', 'Số còn trong kho', 'long'))}</userTask>
<userTask id="approve" name="Duyệt cấp" flowable:candidateGroups="truong-phong">${form(field('decision', 'Quyết định', 'enum'), field('comment', 'Ý kiến'))}</userTask>
<exclusiveGateway id="g"/>
<userTask id="more" name="Bổ sung" flowable:assignee="\${initiator}">${form(field('title', 'Nội dung'))}</userTask>
<userTask id="handover" name="Bàn giao" flowable:candidateGroups="ban-giao">${form(field('bin', 'Kệ'), field('photo', 'Ảnh'))}</userTask>
<endEvent id="end-approved"/><endEvent id="end-rejected"/>
${flow('start', 'check')}${flow('check', 'approve')}${flow('approve', 'g')}${flow('g', 'handover', 'duyet')}${flow('g', 'more', 'bo-sung')}${flow('g', 'end-rejected', 'tu-choi')}${flow('more', 'check')}${flow('handover', 'end-approved')}
</process></definitions>`

const title = field('title', 'Nội dung'), item = field('item', 'Thiết bị'), idCard = field('idCard', 'Số giấy tờ')
const kind = field('kind', 'Loại', 'enum', '<flowable:value id="m" name="Máy móc"/>')
const page = (id: string, more: object) => ({ id, kind: 'custom', title: 'Trang ' + id, audience: [], nav: true, blocks: [], ...more })
export const workspace = { version: 2, subject: 'Phiếu thiết bị', create: 'Xin thiết bị', open: 'panel', view: 'board', palette: 'teal', registers: [], workflows: ['mua-moi'],
  // Someone may write an audience for a page the workflow gives nobody: it must not matter for a right.
  pages: [
    page('kho', { audience: ['kho'], blocks: [{ id: 'r', type: 'records', view: 'table' }] }),
    page('all', { blocks: [
      { id: 'costly', type: 'text', text: 'Hồ sơ giá trị lớn', when: [{ field: 'price', op: 'gt', value: 500 }] },
      { id: 'sum', type: 'stats', measure: { sum: 'price' } },
      { id: 'box', type: 'section', children: [
        { id: 'inner', type: 'summary' },
        { id: 'go', type: 'button', title: 'Mở', action: { kind: 'page', page: 'step-check' } },
        { id: 'buy', type: 'button', title: 'Mua', action: { kind: 'start', workflow: 'mua-moi', map: { name: 'item', budget: 'price' } } }] },
      { id: 'only', type: 'section', children: [{ id: 'total', type: 'chart', measure: { by: 'field', field: 'price' } }] },
      { id: 'new', type: 'button', title: 'Tạo', action: { kind: 'create' } }] }),
  ] }
// The first version asks for a price; the second drops it and asks how urgent the request is.
export const V1: Shape = { start: [title, item, field('price', 'Giá', 'long'), idCard, field('attachment', 'Báo giá'), kind], rules: { check: { read: ['title', 'item', 'idCard'], write: ['counted'] } }, workspace }
export const V2: Shape = { ...V1, start: [title, item, field('urgent', 'Mức gấp'), idCard], rules: { check: { read: ['title', 'item', 'urgent'], write: ['counted'] } },
  workspace: { ...workspace, pages: [workspace.pages[0]] } }

type Task = { step: string; name: string; since?: string; groups: string[]; users?: string[]; assignee?: string; category?: string }
export type FakeCase = { id: string; def: string; at: string; end?: string; endId?: string; vars: Record<string, unknown>; task?: Task; done?: Done[]; deleteReason?: string }
// Finished tasks as the engine keeps them: the service account completes them, so the person is only in the task's own variable (by), which
// tasks finished before it existed do not have. reason: ended by a timer or a stop.
type Done = { step: string; name: string; at: string; reason?: string; by?: string }
export const checking: Task = { step: 'check', name: 'Kiểm kho', groups: ['kho'] }
const approving: Task = { step: 'approve', name: 'Duyệt cấp', groups: ['truong-phong'] }
// What the platform leaves in the variables of every case. None of it may ever come out.
export const SECRETS = { aiReview: 'nhận xét nội bộ của AI', aiVerdict: 'can-luu-y', nha_cung_cap_ten: 'dữ liệu tra cứu', giaoDien: '{"bi":"mat"}', lastApprover: 'nguoi-an' }
const ATTACHMENT = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/bao-gia.pdf'
const trail = (by: string) => JSON.stringify([{ step: 'Duyệt cấp', by, byName: 'Sếp Cũ', at: '2026-12-02T02:00:00Z', decision: 'duyet', comment: 'ý kiến riêng' }])
export const CASES = (): FakeCase[] => [
  { id: 'c1', def: KEY + ':1:a', at: '2026-12-01T01:00:00Z', task: checking, vars: { ...SECRETS, initiator: 'an', title: 'Máy in tầng 2', item: 'Máy in', price: 900, idCard: '***456', attachment: ATTACHMENT, kind: 'm' } },
  { id: 'c2', def: KEY + ':1:a', at: '2026-12-03T01:00:00Z', task: approving, vars: { ...SECRETS, initiator: 'binh', title: 'Máy chiếu', item: 'Máy chiếu', price: 777, idCard: '***999', check_by: 'kho.cu', counted: 4 } },
  { id: 'c3', def: KEY + ':1:a', at: '2026-12-02T01:00:00Z', end: '2026-12-02T05:00:00Z', endId: 'end-approved', vars: { ...SECRETS, initiator: 'an', title: 'Bàn phím', item: 'Bàn phím', price: 50, check_by: 'ai.do', counted: 9,
    approve_by: 'sep.cu', approvers: ',sep.cu,', approvalTrail: trail('sep.cu'), handover_by: 'ai.do', bin: 'K7', photo: JSON.stringify([ATTACHMENT, ATTACHMENT]) } },
  { id: 'c4', def: KEY + ':2:b', at: '2026-12-04T01:00:00Z', task: checking, vars: { ...SECRETS, initiator: 'binh', title: 'Tai nghe', item: 'Tai nghe', urgent: 'Rất gấp' } },
  { id: 'c9', def: 'khac:1:x', at: '2026-12-05T01:00:00Z', task: checking, vars: { initiator: 'an', title: 'Của ứng dụng khác', check_by: 'kho.cu' } },
]

export type Engine = {
  as: Person; roles?: string[]; cases: FakeCase[]; xml: Record<string, string>; starters: Record<string, string[]>; deployed: FlowableProcessDefinition[]
  books: Book[]; grants: (Grant & { book: string; process_key: string })[]
  active: { key: string; definition: string }[] // releases in use, as api.studio_active answers
  ignoreFilters?: boolean; looseLike?: boolean; bareBatches?: boolean; down?: (path: string) => boolean; calls: { path: string; body?: Record<string, unknown> }[]; before?: (path: string) => void
}
const def = (key: string, version: number, tag: string): FlowableProcessDefinition => ({ id: `${key}:${version}:${tag}`, key, version, name: key, deploymentId: 'd' + version })

// first: answers a call before this engine does; undefined leaves it to the engine.
export async function engine(t: TestContext, { first, deps }: { first?: (path: string, options: GwOptions, token: string) => Promise<unknown>; deps?: object } = {}) {
  const state: Engine = { as: 'an', cases: CASES(), calls: [], active: [], books: [], grants: [],
    deployed: [def(KEY, 2, 'b'), def('khac', 1, 'x'), def('xac-nhan-lien-thong', 1, 's'), def('pfapp-0123456789abcdef', 1, 'e')],
    xml: { [KEY + ':1:a']: xmlOf(V1), [KEY + ':2:b']: xmlOf(V2), 'khac:1:x': xmlOf(V1).replace('id="' + KEY + '"', 'id="khac"').replace('Cấp thiết bị', 'Việc khác') },
    starters: { [KEY + ':2:b']: ['nhan-vien'], 'khac:1:x': ['khong-ai'], 'xac-nhan-lien-thong:1:s': [], 'pfapp-0123456789abcdef:1:e': [] } }
  const variables = (vars: Record<string, unknown>) => Object.entries(vars).map(([name, value]) => ({ name, value }))
  const history = (c: FakeCase, vars = true) => ({ id: c.id, processDefinitionId: c.def, processDefinitionKey: c.def.split(':')[0], startTime: c.at, endTime: c.end ?? null, endActivityId: c.endId ?? null, deleteReason: c.deleteReason ?? null, ...(vars && { variables: variables(c.vars) }) })
  const taskOf = (c: FakeCase) => ({ id: 't-' + c.id, name: c.task!.name, taskDefinitionKey: c.task!.step, processInstanceId: c.id, processDefinitionId: c.def, assignee: c.task!.assignee ?? null, category: c.task!.category ?? null,
    createTime: c.task!.since ?? '2026-12-10T00:00:00Z', variables: variables(c.vars) })
  // Sorted by the one column asked for. Rows equal in it have no order of their own: the real engine may answer them differently for
  // the next page, which is what a page after the first does here.
  const page = <T>(rows: T[], b: Record<string, unknown>) => {
    const start = Number(b.start ?? 0), at = (r: T) => String((r as Record<string, unknown>)[String(b.sort)] ?? '')
    const from = start ? [...rows].reverse() : rows, turn = b.order === 'desc' ? -1 : 1
    const sorted = b.sort === undefined ? from : from.toSorted((x, y) => (at(x) < at(y) ? -turn : at(x) > at(y) ? turn : 0))
    return { total: rows.length, data: sorted.slice(start, start + Number(b.size ?? 10)) }
  }
  const matches = (c: FakeCase, b: Record<string, unknown>) => state.ignoreFilters || (
    (b.processDefinitionKey === undefined || c.def.split(':')[0] === b.processDefinitionKey) && (b.processInstanceIds === undefined || (b.processInstanceIds as string[]).includes(c.id))
    && ((b.variables ?? []) as { name?: string; value: string; operation: string }[]).every((q) => Object.entries(c.vars).some(([name, value]) => (q.name === undefined || q.name === name)
      && (q.operation === 'like' ? state.looseLike || String(value).includes(q.value.slice(1, -1)) : value === q.value))))

  const gw = async (token: string, path: string, options: GwOptions = {}): Promise<unknown> => {
    const { body, raw } = options
    state.before?.(path)
    const b = (body ?? {}) as Record<string, unknown>
    state.calls.push({ path, ...(body !== undefined && { body: b }) })
    if (state.down?.(path)) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
    const answer = await first?.(path, options, token)
    if (answer !== undefined) return answer
    const gone = () => new HttpError(404, 'Nền tảng từ chối yêu cầu')
    const url = new URL(path, 'http://x')
    const id = decodeURIComponent(url.pathname.split('/')[4] ?? '')
    if (raw) { if (!(id in state.xml)) throw gone(); return state.xml[id] }
    if (url.pathname === '/workflow/repository/process-definitions') {
      const key = url.searchParams.get('key')
      // As in Flowable 7.1: latest compares with every version of the key, before the suspended filter.
      const newest = (d: FlowableProcessDefinition) => !state.deployed.some((x) => x.key === d.key && x.version > d.version)
      const found = state.deployed.filter((d) => (!key || d.key === key) && (url.searchParams.get('latest') !== 'true' || newest(d)) && (url.searchParams.get('suspended') !== 'false' || !d.suspended))
      if (url.searchParams.get('sort') === 'version') found.sort((a, b) => url.searchParams.get('order') === 'desc' ? b.version - a.version : a.version - b.version)
      return page(found, { size: 10, start: 0, ...Object.fromEntries(url.searchParams) })
    }
    if (/^\/data\/rpc\/studio_(active|in_use)$/.test(path)) return state.active.filter((a) => (b.p_keys as string[]).includes(a.key))
    if (path.endsWith('/identitylinks')) return state.starters[id].map((group) => ({ type: 'candidate', group }))
    if (/^\/workflow\/repository\/process-definitions\/[^/]+$/.test(path)) { const d = state.deployed.find((x) => x.id === id); if (!d) throw gone(); return d }
    if (url.pathname === '/workflow/form/form-data') return { formProperties: [] }
    if (path === '/workflow/runtime/process-instances') {
      if (state.deployed.find((d) => d.id === b.processDefinitionId)?.suspended) throw new HttpError(502, 'suspended')
      return { id: 'new', processDefinitionId: b.processDefinitionId }
    }
    if (path === '/workflow/query/historic-task-instances') {
      const named = (b.taskVariables ?? []) as { name?: string; value: string; operation: string }[]
      if (named.some((q) => !q.name || q.operation !== 'equals')) throw new HttpError(502, 'taskVariables need a name and equals')
      return page(state.cases.filter((c) => state.ignoreFilters || ((b.processInstanceId === undefined || c.id === b.processInstanceId) && (b.processDefinitionKey === undefined || c.def.split(':')[0] === b.processDefinitionKey)))
        .flatMap((c) => (c.done ?? []).flatMap((x, i) => state.ignoreFilters || named.every((q) => q.name === 'lastCompleter' && x.by === q.value) ? [{ id: c.id + '-' + i, name: x.name,
          taskDefinitionKey: x.step, processInstanceId: c.id, processDefinitionId: c.def, endTime: x.at, deleteReason: x.reason ?? null, assignee: null,
          ...(b.includeTaskLocalVariables === true && x.by && { variables: [{ name: 'lastCompleter', value: x.by, scope: 'local' }] }) }] : [])), b)
    }
    if (path === '/workflow/query/historic-process-instances' && (b.variables as { name?: string; operation: string }[] | undefined)?.some((q) => !q.name && q.operation !== 'equals')) throw new HttpError(502, 'Value-only query needs equals')
    if (path === '/workflow/query/historic-process-instances') return page(state.cases.filter((c) => matches(c, b)).map((c) => history(c, !(state.bareBatches && b.processInstanceIds))), b)
    if (path === '/workflow/query/tasks') return page(state.cases.filter((c) => c.task && (b.processDefinitionKey === undefined || c.def.split(':')[0] === b.processDefinitionKey)
      && (b.processInstanceId === undefined || c.id === b.processInstanceId) && (b.assignee === undefined || c.task.assignee === b.assignee) && (b.candidateUser === undefined || (!c.task.assignee && (c.task.users ?? []).includes(b.candidateUser as string)))
      && (!b.withoutCategory || !c.task.category) && (b.candidateGroupIn === undefined || (!c.task.assignee && c.task.groups.some((g) => (b.candidateGroupIn as string[]).includes(g))))).map(taskOf), b)
    if (url.pathname === '/workflow/runtime/tasks') return page(state.cases.filter((c) => c.task && c.id === url.searchParams.get('processInstanceId')).map(taskOf), {})
    if (url.pathname.startsWith('/workflow/history/historic-process-instances/')) { const c = state.cases.find((x) => x.id === id); if (!c) throw gone(); return history(c, false) }
    if (url.pathname === '/workflow/history/historic-variable-instances') return { data: variables(state.cases.find((c) => c.id === url.searchParams.get('processInstanceId'))?.vars ?? {}).concat((state.cases.find((c) => c.id === url.searchParams.get('processInstanceId'))?.done ?? []).flatMap((x) => x.by ? [{ name: 'lastCompleter', value: x.by }] : [])).map((variable) => ({ variable })) }
    if (url.pathname === '/data/phieu_du_lieu') return url.searchParams.get('ho_so') === 'eq.c3' ? [{ phong_ban: 'Kho', trang_thai: 'da-khop', khop_luc: '2026-12-02T04:00:00Z' }] : []
    // eq.x or in.(x,y); no filter gives every row, as PostgREST does.
    const among = (name: string, value: string) => { const q = url.searchParams.get(name); return !q || q === 'eq.' + value || (q.startsWith('in.(') && q.slice(4, -1).split(',').includes(value)) }
    if (url.pathname === '/data/register_book') return state.books.filter((x) => among('id', x.id))
    if (url.pathname === '/data/register_workflow') return state.grants.filter((x) => among('book', x.book) && among('process_key', x.process_key))
    if (url.pathname.startsWith('/data/')) return []
    throw new Error('unexpected ' + path)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async () => ({ id: 'id-' + state.as, username: state.as, name: state.as, roles: state.roles ?? PEOPLE[state.as], token: 'user' }) as AuthUser, ...deps } as unknown as AppDeps)
  t.after(() => app.close())
  const get = async <T>(person: Person, path = '') => {
    state.as = person
    const res = await app.inject({ method: 'GET', url: '/api/workspaces' + path, headers: { authorization: 'Bearer x' } })
    return { status: res.statusCode, text: res.body, body: res.json() as T }
  }
  // The register screen's own answer, to compare with what an application page offers.
  const register = async (person: Person, id: string) => {
    state.as = person
    return (await app.inject({ method: 'GET', url: '/api/registers/' + id, headers: { authorization: 'Bearer x' } })).statusCode
  }
  const send = async (person: Person, processId: string) => {
    state.as = person
    return (await app.inject({ method: 'POST', url: '/api/requests', headers: { authorization: 'Bearer x' }, payload: { processId, values: {} } })).statusCode
  }
  return { app, state, get, send, register }
}
