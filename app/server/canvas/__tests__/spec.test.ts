// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { specToGraph, canonGraph, packageToGraph } from '../codec.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { validateSpec } from '../../builder/spec.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { ENTERPRISE_SOURCES, SOURCES } from '../../../test/support/test-sources.ts'
import type { ProcessSpec, SpecApproval, SpecDecision, SpecEnumValue, SpecField, SpecLookup, SpecRule } from '../../builder/types.ts'
import type { ApprovalNode, BranchNode, CanvasGraph } from '../types.ts'

const templates = availableTemplates()
const ctx = { sources: SOURCES, templates, roles: null, callerGroups: [], isNewKey: true }
const at = (path: string) => new URL(path, import.meta.url)
const load = (path: string): ProcessSpec => normalizeSpec(JSON.parse(readFileSync(at(path), 'utf8')))
const SPECS = ['../../../processes/specs/', '../../../examples/specs/'].flatMap((dir) => readdirSync(at(dir)).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => `${dir}${f}`))
const strip = (g: CanvasGraph) => {
  const { layout, ...rest } = structuredClone(g) as unknown as { layout: unknown; process: Record<string, unknown>; nodes: Record<string, unknown>[]; notes: Record<string, unknown>[] }
  delete rest.process.keySource
  delete rest.process.licence
  for (const o of [...rest.nodes, ...rest.notes]) { delete o.position; delete o.size }
  return rest
}
const readBuilt = (spec: ProcessSpec) => {
  const pkg = build(spec, SOURCES)
  return packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(spec.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, { sources: SOURCES, templates }).graph
}
const codes = (g: CanvasGraph) => checkGraph(g, ctx).findings.filter((f) => f.severity === 'error').map((f) => f.code)
const lenient = (spec: ProcessSpec | Record<string, unknown>, opts: { skip?: string[] } = {}) => {
  const g = specToGraph(spec, { sources: SOURCES, ...opts })
  assert.equal(checkGraphShape(g).ok, true, JSON.stringify(checkGraphShape(g).findings))
  return g
}

const VALID = SPECS.filter((path) => !validateSpec(load(path), { sources: SOURCES, templates }).length)
test('every bundled spec validates and is compared', () => assert.deepEqual([SPECS.length, VALID.length], [5, 5]))

for (const path of VALID) {
  const spec = load(path)
  test(`${path}: specToGraph is the canonical read of the built package`, () => {
    const g = specToGraph(spec, { sources: SOURCES })
    // The built start event is unnamed; the drawn Start block carries the blank canvas's title instead.
    const read = canonGraph(readBuilt(spec), { sources: SOURCES })
    assert.equal(g.nodes.find((n) => n.kind === 'start')!.name, 'Người gửi nộp hồ sơ')
    read.nodes.find((n) => n.kind === 'start')!.name = 'Người gửi nộp hồ sơ'
    assert.deepEqual(strip(g), strip(read))
    assert.equal(g.layout, 'auto')
    assert.deepEqual(g.nodes.map((n) => n.position), g.nodes.map((_, i) => ({ x: 280 * i, y: 0 })))
  })
}

test('an approval with no group keeps groups null and the checks ask for one', () => {
  const spec = load('../../../examples/specs/minimal.json')
  delete spec.approvals[0].group
  const g = lenient(spec)
  const a = g.nodes.find((n) => n.id === 'buoc1Review') as ApprovalNode
  assert.deepEqual([a.props.groups, a.props.groupFrom], [null, null])
  assert.ok(codes(g).includes('approval-group-missing'))
})

test('an approval named for a passkey gets the passkey box; other names do not', () => {
  const spec = load('../../../examples/specs/minimal.json')
  spec.approvals[0].name = 'Ban Giám đốc duyệt cuối cùng (xác nhận bằng vân tay / Face ID)'
  assert.equal((lenient(spec).nodes.find((n) => n.id === 'buoc1Review') as ApprovalNode).props.confirm, 'passkey')
  spec.approvals[0].name = 'Trưởng đơn vị duyệt'
  assert.equal((lenient(spec).nodes.find((n) => n.id === 'buoc1Review') as ApprovalNode).props.confirm, null)
})

test('no template gives a null template and template-missing', () => {
  const spec = load('../../../examples/specs/minimal.json')
  delete (spec.document as Record<string, unknown>).template
  const g = lenient(spec)
  assert.equal(g.document!.template, null)
  assert.ok(codes(g).includes('template-missing'))
})

test('an unknown source stays a lookup with an unresolved source entry', () => {
  const spec = load('../../../processes/specs/duyet-to-trinh.json')
  spec.lookups[1].view = 'khong_co'
  const g = lenient(spec)
  assert.equal(g.lookups[1].view, 'khong_co')
  assert.deepEqual(g.imports!.unresolved, [{ id: 'u1', kind: 'source', value: 'khong_co', lookup: 'dm', uses: [{ node: null, path: 'lookups[1].view' }], mappedTo: null }])
  assert.equal(g.tables.find((t) => t.key === 'duyetToTrinh_capDuyet')!.inputs.find((i) => i.var === 'dm_con_lai')!.type, 'string')
  assert.ok(codes(g).includes('unresolved'))
})

test('skipping routing leaves out the route steps and table, with one note', () => {
  const g = lenient(load('../../../processes/specs/duyet-to-trinh.json'), { skip: ['routing'] })
  const ids = g.nodes.map((n) => n.id)
  assert.ok(!ids.includes('route') && !ids.includes('recheckRoute'))
  assert.equal(g.tables.some((t) => t.key === 'duyetToTrinh_capDuyet'), false)
  assert.equal(g.edges.find((e) => e.target === 'screen')!.source, 'rule')
  assert.deepEqual(g.notes.map((n) => [n.text, n.position]), [['Chưa vẽ được phần "Xác định cấp duyệt" của bản đặc tả: hãy bổ sung trên khung vẽ.', { x: 0, y: -160 }]])
})

test('approvals that cannot be drawn are left out with their flows', () => {
  const spec = load('../../../examples/specs/minimal.json')
  delete (spec.approvals[0] as Record<string, unknown>).id
  const g = lenient(spec)
  assert.equal(g.nodes.some((n) => n.kind === 'approval' || n.kind === 'revise'), false)
  assert.equal(g.edges.some((e) => e.source === 'screen'), false)
  assert.equal(g.nodes.find((n) => n.id === 'screen')!.timer!.edge, null)
  assert.equal(g.notes.length, 1)
})

test('an approval gets only the decision edges it has', () => {
  for (const decisions of [undefined, ['duyet']] as (SpecDecision[] | undefined)[]) {
    const spec = load('../../../examples/specs/minimal.json')
    spec.approvals[0].decisions = decisions as SpecDecision[]
    const g = lenient(spec)
    assert.deepEqual(g.edges.filter((e) => e.source === 'buoc1Review').map((e) => e.port), ['duyet'])
    assert.equal(g.nodes.some((n) => n.kind === 'revise'), false)
  }
})

test('items that are not objects are dropped, never thrown on', () => {
  const spec = load('../../../processes/specs/duyet-to-trinh.json')
  spec.fields.push(null as unknown as SpecField, 'x' as unknown as SpecField)
  spec.fields[1].values!.push(null as unknown as SpecEnumValue)
  spec.lookups.unshift(null as unknown as SpecLookup)
  spec.rules.push(7 as unknown as SpecRule)
  spec.approvals.splice(1, 0, null as unknown as SpecApproval, [] as unknown as SpecApproval)
  spec.managers = 'ban-giam-doc' as unknown as string[]
  const g = lenient(normalizeSpec(spec))
  assert.equal(g.lookups.length, 2)
  assert.deepEqual(g.nodes.filter((n) => n.kind === 'approval').map((n) => n.id), ['bgdReview', 'tpReview'])
  assert.deepEqual(g.process.managers, [])
  assert.doesNotThrow(() => specToGraph(normalizeSpec({ fields: [null], lookups: [null], approvals: [null], rules: [null] }), { sources: SOURCES }))
})

test('duplicate approval ids leave the approvals out with a note', () => {
  const spec = load('../../../processes/specs/duyet-to-trinh.json')
  spec.approvals[1].id = spec.approvals[0].id
  const g = lenient(spec)
  assert.equal(g.nodes.some((n) => n.kind === 'approval'), false)
  assert.deepEqual(g.notes.map((n) => n.text), ['Chưa vẽ được phần "Các bước duyệt" của bản đặc tả: hãy bổ sung trên khung vẽ.'])
})

test('notes for several left-out parts sit side by side', () => {
  const g = lenient(load('../../../processes/specs/duyet-to-trinh.json'), { skip: ['rules', 'routing'] })
  assert.deepEqual(g.notes.map((n) => n.position), [{ x: 0, y: -160 }, { x: 280, y: -160 }])
})

test('an approval with an empty group gets groups null, and the missing group is a finding', () => {
  for (const group of [[]] as string[][]) {
    const spec = load('../../../processes/specs/duyet-to-trinh.json')
    const a = spec.approvals.find((x) => !x.groupFrom)!
    a.group = group
    const g = lenient(normalizeSpec(spec))
    assert.equal((g.nodes.find((n) => n.id === a.id) as ApprovalNode).props.groups, null)
    assert.ok(codes(g).includes('approval-group-missing'), JSON.stringify(checkGraph(g, ctx).findings.map((f) => f.code)))
  }
})

test('a step after an escalation pair still runs when the first approver does not escalate', () => {
  const spec = load('../../../processes/specs/duyet-to-trinh.json')
  spec.approvals[1].onlyIf = { var: 'capDuyet', value: 'ban-giam-doc' }
  spec.approvals.push({ id: 'ktReview', name: 'Kế toán xác nhận chi', group: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi'] })
  const target = (g: CanvasGraph, id: string) => g.edges.find((e) => e.id === id)?.target
  for (const [how, g] of [['canvas', specToGraph(spec, { sources: SOURCES })]] as [string, CanvasGraph][]) {
    assert.equal(target(g, 'issueAfterTp'), 'ktReview', `${how}: not escalated goes on to the next step, not to the paper`)
    assert.equal(target(g, 'escalateTp'), 'gwEntryBgd', how)
  }
})

test('the approval-level table declares its values: groups of a step, else custom named after the step', () => {
  const spec = load('../../../processes/doanh-nghiep/specs/mua-sam.json')
  const want = [{ from: 'group', code: 'ban-giam-doc', label: '' }, { from: 'custom', code: 'truong-phong', label: 'Trưởng phòng duyệt' }]
  const route = (g: CanvasGraph) => g.tables.find((t) => t.file === 'cap-duyet')!.outputs.find((o) => o.name === 'capDuyet')!
  assert.deepEqual(route(specToGraph(spec, { sources: ENTERPRISE_SOURCES })).values, want)
  const pkg = build(spec, ENTERPRISE_SOURCES)
  const dmn = packageFiles(spec.key, pkg).find((f) => f.name.endsWith('.cap-duyet.dmn'))!.xml
  assert.match(dmn, /<outputValues><text>&quot;ban-giam-doc&quot;,&quot;truong-phong&quot;<\/text><\/outputValues>/)
  assert.deepEqual(route(packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(spec.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, { sources: ENTERPRISE_SOURCES, templates }).graph).values, want)
})

// T13: who a request at each level passes on the drawn graph, following "Duyệt" and the branch rows.
const passedOnCanvas = (g: CanvasGraph, vars: Record<string, unknown>) => {
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const next = (id: string, port: string) => g.edges.find((e) => e.source === id && e.port === port)?.target
  const out: string[] = []
  for (let at: string | undefined = 'start', n = 0; at && n < 60; n++) {
    const node = byId.get(at)!
    if (node.kind === 'issue') return out
    if (node.kind === 'approval') { out.push(node.id); at = next(at, 'duyet'); continue }
    if (node.kind === 'branch') { const r = node.props.rows.find((x) => x.when.every((c) => vars[c.var] === c.value)); at = next(at, r ? r.id : 'otherwise'); continue }
    at = next(at, 'out')
  }
  throw new Error('no issue reached')
}
const levelled = (approvals: SpecApproval[]) => normalizeSpec({ ...load('../../../processes/specs/duyet-to-trinh.json'), lookups: [], rules: [], approvals, ai: undefined,
  document: { template: load('../../../processes/specs/duyet-to-trinh.json').document!.template },
  routing: { cases: [{ when: [{ var: 'soTien', op: '>=', value: 30000000 }], value: 'cao', reason: 'Từ 30 triệu' }, { when: [{ var: 'soTien', op: '>=', value: 5000000 }], value: 'trung', reason: 'Từ 5 triệu' }], default: 'thap' } })
const step = (id: string, group: string, gates: Partial<SpecApproval> = {}): SpecApproval => ({ id, name: id, group: [group], decisions: ['duyet', 'tu-choi'], ...gates })

test('T13 a cumulative chain: a listed escalateIf gives one row per level, and the lowest level ends after the first step', () => {
  const spec = levelled([step('tpReview', 'tp-x', { escalateIf: { var: 'capDuyet', value: ['cao', 'trung'] } }), step('ktReview', 'ke-toan', { escalateIf: { var: 'capDuyet', value: 'cao' } }), step('bgdReview', 'ban-giam-doc')])
  assert.deepEqual(validateSpec(spec, { sources: SOURCES, templates }), [])
  const g = lenient(spec)
  assert.deepEqual(codes(g).filter((c) => c !== 'managers-not-mine'), [], 'managers-not-mine: this ctx is nobody')
  assert.deepEqual((g.nodes.find((n) => n.id === 'gwAfterTp') as BranchNode).props.rows.map((r) => r.when[0].value), ['cao', 'trung'])
  assert.deepEqual(g.edges.filter((e) => e.source === 'gwAfterTp').map((e) => [e.id, e.port, e.target]), [['escalateTp', 'r1', 'ktReview'], ['escalateTpOr2', 'r2', 'ktReview'], ['issueAfterTp', 'otherwise', 'issue']])
  for (const [capDuyet, want] of [['thap', ['tpReview']], ['trung', ['tpReview', 'ktReview']], ['cao', ['tpReview', 'ktReview', 'bgdReview']]] as [string, string[]][]) assert.deepEqual(passedOnCanvas(g, { capDuyet }), want, capDuyet)
  const read = canonGraph(readBuilt(spec), { sources: SOURCES })
  read.nodes.find((n) => n.kind === 'start')!.name = 'Người gửi nộp hồ sơ'
  assert.deepEqual(strip(g), strip(read), 'the built package reads back as the same graph')
})

test('T13 an exclusive 3-level chain: not escalating skips the gated steps after it, so the lowest level never reaches the last step', () => {
  const spec = levelled([step('tpReview', 'tp-x', { onlyIf: { var: 'capDuyet', value: 'thap' }, escalateIf: { var: 'capDuyet', value: 'cao' } }),
    step('ktReview', 'ke-toan', { onlyIf: { var: 'capDuyet', value: 'trung' }, escalateIf: { var: 'capDuyet', value: 'cao' } }), step('bgdReview', 'ban-giam-doc')])
  assert.deepEqual(validateSpec(spec, { sources: SOURCES, templates }), [])
  const g = lenient(spec)
  for (const [capDuyet, want] of [['thap', ['tpReview']], ['trung', ['ktReview']], ['cao', ['bgdReview']]] as [string, string[]][]) assert.deepEqual(passedOnCanvas(g, { capDuyet }), want, capDuyet)
})
