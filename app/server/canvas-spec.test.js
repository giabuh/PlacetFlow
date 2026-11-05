// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { specToGraph } from './canvas-spec.js'
import { canonGraph, packageToGraph } from './canvas-codec.js'
import { checkGraph, checkGraphShape } from './canvas-check.js'
import { build, packageFiles } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec } from './spec.js'
import { availableTemplates } from './templates.js'
import { SOURCES } from './test-sources.js'

const templates = availableTemplates()
const ctx = { sources: SOURCES, templates, roles: null, callerGroups: [], isNewKey: true }
const at = (path) => new URL(path, import.meta.url)
const load = (path) => normalizeSpec(JSON.parse(readFileSync(at(path), 'utf8')))
const SPECS = ['../processes/specs/', '../examples/specs/'].flatMap((dir) => readdirSync(at(dir)).filter((f) => f.endsWith('.json')).map((f) => `${dir}${f}`))
const strip = (g) => {
  const { layout, ...rest } = structuredClone(g)
  delete rest.process.keySource
  delete rest.process.licence
  for (const o of [...rest.nodes, ...rest.notes]) { delete o.position; delete o.size }
  return rest
}
const readBuilt = (spec) => {
  const pkg = build(spec, SOURCES)
  return packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(spec.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, { sources: SOURCES, templates }).graph
}
const codes = (g) => checkGraph(g, ctx).findings.filter((f) => f.severity === 'error').map((f) => f.code)
const lenient = (spec, opts = {}) => {
  const g = specToGraph(spec, { sources: SOURCES, ...opts })
  assert.equal(checkGraphShape(g).ok, true, JSON.stringify(checkGraphShape(g).findings))
  return g
}

for (const path of SPECS) {
  const spec = load(path)
  if (validateSpec(spec, { sources: SOURCES, templates }).length) continue
  test(`${path}: specToGraph is the canonical read of the built package`, () => {
    const g = specToGraph(spec, { sources: SOURCES })
    assert.deepEqual(strip(g), strip(canonGraph(readBuilt(spec), { sources: SOURCES })))
    assert.equal(g.layout, 'auto')
    assert.deepEqual(g.nodes.map((n) => n.position), g.nodes.map((_, i) => ({ x: 280 * i, y: 0 })))
  })
}

test('an approval with no group keeps groups null and the checks ask for one', () => {
  const spec = load('../examples/specs/minimal.json')
  delete spec.approvals[0].group
  const g = lenient(spec)
  const a = g.nodes.find((n) => n.id === 'buoc1Review')
  assert.deepEqual([a.props.groups, a.props.groupFrom], [null, null])
  assert.ok(codes(g).includes('approval-group-missing'))
})

test('no template gives a null template and template-missing', () => {
  const spec = load('../examples/specs/minimal.json')
  delete spec.document.template
  const g = lenient(spec)
  assert.equal(g.document.template, null)
  assert.ok(codes(g).includes('template-missing'))
})

test('an unknown source stays a lookup with an unresolved source entry', () => {
  const spec = load('../processes/specs/duyet-to-trinh.json')
  spec.lookups[1].view = 'khong_co'
  const g = lenient(spec)
  assert.equal(g.lookups[1].view, 'khong_co')
  assert.deepEqual(g.imports.unresolved, [{ id: 'u1', kind: 'source', value: 'khong_co', lookup: 'dm', uses: [{ node: null, path: 'lookups[1].view' }], mappedTo: null }])
  assert.equal(g.tables.find((t) => t.key === 'duyetToTrinh_capDuyet').inputs.find((i) => i.var === 'dm_con_lai').type, 'string')
  assert.ok(codes(g).includes('unresolved'))
})

test('skipping routing leaves out the route steps and table, with one note', () => {
  const g = lenient(load('../processes/specs/duyet-to-trinh.json'), { skip: ['routing'] })
  const ids = g.nodes.map((n) => n.id)
  assert.ok(!ids.includes('route') && !ids.includes('recheckRoute'))
  assert.equal(g.tables.some((t) => t.key === 'duyetToTrinh_capDuyet'), false)
  assert.equal(g.edges.find((e) => e.target === 'screen').source, 'rule')
  assert.deepEqual(g.notes.map((n) => [n.text, n.position]), [['Chưa vẽ được phần "Xác định cấp duyệt" của bản đặc tả: hãy bổ sung trên khung vẽ.', { x: 0, y: -160 }]])
})

test('approvals that cannot be drawn are left out with their flows', () => {
  const spec = load('../examples/specs/minimal.json')
  delete spec.approvals[0].id
  const g = lenient(spec)
  assert.equal(g.nodes.some((n) => n.kind === 'approval' || n.kind === 'revise'), false)
  assert.equal(g.edges.some((e) => e.source === 'screen'), false)
  assert.equal(g.nodes.find((n) => n.id === 'screen').timer.edge, null)
  assert.equal(g.notes.length, 1)
})
