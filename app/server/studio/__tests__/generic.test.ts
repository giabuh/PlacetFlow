// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasGraph, StaffNode } from '../../canvas/types.ts'
import { buildApp, compareApp, differsOf, readApp, reviewApp, selectApp, type AppDraft, type Env } from '../generic.ts'
import { instantiate } from '../solution.ts'
import { templates } from '../templates.ts'
import type { RecordLink } from '../workspace.ts'
import { branching } from './generic-fixtures.ts'

const id = '12345678-1234-4321-a000-000000000000'
const roles = ['quan-ly', 'nhan-vien', 'kho', 'kiem-soat']
const env = (more: Partial<Env> = {}): Env => ({ id, roles, actor: ['quan-tri-quy-trinh', 'quan-ly'], sources: {}, ...more })
const receiving = (): AppDraft => readApp({ kind: 'app', slug: 'nhap-kho', version: '1.0.0',
  graph: instantiate(templates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho']) })
const staff = (g: CanvasGraph, step: string) => g.nodes.find((n): n is StaffNode => n.id === step && n.kind === 'staff')!
const brief = (r: ReturnType<typeof reviewApp>) => r.findings.map((f) => [f.level, f.code, f.node ?? f.page, f.field].filter(Boolean).join(' '))

test('a sequential workflow becomes a package under the key of its application', () => {
  const built = buildApp(receiving(), env())
  assert.equal(built.key, 'pfapp-1234567812344321')
  assert.deepEqual(built.files.map((f) => f.name), ['pfapp-1234567812344321.bpmn20.xml'])
  assert.match(built.files[0].xml, /<process id="pfapp-1234567812344321" name="Nhập kho"/)
  assert.match(built.files[0].xml, /id="giaoDien"/)
  assert.deepEqual(built.groups, ['kho', 'nhan-vien', 'quan-ly'])
})

test('a workflow with a rule table, a branch and an approval is accepted like on the Canvas', () => {
  const built = buildApp(readApp({ kind: 'app', slug: 'muon-thiet-bi', version: '1.0.0', graph: branching() }), env())
  assert.deepEqual(built.files.map((f) => f.name), ['pfapp-1234567812344321.bpmn20.xml', 'pfapp-1234567812344321.muc-do.dmn'])
  assert.deepEqual(built.groups, ['kho', 'kiem-soat', 'quan-ly'])
})

test('lookups, a document step and a plugin compile with the sources and plugins of the installation', () => {
  const minimal = JSON.parse(readFileSync(new URL('../../canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
  minimal.process.managers = ['quan-ly']
  const draft = readApp({ kind: 'app', slug: 'mau-thu', version: '1.0.0', graph: minimal })
  const local = env({ roles: [...roles, 'phong-a'], sources: SOURCES })
  assert.match(buildApp(draft, local).files[0].xml, /id="lookup_1_cb"[\s\S]*issue-document/)
  assert.throws(() => buildApp(draft, { ...local, sources: {} }), { status: 400 })

  const start = draft.graph.nodes.find((n) => n.kind === 'start')!
  start.props.fields.push({ id: 'mst', name: 'Mã số thuế', type: 'string', required: true })
  draft.graph.nodes.push({ id: 'plugin1', kind: 'plugin', name: 'Kiểm tra mã', position: { x: 0, y: 200 }, size: { w: 240, h: 96 }, doc: '',
    props: { plugin: 'mst-check', major: 1, config: { allowBranch: 'yes' }, inputs: { taxCode: 'mst' } },
    parts: { gateway: 'plugin1Gw', toFlow: 'plugin1Done', ports: ['valid', 'invalid'] }, timer: null })
  draft.graph.edges.find((e) => e.id === 'f5')!.target = 'plugin1'
  draft.graph.edges.push({ id: 'fp1', source: 'plugin1', port: 'valid', target: 'approval1', label: '' }, { id: 'fp2', source: 'plugin1', port: 'invalid', target: 'end-rejected', label: '' })
  const manifest = JSON.parse(readFileSync(new URL('../../plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8'))
  assert.match(buildApp(draft, { ...local, plugins: new Map([['plugin.mst-check.v1', manifest]]) }).files[0].xml, /flowable:topic="plugin\.mst-check\.v1"/)
  assert.throws(() => buildApp(draft, { ...local, plugins: new Map() }), { status: 400 })
})

test('a draft that is malformed or of another kind is refused before anything is stored', () => {
  const draft = receiving()
  for (const bad of [null, {}, { ...draft, kind: undefined }, { ...draft, graph: { ...draft.graph, nodes: 'none' } }, { ...draft, slug: 1 }])
    assert.throws(() => readApp(bad), { status: 400 })
  assert.deepEqual(Object.keys(readApp({ ...draft, owner: 'someone' })).sort(), ['graph', 'kind', 'slug', 'version'])
})

test('a release says only what it adds, and no advice about approvers where nobody approves', () => {
  const approved = readApp({ kind: 'app', slug: 'muon-thiet-bi', version: '1.0.0', graph: branching() })
  assert.equal(reviewApp(approved, null, env()).blocked, false)
  assert.deepEqual(reviewApp(approved, approved, env()), { findings: [], blocked: false })
  // Nobody approves here, so advice about approvers would be untrue.
  assert.deepEqual(reviewApp(receiving(), null, env()), { findings: [], blocked: false })
})

test('a release says in a few words what it changed', () => {
  const before = receiving(), after = structuredClone(before)
  assert.equal(differsOf(null, before), null)
  assert.deepEqual(differsOf(before, after), [])
  staff(after.graph, 'stage1').name = 'Đếm hàng'
  after.graph.process.name = 'Nhập hàng'
  assert.deepEqual(differsOf(before, after), ['đổi tên', 'đổi “Đếm hàng”'])
})

test('what follows the workflow is told apart from what the administrator kept', () => {
  const before = receiving()
  const stage1 = { id: 'count', kind: 'step' as const, step: 'stage1', title: 'Kiểm đếm tại cửa', audience: [], nav: false,
    blocks: [{ id: 'form', type: 'form' as const, fields: { labels: { counted: 'Đếm được' } } }] }
  before.graph.process.workspace!.pages.push(stage1)
  const after = structuredClone(before)
  staff(after.graph, 'stage1').props.fields[0].name = 'Thực nhận'
  staff(after.graph, 'stage1').props.fields.push({ id: 'damaged', name: 'Số lượng hỏng', type: 'long', required: false })
  staff(after.graph, 'stage2').name = 'Lên kệ'
  after.graph.nodes.push({ ...structuredClone(staff(after.graph, 'stage2')), id: 'stage3', name: 'Dán nhãn', props: { groups: ['kho'], groupFrom: null, fields: [] } })
  after.graph.edges.find((e) => e.source === 'stage2')!.target = 'stage3'
  after.graph.edges.push({ id: 'f9', source: 'stage3', port: 'out', target: 'end-approved', label: '' })
  const report = reviewApp(after, before, env())
  assert.equal(report.blocked, false, JSON.stringify(report))
  assert.deepEqual(brief(report), ['preserved label-kept stage1 counted', 'automatic field-new stage1 damaged', 'automatic step-renamed stage2',
    'automatic step-new stage3', 'preserved page-kept count'])
  assert.deepEqual(report.findings.map((f) => f.page), ['count', 'count', 'step-stage2', 'step-stage3', 'count'])
  assert.deepEqual(reviewApp(before, before, env()).findings, [])
})

test('a page whose step is gone blocks the release and names the page', () => {
  const draft = receiving()
  draft.graph.process.workspace!.pages.push({ id: 'old', kind: 'step', step: 'gone', title: 'Bước cũ', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }] })
  const report = reviewApp(draft, receiving(), env())
  assert.equal(report.blocked, true)
  assert.deepEqual(brief(report), ['block step-missing old'])
  assert.throws(() => buildApp(draft, env()), /không còn trong quy trình/)
})

test('groups are checked against the organization, the administrator and the active release', () => {
  const draft = receiving()
  const codes = (more: Partial<Env>) => reviewApp(draft, null, env(more)).findings.filter((f) => f.level === 'block').map((f) => [f.code, f.node].filter(Boolean).join(' '))
  assert.deepEqual(codes({ roles: ['quan-ly', 'nhan-vien'] }), ['group-unknown stage1', 'group-unknown stage2'])
  assert.deepEqual(codes({ actor: ['quan-tri-quy-trinh'] }), ['managers-not-mine'])
  const next = receiving()
  staff(next.graph, 'stage2').props.groups = ['kiem-soat']
  next.graph.process.starters = null
  const report = reviewApp(next, draft, env({ roleList: [{ ma: 'kiem-soat', ten: 'Kiểm soát' }] }))
  assert.deepEqual(brief(report), ['warning group-starters', 'warning group-step stage2'])
  assert.match(report.findings[1].message, /kho.*Kiểm soát/)
  next.graph.process.workspace!.pages.push({ id: 'board', kind: 'custom', title: 'Bảng', audience: ['da-xoa'], nav: true, blocks: [] })
  assert.deepEqual(reviewApp(next, next, env()).findings.map((f) => [f.code, f.page]), [['audience-unknown', 'board']])
})

test('a page release takes the pages of the draft and nothing else', () => {
  const active = receiving()
  const draft = receiving()
  draft.version = '2.0.0'
  draft.graph.process.managers = ['khac']
  staff(draft.graph, 'stage1').name = 'Đếm'
  draft.graph.process.workspace!.palette = 'teal'
  const { source, scope } = selectApp(draft, active, 'page')
  assert.equal(scope, 'page')
  assert.deepEqual(source, { ...active, graph: { ...active.graph, process: { ...active.graph.process, workspace: draft.graph.process.workspace } } })
  assert.equal(selectApp(draft, active, 'all').source, draft)
  assert.equal(selectApp(draft, active, 'auto').scope, 'all')
  assert.equal(selectApp(source, active, 'auto').scope, 'page')
  assert.equal(selectApp(draft, null, 'auto').scope, 'all')
  assert.throws(() => selectApp(draft, null, 'page'), { status: 400 })
  for (const other of ['mobile', 'none']) assert.throws(() => selectApp(draft, active, other), { status: 400 })
  // The new pages may need a step the active workflow does not have.
  draft.graph.process.workspace!.pages.push({ id: 'new', kind: 'step', step: 'later', title: 'Bước mới', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }] })
  assert.equal(reviewApp(selectApp(draft, active, 'page').source, active, env()).blocked, true)
})

test('a page release never adds, changes or removes what is written to a register', () => {
  const book = '11111111-1111-4111-8111-111111111111'
  const other = book.replaceAll('1', '2')
  const register: RecordLink = { register: book, code: 'sku', columns: { 0: 'title' } }
  const linked = (record?: RecordLink) => {
    const draft = receiving()
    Object.assign(draft.graph.process.workspace!, { registers: record ? [record.register] : [], ...(record && { record }) })
    return draft
  }
  const warned = (a: AppDraft, b: AppDraft) => brief(reviewApp(a, b, env())).filter((x) => x.includes('record'))
  for (const [now, before] of [[linked(register), linked()], [linked(), linked(register)], [linked({ ...register, columns: { 0: 'title', 1: 'title' } }), linked(register)], [linked({ ...register, register: other }), linked(register)]]) {
    now.graph.process.workspace!.palette = 'teal'
    assert.equal(selectApp(now, before, 'auto').scope, 'all')
    const page = selectApp(now, before, 'page').source.graph.process.workspace!
    assert.deepEqual([page.palette, page.record], ['teal', before.graph.process.workspace!.record])
    assert.ok(!page.record || page.registers.includes(page.record.register), 'the kept link still names a register of the application')
    assert.deepEqual(warned(now, before), ['warning record-changed create'])
    assert.deepEqual(warned(selectApp(now, before, 'page').source, before), [])
  }
  const pages = linked(register)
  pages.graph.process.workspace!.palette = 'teal'
  assert.equal(selectApp(pages, linked(register), 'auto').scope, 'page')
})

test('a button that starts its own application follows the key the release gives it', () => {
  const key = 'pfapp-1234567812344321'
  const again = (label: string, own: string) => {
    const draft = receiving()
    draft.graph.process.key = own
    Object.assign(draft.graph.process.workspace!, { workflows: [own], pages: [{ id: 'board', kind: 'custom', title: 'Bảng', audience: [], nav: true,
      blocks: [{ id: 'again', type: 'button', text: label, action: { kind: 'start', workflow: own, map: {} } }] }] })
    return draft
  }
  const active = again('Nhập tiếp', 'pfapp-moi')
  const xml = buildApp(active, env()).files[0].xml
  assert.ok(xml.includes(key + '&quot;') && !xml.includes('pfapp-moi'), 'the deployed pages name the released key')
  assert.deepEqual(reviewApp(active, active, env()).findings, [], 'the change of key is not an effect of a release')
  // The draft may have been opened under another key than the active release.
  const { source } = selectApp(again('Nhập thêm', key), active, 'page')
  assert.deepEqual([source.graph.process.key, source.graph.process.workspace!.workflows], ['pfapp-moi', ['pfapp-moi']])
  const page = buildApp(source, env()).files[0].xml
  assert.ok(page.includes('Nhập thêm') && !page.includes('pfapp-moi'))
  assert.deepEqual(brief(reviewApp(source, active, env())), ['preserved page-kept board'])
})

test('a stand-in key against the released one is not a change of the workflow', () => {
  const own = (key: string, palette: 'blue' | 'teal') => {
    const draft = receiving()
    draft.graph.process.key = key
    Object.assign(draft.graph.process.workspace!, { palette, workflows: [key] })
    return draft
  }
  for (const [now, before] of [['pfapp-moi', 'pfapp-1234567812344321'], ['pfapp-1234567812344321', 'pfapp-moi']]) {
    const { source, scope } = selectApp(own(now, 'teal'), own(before, 'blue'), 'auto')
    assert.deepEqual([scope, source.graph.process.workspace!.workflows], ['page', [before]])
  }
})

test('open work moves only between identical steps', () => {
  const before = receiving()
  const after = structuredClone(before)
  staff(after.graph, 'stage1').name = 'Đếm hàng'
  assert.deepEqual(compareApp(before, after, ['stage1', 'stage1']),
    { total: 2, blocked: false, rows: [{ name: 'Kiểm đếm', target: 'Đếm hàng', count: 2, reason: null, fields: ['counted'] }] })
  staff(after.graph, 'stage1').props.groups = ['kiem-soat']
  assert.match(compareApp(before, after, ['stage1']).rows[0].reason!, /nhóm/)
  staff(after.graph, 'stage1').props.groups = ['kho']
  staff(after.graph, 'stage1').props.fields[0].required = false
  assert.match(compareApp(before, after, ['stage1']).rows[0].reason!, /dữ liệu/)
  assert.equal(compareApp(before, after, ['elsewhere']).blocked, true)
  assert.deepEqual(compareApp(before, after, []), { total: 0, blocked: false, rows: [] })
})

test('a page release says who sees a page before and after, and who falls back to the plain one', () => {
  const active = receiving(), ten = { ...env({ roleList: [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'kiem-soat', ten: 'Kiểm soát' }] }) }
  const shown = (audience: string[], id = 'create') => {
    const draft = receiving()
    draft.graph.process.workspace!.pages.push({ id, kind: 'create', title: 'Tạo phiếu', audience, nav: false, blocks: [{ id: 'form', type: 'form' }] })
    return draft
  }
  const closed = selectApp(shown(['kiem-soat']), active, 'auto')
  assert.equal(closed.scope, 'page')
  const report = reviewApp(closed.source, active, ten)
  assert.equal(report.blocked, false)
  assert.deepEqual(report.findings.filter((f) => f.code.startsWith('audience')).map((f) => [f.level, f.code, f.page]), [['warning', 'audience-outside', 'create'], ['warning', 'audience-changed', 'create']])
  assert.match(report.findings.find((f) => f.code === 'audience-changed')!.message, /“Tạo phiếu”.*mọi người mở được ứng dụng.*Kiểm soát/)
  assert.match(report.findings.find((f) => f.code === 'audience-outside')!.message, /họ sẽ thấy bản tự sinh/)
  // The same page under an id of its own, and the same groups in another order, are no change.
  const both = ['nhan-vien', 'kiem-soat'], codes = (now: ReturnType<typeof shown>, was: ReturnType<typeof shown>) => reviewApp(now, was, ten).findings.map((f) => f.code).filter((c) => c.startsWith('audience'))
  assert.deepEqual(codes(shown([...both].reverse(), 'tao'), shown(both)), [])
  assert.deepEqual(codes(shown([]), shown(both)), ['audience-changed'])
})

test('what leaves a case or opens it to outsiders is named once, when it is new or reaches further', () => {
  const first = receiving()
  first.graph.process.luuTru = 30
  const line = (now: AppDraft, was: AppDraft | null) => reviewApp(now, was, env()).findings.filter((f) => f.code === 'deletes').map((f) => f.message)
  assert.match(line(first, null)[0], /30 ngày/)
  assert.match(line(first, receiving())[0], /30 ngày/)
  assert.deepEqual(line(first, structuredClone(first)), [])
  const shorter = structuredClone(first)
  shorter.graph.process.luuTru = 7
  assert.match(line(shorter, first)[0], /7 ngày/)
  // Everyone may create: the change of groups already says so.
  const open = receiving()
  open.graph.process.starters = null
  assert.deepEqual([reviewApp(open, receiving(), env()).findings.map((f) => f.code), reviewApp(open, null, env()).findings.some((f) => f.code === 'open-start')], [['group-starters'], true])
  // The database gives the keys of an object back in another order.
  const flip = <T>(v: T): T => (Array.isArray(v) ? v.map(flip) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flip(x)])) : v) as T
  const linked = receiving(), g = linked.graph, w = g.nodes.find((n) => n.id === 'stage1')!
  Object.assign(w, { kind: 'plugin', props: { plugin: 'gui', major: 1, version: '1.0.0', operation: 'a', inputs: [{ name: 'x', from: 'title' }], config: {}, outputs: [] } })
  const sent = (was: AppDraft) => reviewApp(linked, was, env()).findings.filter((f) => f.code === 'plugin' && f.level === 'warning').length
  assert.deepEqual([sent(flip(linked)), sent(receiving())], [0, 1])
})
