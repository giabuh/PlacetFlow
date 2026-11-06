// SPDX-License-Identifier: Apache-2.0
// The round-trip guarantee (spec §5.10): reader, writer and meaningOf agree on every package, fixture and bundled spec.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { canonGraph, packageToGraph, graphToPackage, meaningOf } from '../codec.js'
import { build, packageFiles } from '../../builder/build.js'
import { normalizeSpec } from '../../builder/spec-normalize.js'
import { validatePackage } from '../../workflow/validate.js'
import { availableTemplates } from '../../workflow/templates.js'
import { SOURCES } from '../../../test/support/test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const at = (path) => new URL(path, import.meta.url)
const fixture = (name) => JSON.parse(readFileSync(at(`./fixtures/${name}`), 'utf8'))
const load = (dir, key) => ({
  bpmn: readFileSync(at(`${dir}${key}.bpmn20.xml`), 'utf8'),
  dmns: readdirSync(at(dir)).filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn')).sort()
    .map((name) => ({ name, xml: readFileSync(at(`${dir}${name}`), 'utf8') })),
})
const asInput = (pkg) => ({ bpmn: pkg.bpmn, dmns: packageFiles(pkg.key, pkg).filter((f) => f.name.endsWith('.dmn')) })
const meaningOfInput = (p) => meaningOf({ bpmn: p.bpmn, dmns: p.dmns.map((d) => d.xml) })
const meaningOfPkg = (pkg) => meaningOf({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) })
const read = (input) => packageToGraph(input, ctx).graph
const write = (g) => graphToPackage(g, ctx)
const counts = (g) => Object.fromEntries([...new Set(g.nodes.map((n) => n.kind))].sort().map((k) => [k, g.nodes.filter((n) => n.kind === k).length]))

const BUNDLED = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const PACKAGES = [...BUNDLED.map((key) => ['../../../processes/', key]), ['../../../examples/de-nghi-chung/', 'de-nghi-chung']]
const FOLD_COUNTS = fixture('fold-counts.json')

for (const [dir, key] of PACKAGES) {
  const P = load(dir, key)
  const G = read(P)

  test(`${key}: the written graph means what the package means and validates`, () => {
    assert.equal(G.viewOnly, null)
    const W = write(G)
    assert.equal(meaningOfPkg(W), meaningOfInput(P))
    assert.doesNotThrow(() => validatePackage({ bpmn: W.bpmn, dmns: Object.values(W.dmns) }, SOURCES))
  })

  test(`${key}: writing the re-read graph gives the same bytes`, () => {
    const W = write(G)
    const again = write(read(asInput(W)))
    assert.equal(again.bpmn, W.bpmn)
    assert.deepEqual(again.dmns, W.dmns)
  })

  test(`${key}: the re-read graph is canonGraph of the graph`, () => {
    assert.deepEqual(read(asInput(write(G))), canonGraph(G, ctx))
  })

  test(`${key}: per-kind node counts`, () => assert.deepEqual(counts(G), FOLD_COUNTS[key]))

  if (BUNDLED.includes(key)) {
    test(`${key}: every DMN is written byte for byte as committed`, () => {
      const W = write(G)
      for (const { name, xml } of P.dmns) assert.equal(W.dmns[name.slice(key.length + 1, -4)], xml, name)
      assert.equal(Object.keys(W.dmns).length, P.dmns.length)
    })
  }
}

test('de-nghi-chung reads as two approval tasks, two branches and one issue', () => {
  const c = FOLD_COUNTS['de-nghi-chung']
  assert.deepEqual([c.approvalTask, c.branch, c.issue], [2, 2, 1])
})

for (const name of ['minimal.json', 'fold-approval.json', 'fold-issue.json', 'fold-hidden.json']) {
  test(`${name}: the re-read graph is canonGraph of the fixture, which differs from it`, () => {
    const g = fixture(name)
    const canon = canonGraph(g, ctx)
    assert.deepEqual(read(asInput(write(g))), canon)
    // minimal differs by its licence alone; each fold fixture loses the node its fold absorbs.
    if (name === 'minimal.json') assert.deepEqual([g.process.licence, canon.process.licence], [null, { id: 'Apache-2.0', copyright: [] }])
    else assert.equal(canon.nodes.length, g.nodes.length - 1)
    assert.deepEqual(canonGraph(canon, ctx), canon)
  })
}

test('the approval and issue folds give back minimal.json', () => {
  const minimal = canonGraph(fixture('minimal.json'), ctx)
  const nodes = (g) => g.nodes.map(({ position, ...n }) => n)
  for (const name of ['fold-approval.json', 'fold-issue.json']) {
    const g = canonGraph(fixture(name), ctx)
    assert.deepEqual(nodes(g), nodes(minimal), name)
    assert.deepEqual(g.edges, minimal.edges, name)
  }
})

test('canonGraph numbers plain-branch rows r1..rn like the reader', () => {
  const g = canonGraph(fixture('fold-hidden.json'), ctx)
  const gw = g.nodes.find((n) => n.id === 'gw1')
  gw.parts = {}
  gw.props.rows = [{ id: 'cao', when: [{ var: 'soTien', op: '>', value: 5 }], reason: '' }, { id: 'r1', when: [{ var: 'soTien', op: '>', value: 1 }], reason: '' }]
  g.tables = g.tables.filter((t) => t.role !== 'branch')
  for (const e of g.edges) if (e.source === 'gw1' && e.port !== 'otherwise') e.port = 'cao'
  g.edges.push({ id: 'f12', source: 'gw1', port: 'r1', target: 'end-approved', label: '' })
  const canon = canonGraph(g, ctx)
  assert.deepEqual(canon.nodes.find((n) => n.id === 'gw1').props.rows.map((r) => r.id), ['r1', 'r2'])
  assert.deepEqual(canon.edges.filter((e) => e.source === 'gw1').map((e) => [e.id, e.port]), [['f10', 'r1'], ['f12', 'r2'], ['f11', 'otherwise']])
  assert.deepEqual(read(asInput(write(g))), canon)
})

test('a folded value table with stored labels of its own reads back regenerated', () => {
  const g = fixture('fold-hidden.json')
  g.tables.find((t) => t.key === 'mauThu_nhanh1').inputs[0].label = 'Khác'
  const canon = canonGraph(g, ctx)
  assert.equal(canon.tables.find((t) => t.key === 'mauThu_nhanh1').inputs[0].label, 'Tìm thấy cb')
  assert.deepEqual(read(asInput(write(g))), canon)
})

test('the hidden fold makes one branch over the rule table', () => {
  const g = canonGraph(fixture('fold-hidden.json'), ctx)
  const gw = g.nodes.find((n) => n.id === 'gw1')
  assert.equal(g.nodes.find((n) => n.id === 'gw1Dmn'), undefined)
  assert.equal(gw.name, 'Rẽ nhánh')
  assert.deepEqual(gw.parts, { dmn: { task: 'gw1Dmn', table: 'mauThu_nhanh1', flow: 'gw1DmnDone' } })
  assert.deepEqual(gw.props.rows, [{ id: 'cap-cao', when: [{ var: 'cb_chuc_vu', op: '==', value: 'truong-phong' }], reason: 'Trưởng phòng' }])
  assert.deepEqual(g.edges.filter((e) => e.source === 'gw1' || e.target === 'gw1').map((e) => [e.id, e.source, e.port, e.target]),
    [['f10', 'gw1', 'cap-cao', 'approval1'], ['f11', 'gw1', 'otherwise', 'end-rejected'], ['f5', 'screen1', 'out', 'gw1']])
  assert.equal(g.tables.find((t) => t.key === 'mauThu_nhanh1').role, 'branch')
})

test('canonGraph orders a hidden row by its table columns', () => {
  const g = canonGraph(fixture('fold-hidden.json'), ctx)
  const gw = g.nodes.find((n) => n.id === 'gw1')
  gw.props.rows.push({ id: 'nho', when: [{ var: 'soTien', op: '<', value: 5 }, { var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: '' })
  g.edges.push({ id: 'f12', source: 'gw1', port: 'nho', target: 'end-approved', label: '' })
  const canon = canonGraph(g, ctx)
  assert.deepEqual(canon.nodes.find((n) => n.id === 'gw1').props.rows[1].when.map((c) => c.var), ['cb_chuc_vu', 'soTien'])
  assert.deepEqual(read(asInput(write(g))), canon)
})

for (const path of [...BUNDLED.map((key) => `../../../processes/specs/${key}.json`), '../../../examples/specs/company.json', '../../../examples/specs/minimal.json']) {
  test(`${path}: the spec build read and written back means the same`, () => {
    const built = build(normalizeSpec(JSON.parse(readFileSync(at(path), 'utf8'))), SOURCES)
    assert.equal(meaningOfPkg(write(read(asInput(built)))), meaningOfPkg(built))
  })
}
