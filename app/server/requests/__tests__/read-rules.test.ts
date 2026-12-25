// SPDX-License-Identifier: Apache-2.0
// A step's read rule, from the graph an administrator draws to what the task endpoints answer: the package graphToPackage
// writes is the deployed definition here, so the writer and the enforcement cannot drift apart.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { NS, byTag, parseXml } from '../../workflow/bpmn.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasGraph, CanvasNode } from '../../canvas/types.ts'

// `without`: fields the sender left empty.
const FILE = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e0a/don.pdf'
const PHOTO = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e0b/anh.jpg'
const DEF = 'mau-thu:1:x'
type Step = 'staff1' | 'approval1'

// start -> lookup -> rule -> screening -> staff0 -> staff1 -> approval1, with `reads` on the open step.
function xmlOf(step: Step, reads?: string[]): string {
  const g = JSON.parse(readFileSync(new URL('../../canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
  const staff = (id: string, name: string, field: string): CanvasNode => ({ id, kind: 'staff', name, position: { x: 0, y: 0 }, size: { w: 96, h: 96 }, doc: '', parts: {}, timer: null,
    props: { groups: ['phong-a'], groupFrom: null, fields: [{ id: field, name: field, type: 'string', required: true }] } })
  const start = g.nodes[0]
  assert.equal(start.kind, 'start')
  start.props.fields.push({ id: 'attachment', name: 'Tệp', type: 'file', required: false }, { id: 'anh', name: 'Ảnh', type: 'photo', required: false })
  g.nodes.push(staff('staff0', 'Nhập trước', 'buocTruoc'), staff('staff1', 'Nhập sau', 'buocSau'))
  for (const e of g.edges) if (e.source === 'screen1') e.target = 'staff0'
  g.edges.push({ id: 'f20', source: 'staff0', port: 'out', target: 'staff1', label: '' }, { id: 'f21', source: 'staff1', port: 'out', target: 'approval1', label: '' })
  const last = g.nodes.find((n) => n.id === 'approval1')
  if (last?.kind === 'approval') last.props.decisions = ['duyet', 'tu-choi', 'bo-sung']
  if (reads) (g.nodes.find((n) => n.id === step)!.props as { reads?: string[] }).reads = reads
  return graphToPackage(g, { sources: SOURCES }).bpmn
}

async function fixture(t: TestContext, step: Step, reads?: string[], ekg?: AppDeps['ekg'], without: string[] = [], supplier = false) {
  const xml = supplier ? xmlOf(step, reads).replace('<startEvent', '<dataObject id="lookup_9_ncc" name="x" itemSubjectRef="xsd:string"><extensionElements><flowable:value>mh_ncc_mst:mst=note</flowable:value></extensionElements></dataObject><startEvent') : xmlOf(step, reads)
  const doc = parseXml(xml)
  const form = (tag: string, id: string) => ({ processDefinitionId: DEF, formProperties: byTag(byTag(doc, NS.bpmn, tag).find((x) => x.getAttribute('id') === id)!, NS.flowable, 'formProperty').map((p) => ({
    id: p.getAttribute('id'), name: p.getAttribute('name'), type: p.getAttribute('type'), required: p.getAttribute('required') === 'true', readable: true, writable: true, value: null,
    enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id'), name: v.getAttribute('name') })) })) })
  const vars: Record<string, unknown> = { initiator: 'sv1', title: 'Tiêu đề', soTien: 500, note: 'SECRET-note', attachment: FILE, anh: JSON.stringify([PHOTO]),
    cb_found: true, cb_ho_ten: 'SECRET-name', cb_don_vi: 'SECRET-unit', buocTruoc: 'SECRET-earlier', staff0_by: 'nv0', comment: 'SECRET-comment', decision: 'duyet',
    ruleOk: false, ruleReasons: 'SECRET-reason', aiVerdict: 'hop-le', aiReview: 'SECRET-review', issueError: 'SECRET-issue', approvers: ',x,', lyDoChuyenCap: 'SECRET-escalation',
    supplementChanges: JSON.stringify([{ id: 'note', before: 'SECRET-before', after: 'SECRET-after' }]), revisionHistory: JSON.stringify([{ at: '2026-01-01T00:00:00Z', by: 'sv1', question: 'SECRET-question', changes: [] }]) }
  if (supplier) Object.assign(vars, { note: '9900100003', ncc_found: true, ncc_mst: '9900100003', ncc_ten: 'Công ty An Phát' })
  for (const id of without) delete vars[id]
  const list = Object.entries(vars).map(([name, value]) => ({ name, value }))
  const task = { id: 't1', taskDefinitionKey: step, processInstanceId: 'p1', processDefinitionId: DEF, assignee: null, name: 'Bước', createTime: '2026-01-02T00:00:00Z' }
  const state = { completed: [] as unknown[], drafted: [] as unknown[], sealed: [] as Record<string, unknown>[] }
  const app = await buildApp({ logger: false, ...(ekg && { ekg }),
    verifyUser: async () => ({ username: 'nv1', name: 'NV', roles: ['phong-a'], token: 'user' }) as AuthUser,
    bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch() {}, start() {} } as unknown as AppDeps['ekgSync'],
    suggestClarification: (async (...args: unknown[]) => { state.drafted.push(args.slice(0, 2)); return { comment: 'x' } }) as unknown as AppDeps['suggestClarification'],
    getFile: async () => new Response('BYTES', { headers: { 'Content-Type': 'image/jpeg', 'x-amz-meta-owner': 'sv1' } }),
    gw: async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
      const answer = (): unknown => {
        if (opts.raw) return xml
        if (path === '/data/rpc/ghi_hop_den') { state.sealed.push((opts.body as { p: { noi_dung: Record<string, unknown> } }).p.noi_dung); return {} }
        if (path === '/workflow/runtime/tasks/t1') { if (opts.method === 'POST') state.completed.push((opts.body as { variables: unknown }).variables); return task }
        if (path === '/workflow/runtime/tasks/t1/identitylinks') return [{ type: 'candidate', group: 'phong-a' }]
        if (path.startsWith('/workflow/form/form-data?taskId')) return form('userTask', step)
        if (path.startsWith('/workflow/form/form-data?processDefinitionId')) return form('startEvent', 'start')
        if (path === '/workflow/runtime/process-instances/p1/variables') return list
        if (path === '/workflow/runtime/process-instances/p1') return { id: 'p1', processDefinitionId: DEF, processDefinitionName: 'Mẫu thử' }
        if (path === '/workflow/query/tasks') return { data: (opts.body as { candidateGroupIn?: unknown }).candidateGroupIn ? [{ ...task, variables: list }] : [] }
        if (path.startsWith('/data/ekg_nguon?') && supplier) return [{ view: 'mh_ncc', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name' }, phong_ban: 'Mua hàng', ca_nhan: false }]
        if (path.startsWith('/data/nguon_du_lieu')) return Object.entries(SOURCES).map(([view, s]) => ({ ...s, view }))
        return []
      }
      return answer() as T
    } })
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST', url: string, payload?: object) => app.inject({ method, url, payload, headers: { authorization: 'Bearer x' } })
  return { state, call }
}

test('a restricted staff step gets only its reads: context, linked data, inbox, impact and files', async (t) => {
  const { call } = await fixture(t, 'staff1', ['title', 'cb_don_vi', 'anh'])
  const res = await call('GET', '/api/tasks/t1')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.details.map((d: { id: string }) => d.id), ['title', 'anh'])
  assert.deepEqual(body.linked.flatMap((l: { fields: { value: string }[] }) => l.fields.map((f) => f.value)), ['SECRET-unit'])
  assert.doesNotMatch(res.body.replace('SECRET-unit', ''), /SECRET/)
  assert.equal(body.ai, null)
  assert.deepEqual(body.form.map((f: { id: string }) => f.id), ['buocSau'])
  assert.doesNotMatch((await call('GET', '/api/tasks')).body, /SECRET|hop-le/)
  for (const path of ['impact', 'tuong-tu']) assert.equal((await call('GET', `/api/tasks/t1/${path}`)).statusCode, 404, path)
  assert.equal((await call('GET', `/api/files/${PHOTO}?task=t1`)).statusCode, 200)
  assert.equal((await call('GET', `/api/files/${FILE}?task=t1`)).statusCode, 404)
})

test('a reviewer is told what the sender left empty, as far as their step may read', async (t) => {
  const empty = async (step: Step, reads?: string[]) => (await (await fixture(t, step, reads, undefined, ['note', 'attachment'])).call('GET', '/api/tasks/t1')).json().empty
  assert.deepEqual((await empty('approval1')).map((f: { id: string }) => f.id), ['note', 'attachment'])
  assert.deepEqual(await empty('approval1', ['title', 'attachment']), [{ id: 'attachment', name: 'Tệp' }])
  assert.deepEqual(await empty('staff1', []), [])
})

test('an empty list hides everything, the title in the inbox included', async (t) => {
  const { call } = await fixture(t, 'staff1', [])
  const body = (await call('GET', '/api/tasks/t1')).json()
  assert.deepEqual([body.details, body.linked], [[], []])
  assert.deepEqual([body.amount, body.initiatorName], [null, null], 'neither the amount nor the name in the record of the case')
  const [row] = (await call('GET', '/api/tasks')).json()
  assert.deepEqual([row.title, row.amount, row.initiatorName], [undefined, null, null])
})

test('a restricted step cannot write what it may only read, nor anything else', async (t) => {
  const { call, state } = await fixture(t, 'staff1', ['title'])
  for (const extra of [{ title: 'x' }, { note: 'x' }, { decision: 'duyet' }, { ruleOk: true }]) assert.equal((await call('POST', '/api/tasks/t1', { values: { buocSau: 'A', ...extra } })).statusCode, 400)
  assert.equal(state.completed.length, 0)
  assert.equal((await call('POST', '/api/tasks/t1', { values: { buocSau: 'A' } })).statusCode, 200)
})

// That the rules failed is told, never why.
const FAILED_UNSEEN = { ok: false, reasons: ['Hồ sơ không đạt quy tắc của quy trình. Bước này không được xem lý do cụ thể'] }

test('a restricted approval sees chosen staff input, and an earlier comment only when it is chosen', async (t) => {
  const { call } = await fixture(t, 'approval1', ['buocTruoc'])
  const res = await call('GET', '/api/tasks/t1')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.staffData.flatMap((s: { fields: { id: string }[] }) => s.fields.map((f) => f.id)), ['buocTruoc'])
  assert.deepEqual([body.details, body.linked, body.rule, body.lastComment], [[], [], FAILED_UNSEEN, null])
  assert.doesNotMatch(res.body.replace('SECRET-earlier', ''), /SECRET/)
  assert.deepEqual(body.form.map((f: { id: string }) => f.id), ['decision', 'comment', 'exceptionNote'], 'its own form is whole')
})

test('the list says why the rules failed to whoever reads it on the case, and to nobody else', async (t) => {
  const why = async (reads?: string[]) => (await (await fixture(t, 'approval1', reads)).call('GET', '/api/tasks')).json()[0].ruleWhy
  assert.deepEqual([await why(), await why(['title', 'cb_don_vi']), await why([])], ['SECRET-reason', null, null])
})

test('approvalTrail opens what earlier reviewers said, and nothing else', async (t) => {
  for (const step of ['approval1', 'staff1'] as const) {
    const { call } = await fixture(t, step, ['title', 'approvalTrail'])
    const res = await call('GET', '/api/tasks/t1')
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json()
    assert.equal(body.lastComment, 'SECRET-comment')
    assert.deepEqual(body.revisions.map((r: Record<string, unknown>) => [r.question, r.actor]), [['SECRET-question', '']])
    assert.doesNotMatch(res.body.replaceAll(/SECRET-(comment|question)/g, ''), /SECRET|sv1.*sv1/)
    assert.deepEqual([body.details.map((d: { id: string }) => d.id), body.linked, body.ai, body.rule, body.ruleReasons, body.staffData], [['title'], [], null, step === 'approval1' ? FAILED_UNSEEN : null, null, []])
  }
  // The variable the forms share is not a way in: only the entry the control offers is.
  const named = await fixture(t, 'approval1', ['comment'])
  assert.equal((await named.call('GET', '/api/tasks/t1')).json().lastComment, null)
})

test('a restricted approval still decides with a comment', async (t) => {
  const { call, state } = await fixture(t, 'approval1', [])
  assert.equal((await call('POST', '/api/tasks/t1', { values: { decision: 'duyet', note: 'x' } })).statusCode, 400)
  const res = await call('POST', '/api/tasks/t1', { values: { decision: 'tu-choi', comment: 'Thiếu' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(state.completed.length, 1)
})

test('an approval is noted for the next budget, but not one whose step may not read the figures', async (t) => {
  const noted: string[] = []
  const ekg = { sealFor: async () => null, noteApproval: async (user: { username: string }, task: { id: string }) => { noted.push(user.username + ' ' + task.id); throw new Error('never undoes the decision') } } as unknown as AppDeps['ekg']
  const decide = async (decision: string, reads?: string[]) => assert.equal((await (await fixture(t, 'approval1', reads, ekg)).call('POST', '/api/tasks/t1', { values: { decision, comment: 'x', exceptionNote: 'y' } })).statusCode, 200)
  await decide('tu-choi')
  await decide('duyet', ['title'])
  assert.deepEqual(noted, [])
  await decide('duyet')
  assert.deepEqual(noted, ['nv1 t1'])
})

test('the drafted question of a restricted approval is written from its reads only', async (t) => {
  const { call, state } = await fixture(t, 'approval1', ['title'])
  const res = await call('POST', '/api/tasks/t1/clarification', {})
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(state.drafted.length, 1)
  assert.match(JSON.stringify(state.drafted), /Tiêu đề/)
  assert.doesNotMatch(JSON.stringify(state.drafted), /SECRET|500/)
})

test('a step with no reads still sees everything', async (t) => {
  const { call } = await fixture(t, 'approval1')
  const body = (await call('GET', '/api/tasks/t1')).json()
  assert.deepEqual(body.details.map((d: { id: string }) => d.id), ['title', 'soTien', 'note', 'attachment', 'anh'])
  assert.equal(body.lastComment, 'SECRET-comment')
  assert.equal(body.ai.review, 'SECRET-review')
  assert.equal(body.linked.length, 1)
  assert.equal((await call('GET', `/api/files/${FILE}?task=t1`)).statusCode, 200)
})

test('a decision on a restricted step is sealed whole, with what the step showed; an open step seals as before', async (t) => {
  const ekg = { sealFor: async () => ({ v: 1, request: { title: 'SECRET' }, impact: { level: 'cao' } }) } as unknown as AppDeps['ekg']
  const decide = async (reads?: string[]) => {
    const { call, state } = await fixture(t, 'approval1', reads, ekg)
    const res = await call('POST', '/api/tasks/t1', { values: { decision: 'tu-choi', comment: 'Thiếu' } })
    assert.equal(res.statusCode, 200, res.body)
    return state.sealed[0]!
  }
  const limited = await decide(['title'])
  assert.deepEqual(limited.gioiHan, { title: true, thietBi: [] })
  assert.deepEqual(limited.impact, { level: 'cao' }, 'the audit record is not cut')
  assert.deepEqual((await decide(['anh'])).gioiHan, { title: false, thietBi: ['anh'] })
  assert.equal('gioiHan' in await decide(), false)
})

test('a decision keeps its words: sealed with the rule that failed, and the exception only with an approval', async (t) => {
  const ekg = { sealFor: async () => ({ v: 1 }) } as unknown as AppDeps['ekg']
  const decide = async (values: Record<string, string>, without: string[] = []) => {
    const { call, state } = await fixture(t, 'approval1', undefined, ekg, without)
    const res = await call('POST', '/api/tasks/t1', { values })
    assert.equal(res.statusCode, 200, res.body)
    const { yKien, ngoaiLe, quyTac } = state.sealed[0]!
    const trail = JSON.parse((state.completed[0] as { name: string; value: string }[]).find((v) => v.name === 'approvalTrail')!.value) as { comment: string; exception?: string }[]
    return [yKien, ngoaiLe, quyTac, trail.at(-1)!.comment, trail.at(-1)!.exception]
  }
  const failed = { dat: false, lyDo: ['SECRET-reason'] }
  assert.deepEqual(await decide({ decision: 'duyet', comment: 'Mua đi', exceptionNote: 'Máy cũ hỏng' }), ['Mua đi', 'Máy cũ hỏng', failed, 'Mua đi', 'Máy cũ hỏng'])
  assert.deepEqual(await decide({ decision: 'tu-choi', comment: 'Thiếu', exceptionNote: 'x' }), ['Thiếu', undefined, failed, 'Thiếu', undefined])
  assert.deepEqual(await decide({ decision: 'duyet' }, ['ruleOk']), ['', undefined, undefined, '', undefined], 'no rule ran, nothing was said')
})

test('a case that failed its rules is approved only with a word on why', async (t) => {
  const send = async (values: Record<string, string>, reads?: string[]) => {
    const { call, state } = await fixture(t, 'approval1', reads)
    const res = await call('POST', '/api/tasks/t1', { values })
    return [res.statusCode, state.completed.length, res.statusCode === 200 ? '' : res.json().message]
  }
  const asked = [400, 0, 'Hồ sơ không đạt quy tắc của quy trình: SECRET-reason. Muốn vẫn duyệt, hãy mở hồ sơ và ghi vì sao.']
  assert.deepEqual(await send({ decision: 'duyet' }), asked)
  assert.deepEqual(await send({ decision: 'duyet', exceptionNote: '  ' }), asked)
  assert.deepEqual(await send({ decision: 'duyet', exceptionNote: 'Máy cũ hỏng' }), [200, 1, ''])
  assert.deepEqual(await send({ decision: 'tu-choi', comment: 'Thiếu' }), [200, 1, ''])
  // A step that may read only a part learns that the rules failed, not why.
  assert.deepEqual(await send({ decision: 'duyet' }, ['title']), [400, 0, 'Hồ sơ không đạt quy tắc của quy trình. Muốn vẫn duyệt, hãy mở hồ sơ và ghi vì sao.'])
  assert.deepEqual(await send({ decision: 'duyet', exceptionNote: 'Máy cũ hỏng' }, ['title']), [200, 1, ''])
})

test('whoever decides reads the supplier by name, unless their step hides the look-up; the value stays the number', async (t) => {
  const note = async (reads?: string[]) => (await (await fixture(t, 'approval1', reads, undefined, [], true)).call('GET', '/api/tasks/t1')).json().details.find((d: { id: string }) => d.id === 'note')
  assert.deepEqual([(await note()).value, (await note()).named], ['9900100003', 'Công ty An Phát (9900100003)'])
  assert.equal((await note(['note'])).named, undefined)
  assert.equal((await note(['note', 'ncc_ten'])).named, 'Công ty An Phát (9900100003)')
})
