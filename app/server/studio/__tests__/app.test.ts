// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contextOf, createLabel, flowOf, generatedPages, reachOf, repair, resolveApp } from '../app.ts'
import { instantiate } from '../solution.ts'
import { templates } from '../templates.ts'
import { defaultWorkspace, isWorkspace, workspaceOf, type Page, type Workspace } from '../workspace.ts'

const receiving = templates.find((m) => m.id === 'nhap-kho')!
const graph = () => instantiate(receiving, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
const flow = () => flowOf(graph())
const customized = (page: Partial<Page>, more: Partial<Workspace> = {}): Workspace => ({ ...defaultWorkspace(), ...more, pages: [
  { id: 'step-stage1', kind: 'step', step: 'stage1', title: 'Kiểm đếm', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }], ...page }] })
const codes = (w: Workspace, f = flow()) => resolveApp(f, w).findings.map((x) => x.code)

for (const m of templates) test(m.id + ' becomes an application without any page being drawn', () => {
  const app = resolveApp(flowOf(instantiate(m, 'manager', 'starter', m.steps.map(() => 'team'))), m.workspace)
  assert.deepEqual(app.findings, [])
  assert.deepEqual(app.pages.map((p) => p.title), [m.name, m.workspace.create, m.workspace.subject, ...m.steps.map((s) => s.name)])
  assert.ok(app.pages.every((p) => p.generated))
})

test('the button that opens a case never carries the name the editor gave the first step', () => {
  const named = (name: string, more: Partial<Workspace> = {}) => createLabel({ name: 'Đăng ký làm thêm giờ', start: { name, fields: [] } }, { ...defaultWorkspace(), ...more })
  assert.deepEqual([named('Người gửi nộp hồ sơ'), named(''), named('Gửi đăng ký'), named('Sinh viên nộp đơn', { subject: 'Đơn' }), named('Người gửi nộp hồ sơ', { create: 'Xin làm thêm' })],
    ['Tạo đăng ký làm thêm giờ', 'Tạo đăng ký làm thêm giờ', 'Gửi đăng ký', 'Tạo đơn', 'Xin làm thêm'])
})

test('a step page shows what was entered before it and asks for its own fields', () => {
  const page = resolveApp(flow()).pages.find((p) => p.step === 'stage2')!
  assert.deepEqual(page.blocks.map((b) => [b.type, b.fields?.map((f) => f.id)]),
    [['summary', ['title', 'sku', 'quantity', 'counted']], ['form', ['bin']]])
})

test('a field added to the workflow reaches a customized page, in the order the administrator kept', () => {
  const g = graph()
  const stage = g.nodes.find((n) => n.id === 'stage1')!
  if (stage.kind !== 'staff') throw new Error('fixture')
  stage.props.fields.push({ id: 'damaged', name: 'Số lượng hỏng', type: 'long', required: false })
  const w = customized({ blocks: [{ id: 'form', type: 'form', fields: { order: ['counted'], labels: { counted: 'Đếm được' } } }] })
  const app = resolveApp(flowOf(g), w)
  assert.deepEqual(app.findings, [])
  assert.deepEqual(app.pages.find((p) => p.step === 'stage1')!.blocks[0].fields!.map((f) => f.name), ['Đếm được', 'Số lượng hỏng'])
})

test('a removed step or field blocks the page that used it, and repair keeps the rest', () => {
  const g = graph()
  g.nodes = g.nodes.filter((n) => n.id !== 'stage1')
  g.edges = [{ id: 'f1', source: 'start', port: 'out', target: 'stage2', label: '' }, { id: 'f3', source: 'stage2', port: 'out', target: 'end-approved', label: '' }]
  const w = customized({})
  w.pages.push({ id: 'board', kind: 'custom', title: 'Bảng kho', audience: ['kho'], nav: true, blocks: [
    { id: 'r', type: 'records', view: 'board', stages: ['stage1', 'stage2'], fields: { hide: ['sku', 'counted'] } },
    { id: 'b', type: 'button', title: 'Mở', action: { kind: 'page', page: 'step-stage1' } }] })
  assert.deepEqual(codes(w, flowOf(g)).sort(), ['field-missing', 'page-missing', 'stage-missing', 'step-missing'])
  const fixed = repair(flowOf(g), w)
  assert.ok(isWorkspace(fixed))
  assert.deepEqual(fixed.pages.map((p) => p.id), ['board'])
  assert.deepEqual(fixed.pages[0].blocks, [{ id: 'r', type: 'records', view: 'board', stages: ['stage2'], fields: { hide: ['sku'] } }])
  assert.deepEqual(codes(fixed, flowOf(g)), [])
})

test('a page cannot lose its form, hide a required field or point outside the application', () => {
  assert.deepEqual(codes(customized({ blocks: [{ id: 't', type: 'text', text: 'Chào' }] })), ['form-missing'])
  assert.deepEqual(codes(customized({ blocks: [{ id: 'form', type: 'form', fields: { hide: ['counted'] } }] })), ['required-hidden'])
  assert.deepEqual(codes(customized({ blocks: [{ id: 'form', type: 'form' }, { id: 'b', type: 'button', action: { kind: 'start', workflow: 'khac', map: { a: 'bin' } } }] })),
    ['workflow-missing', 'field-missing'])
  assert.deepEqual(codes({ ...defaultWorkspace(), record: { register: '00000000-0000-4000-8000-000000000000', code: 'gone', columns: {} } }), ['field-missing', 'register-missing'])
})

test('before means on a path to the step, not earlier in the drawing: a shortcut hides nothing and reveals nothing', () => {
  // small cases go straight to check, large ones pass count and approve first; approve can send a case back for more information
  const g = graph()
  const staff = (id: string, field: string) => ({ ...g.nodes.find((n) => n.id === 'stage1')!, id, name: id, props: { groups: ['kho'], groupFrom: null, fields: [{ id: field, name: field, type: 'string', required: true }] } })
  const line = (source: string, target: string, port = 'out') => ({ id: source + target, source, port, target, label: '' })
  g.nodes = [g.nodes[0], { id: 'size', kind: 'branch', name: 'Cỡ' }, staff('check', 'account'), staff('count', 'counted'), staff('approve', 'opinion'), staff('back', 'more'), g.nodes.at(-1)!] as typeof g.nodes
  g.edges = [line('start', 'size'), line('size', 'check', 'small'), line('size', 'count', 'large'), line('count', 'approve'), line('approve', 'check'),
    line('approve', 'back', 'more'), line('back', 'count'), line('check', 'end-approved')]
  const f = flowOf(g)
  const sees = (step: string) => contextOf(f, step).map((x) => x.id).filter((id) => !['title', 'sku', 'quantity'].includes(id))
  assert.deepEqual(f.steps.map((s) => s.id).slice(0, 2), ['count', 'approve'])
  assert.deepEqual(sees('check').sort(), ['counted', 'opinion'])
  assert.deepEqual(sees('approve'), ['counted'])
  assert.deepEqual(sees('count'), [])
  assert.deepEqual(sees('back').sort(), ['counted', 'opinion'])
})

test('the order the arrows were drawn in never decides who may read what', () => {
  const g = graph()
  const human = (id: string, kind = 'stage1') => ({ ...g.nodes.find((n) => n.id === kind)!, id, name: id, props: { groups: ['kho'], groupFrom: null, fields: [{ id: id + 'Value', name: id, type: 'string', required: true }] } })
  const line = (source: string, target: string) => ({ id: source + target, source, port: target, target, label: '' })
  const read = (nodes: string[], revise: string[], edges: [string, string][]) => {
    const flow = flowOf({ ...g, nodes: [g.nodes[0], { id: 'size', kind: 'branch', name: 'Cỡ' }, ...nodes.map((id) => ({ ...human(id), ...(revise.includes(id) && { kind: 'revise' }) })), g.nodes.at(-1)!] as typeof g.nodes,
      edges: edges.map(([a, b]) => line(a, b)) })
    return Object.fromEntries(flow.steps.map((s) => [s.id, [...s.before].sort()]))
  }
  // small cases skip check; approve asks for more information, and the answer goes to check, a step such a case never had
  const loop: [string, string][] = [['start', 'size'], ['size', 'value'], ['size', 'check'], ['check', 'value'], ['value', 'approve'], ['approve', 'more'], ['more', 'check'], ['approve', 'end-approved']]
  const expected = { check: [], value: ['check'], approve: ['check', 'value'], more: ['approve', 'check', 'value'] }
  assert.deepEqual(read(['check', 'value', 'approve', 'more'], ['more'], loop), expected)
  assert.deepEqual(read(['check', 'value', 'approve', 'more'], ['more'], [...loop].reverse()), expected)
  // the answer to either request goes through one more step before it is approved again: that step keeps its place and its page
  const middle: [string, string][] = [['start', 'one'], ['one', 'ask1'], ['one', 'two'], ['two', 'ask2'], ['ask1', 'sort'], ['ask2', 'sort'], ['sort', 'one'], ['two', 'end-approved']]
  const sorted = { one: [], two: ['one'], ask1: ['one'], ask2: ['one', 'two'], sort: ['ask1', 'ask2', 'one', 'two'] }
  assert.deepEqual(read(['one', 'two', 'ask1', 'ask2', 'sort'], ['ask1', 'ask2'], middle), sorted)
  assert.deepEqual(read(['one', 'two', 'ask1', 'ask2', 'sort'], ['ask1', 'ask2'], [...middle].reverse()), sorted)
  // two steps that hand a case to each other, entered at either: nobody can say which was first, so neither counts as earlier
  const pair: [string, string][] = [['start', 'size'], ['size', 'a'], ['size', 'b'], ['a', 'b'], ['b', 'a'], ['b', 'last'], ['last', 'end-approved']]
  assert.deepEqual(read(['a', 'b', 'last'], [], pair), { a: [], b: [], last: ['a', 'b'] })
  assert.deepEqual(read(['a', 'b', 'last'], [], [...pair].reverse()), { a: [], b: [], last: ['a', 'b'] })
})

test('a step that may not read a field never offers it', () => {
  const g = graph()
  ;(g.nodes.find((n) => n.id === 'stage2')!.props as { reads?: string[] }).reads = ['title', 'counted']
  assert.deepEqual(resolveApp(flowOf(g)).pages.find((p) => p.step === 'stage2')!.blocks[0].fields!.map((f) => f.id), ['title', 'counted'])
})

test('the stored form is closed: unknown keys, expressions, repeats and deep nesting are refused', () => {
  const w = customized({})
  assert.ok(isWorkspace(w))
  const block = (b: object) => isWorkspace(customized({ blocks: [b] as Page['blocks'] }))
  for (const b of [{ id: 'x', type: 'script' }, { id: 'x', type: 'text', text: '$' + '{bad}' }, { id: 'x', type: 'text', html: '<b>' }, { id: 'x', type: 'form', children: [] },
    { id: 'x', type: 'section' }, { id: 'x', type: 'text', width: { phone: 5 } }, { id: 'x', type: 'stats', measure: { by: 'field' } },
    { id: 'a', type: 'section', children: [{ id: 'a', type: 'form' }] }]) assert.equal(block(b), false, JSON.stringify(b))
  assert.equal(isWorkspace({ ...w, pages: [...w.pages, { ...w.pages[0], id: 'again' }] }), false)
  assert.equal(isWorkspace({ ...w, script: 1 }), false)
  const nested = (n: number): object => n ? { id: 's' + n, type: 'section', children: [nested(n - 1)] } : { id: 'leaf', type: 'form' }
  assert.equal(block(nested(3)), true)
  assert.equal(block(nested(4)), false)
})

test('a definition from version 1 keeps its names and gets generated pages', () => {
  const old = { version: 1, blocks: ['tasks'], open: 'panel', view: 'board', create: 'Tạo phiếu', subject: 'Lô hàng', registers: [], workflows: [] }
  const w = workspaceOf({ giaoDien: JSON.stringify(old) })!
  assert.deepEqual([w.version, w.open, w.view, w.create, w.subject, w.pages], [2, 'panel', 'board', 'Tạo phiếu', 'Lô hàng', []])
  assert.equal(generatedPages(flow(), w)[1].title, 'Tạo phiếu')
})

test('a page arranged for some says when others who work on it get the plain one, and never blocks', () => {
  const g = graph()
  g.process.starters = ['nhan-vien', 'thu-ky']
  const found = (kind: Page['kind'], audience: string[], step?: string) => {
    const page = generatedPages(flowOf(g)).find((p) => p.kind === kind && p.step === step)!
    return resolveApp(flowOf(g), { ...defaultWorkspace(), pages: [{ ...page, audience }] }, reachOf(g)).findings.map((f) => [f.level, f.code, f.page].join(' '))
  }
  const everyone = ['nhan-vien', 'thu-ky', 'kho']
  const all = { create: ['nhan-vien', 'thu-ky'], step: ['kho'], home: everyone, record: everyone }
  for (const [kind, groups] of Object.entries(all) as [keyof typeof all, string[]][]) {
    const step = kind === 'step' ? 'stage1' : undefined, id = step ? 'step-stage1' : kind, outside = ['warning audience-outside ' + id]
    assert.deepEqual([found(kind, [], step), found(kind, [...groups, 'ke-toan'], step)], [[], []], kind)
    assert.deepEqual([found(kind, ['ke-toan'], step), found(kind, [...groups.slice(1), 'ke-toan'], step)], [outside, outside], kind)
  }
  // Everyone may start, so a list always leaves someone out.
  g.process.starters = null
  assert.deepEqual([found('create', ['ke-toan']), found('home', ['ke-toan'])], [['warning audience-outside create'], ['warning audience-outside home']])
  // A group read from the case is known only when it is one of a list.
  const stage = g.nodes.find((n) => n.id === 'stage1')!
  if (stage.kind !== 'staff') throw new Error('fixture')
  Object.assign(stage.props, { groups: null, groupFrom: 'nhom' })
  assert.deepEqual(found('step', ['kho'], 'stage1'), ['warning audience-outside step-stage1'])
  g.tables = [{ role: 'value', outputs: [{ name: 'nhom', type: 'string', values: [{ from: 'group', code: 'kho' }] }] }] as never
  assert.deepEqual([found('step', ['kho'], 'stage1'), found('step', ['ke-toan'], 'stage1')], [[], ['warning audience-outside step-stage1']])
  // The answer to a request for more information comes from whoever sent the case.
  g.process.starters = ['nhan-vien']
  Object.assign(stage, { kind: 'revise', props: { fields: [] } })
  assert.deepEqual([found('step', ['nhan-vien'], 'stage1'), found('step', ['kho'], 'stage1')], [[], ['warning audience-outside step-stage1']])
})
