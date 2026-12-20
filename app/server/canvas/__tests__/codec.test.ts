// SPDX-License-Identifier: Apache-2.0
// The round-trip guarantee (spec §5.10): reader, writer and meaningOf agree on every package, fixture and bundled spec.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { canonGraph, packageToGraph, graphToPackage, meaningOf } from '../codec.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { BASE_SOURCES, SOURCES } from '../../../test/support/test-sources.ts'
import type { BranchNode, CanvasGraph, CanvasOutputValue, CanvasReadPackage, CanvasTableType } from '../types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const at = (path: string) => new URL(path, import.meta.url)
const fixture = <T = CanvasGraph>(name: string): T => JSON.parse(readFileSync(at(`./fixtures/${name}`), 'utf8'))
const load = (dir: string, key: string): CanvasReadPackage => ({
  bpmn: readFileSync(at(`${dir}${key}.bpmn20.xml`), 'utf8'),
  dmns: readdirSync(at(dir)).filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn')).sort()
    .map((name) => ({ name, xml: readFileSync(at(`${dir}${name}`), 'utf8') })),
})
const asInput = (pkg: { key?: string; bpmn: string; dmns: Record<string, string> }): CanvasReadPackage => ({ bpmn: pkg.bpmn, dmns: packageFiles(pkg.key!, pkg).filter((f) => f.name.endsWith('.dmn')) })
const meaningOfInput = (p: CanvasReadPackage) => meaningOf({ bpmn: p.bpmn, dmns: p.dmns.map((d) => d.xml) })
const meaningOfPkg = (pkg: { bpmn: string; dmns: Record<string, string> }) => meaningOf({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) })
const read = (input: CanvasReadPackage) => packageToGraph(input, ctx).graph
const write = (g: CanvasGraph) => graphToPackage(g, ctx)
const counts = (g: CanvasGraph) => Object.fromEntries([...new Set(g.nodes.map((n) => n.kind))].sort().map((k) => [k, g.nodes.filter((n) => n.kind === k).length]))

const BUNDLED = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const PACKAGES = [...BUNDLED.map((key) => ['../../../processes/', key]), ['../../../examples/de-nghi-chung/', 'de-nghi-chung']]
const FOLD_COUNTS = fixture<Record<string, Record<string, number>>>('fold-counts.json')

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
  const nodes = (g: CanvasGraph) => g.nodes.map(({ position, ...n }) => n)
  for (const name of ['fold-approval.json', 'fold-issue.json']) {
    const g = canonGraph(fixture(name), ctx)
    assert.deepEqual(nodes(g), nodes(minimal), name)
    assert.deepEqual(g.edges, minimal.edges, name)
  }
})

test('canonGraph numbers plain-branch rows r1..rn like the reader', () => {
  const g = canonGraph(fixture('fold-hidden.json'), ctx)
  const gw = g.nodes.find((n) => n.id === 'gw1') as BranchNode
  gw.parts = {}
  gw.props.rows = [{ id: 'cao', when: [{ var: 'soTien', op: '>', value: 5 }], reason: '' }, { id: 'r1', when: [{ var: 'soTien', op: '>', value: 1 }], reason: '' }]
  g.tables = g.tables.filter((t) => t.role !== 'branch')
  for (const e of g.edges) if (e.source === 'gw1' && e.port !== 'otherwise') e.port = 'cao'
  g.edges.push({ id: 'f12', source: 'gw1', port: 'r1', target: 'end-approved', label: '' })
  const canon = canonGraph(g, ctx)
  assert.deepEqual((canon.nodes.find((n) => n.id === 'gw1') as BranchNode).props.rows.map((r) => r.id), ['r1', 'r2'])
  assert.deepEqual(canon.edges.filter((e) => e.source === 'gw1').map((e) => [e.id, e.port]), [['f10', 'r1'], ['f12', 'r2'], ['f11', 'otherwise']])
  assert.deepEqual(read(asInput(write(g))), canon)
})

test('a folded value table with stored labels of its own reads back regenerated', () => {
  const g = fixture('fold-hidden.json')
  g.tables.find((t) => t.key === 'mauThu_nhanh1')!.inputs[0].label = 'Khác'
  const canon = canonGraph(g, ctx)
  assert.equal(canon.tables.find((t) => t.key === 'mauThu_nhanh1')!.inputs[0].label, 'Tìm thấy cb')
  assert.deepEqual(read(asInput(write(g))), canon)
})

test('the hidden fold makes one branch over the rule table', () => {
  const g = canonGraph(fixture('fold-hidden.json'), ctx)
  const gw = g.nodes.find((n) => n.id === 'gw1') as BranchNode
  assert.equal(g.nodes.find((n) => n.id === 'gw1Dmn'), undefined)
  assert.equal(gw.name, 'Rẽ nhánh')
  assert.deepEqual(gw.parts, { dmn: { task: 'gw1Dmn', table: 'mauThu_nhanh1', flow: 'gw1DmnDone' } })
  assert.deepEqual(gw.props.rows, [{ id: 'cap-cao', when: [{ var: 'cb_chuc_vu', op: '==', value: 'truong-phong' }], reason: 'Trưởng phòng' }])
  assert.deepEqual(g.edges.filter((e) => e.source === 'gw1' || e.target === 'gw1').map((e) => [e.id, e.source, e.port, e.target]),
    [['f10', 'gw1', 'cap-cao', 'approval1'], ['f11', 'gw1', 'otherwise', 'end-rejected'], ['f5', 'screen1', 'out', 'gw1']])
  assert.equal(g.tables.find((t) => t.key === 'mauThu_nhanh1')!.role, 'branch')
})

test('canonGraph orders a hidden row by its table columns', () => {
  const g = canonGraph(fixture('fold-hidden.json'), ctx)
  const gw = g.nodes.find((n) => n.id === 'gw1') as BranchNode
  gw.props.rows.push({ id: 'nho', when: [{ var: 'soTien', op: '<', value: 5 }, { var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: '' })
  g.edges.push({ id: 'f12', source: 'gw1', port: 'nho', target: 'end-approved', label: '' })
  const canon = canonGraph(g, ctx)
  assert.deepEqual((canon.nodes.find((n) => n.id === 'gw1') as BranchNode).props.rows[1].when.map((c) => c.var), ['cb_chuc_vu', 'soTien'])
  assert.deepEqual(read(asInput(write(g))), canon)
})

for (const path of [...BUNDLED.map((key) => `../../../processes/specs/${key}.json`), '../../../examples/specs/company.json', '../../../examples/specs/minimal.json']) {
  test(`${path}: the spec build read and written back means the same`, () => {
    const built = build(normalizeSpec(JSON.parse(readFileSync(at(path), 'utf8'))), SOURCES)
    assert.equal(meaningOfPkg(write(read(asInput(built)))), meaningOfPkg(built))
  })
}

// Output values (spec 2026-11-09-output-values): written to placetflow:values + outputValues, read back, and valid at deploy.
const withValues = (type: CanvasTableType, cells: string[], values: CanvasOutputValue[] | null) => {
  const g = fixture('fold-hidden.json')
  // A copy under its own key, used by no block, so it stays a table of its own (a table of one branch folds into it).
  const t = structuredClone(g.tables.find((x) => x.role === 'value')!)
  Object.assign(t, { key: 'mauThu_cap', file: 't9', fileId: 'mauThuT9', outputs: [{ name: 'cap', type, label: '', ...(values && { values }) }] })
  t.rows.forEach((r, i) => { r.out = [cells[i]] })
  g.tables.push(t)
  return g
}
const LABEL = 'Tên "A" & <B> \'c\' – đ'
const VALUE_CASES = {
  'group and custom string list': withValues('string', ['"cap-cao"', '"khac"'], [{ from: 'group', code: 'cap-cao', label: 'Cấp cao' }, { from: 'custom', code: 'khac', label: LABEL }]),
  'choice entry with field': withValues('string', ['"cap-cao"', '"khac"'], [{ from: 'choice', code: 'cap-cao', field: 'loaiChi', label: 'Thiết bị' }, { from: 'custom', code: 'khac', label: 'Khác' }]),
  'data entry': withValues('string', ['"cap-cao"', 'cb_chuc_vu'], [{ from: 'group', code: 'cap-cao', label: '' }, { from: 'data', var: 'cb_chuc_vu', label: 'Chức vụ' }]),
  'number list': withValues('number', ['1', '2'], [{ from: 'custom', code: 1, label: 'Một' }, { from: 'custom', code: 2, label: 'Hai' }]),
  'boolean names': withValues('boolean', ['true', 'false'], [{ from: 'custom', code: true, label: 'Có' }, { from: 'custom', code: false, label: 'Không' }]),
  'empty list': withValues('string', ['""', '""'], []),
  'no values': withValues('string', ['"cap-cao"', '"khac"'], null),
}
for (const [name, g] of Object.entries(VALUE_CASES)) {
  test(`output values round-trip: ${name}`, () => {
    const W = write(g)
    assert.doesNotThrow(() => validatePackage({ bpmn: W.bpmn, dmns: Object.values(W.dmns) }, SOURCES))
    const back = read(asInput(W))
    assert.equal(back.viewOnly, null)
    assert.deepEqual(back, canonGraph(g, ctx))
    assert.deepEqual(back.tables.find((t) => t.key === 'mauThu_cap')!.outputs, g.tables.find((t) => t.key === 'mauThu_cap')!.outputs)
    assert.deepEqual(write(back).dmns, W.dmns)
    assert.match(meaningOfPkg(W), /"cap"/) // meaning.ts reads the new children
  })
}

test('output values are written extension first, then the list, with the namespace only when needed', () => {
  const xml = (g: CanvasGraph) => Object.values(write(g).dmns).find((x) => x.includes('name="cap"'))!
  const a = xml(VALUE_CASES['group and custom string list'])
  assert.match(a, /xmlns:placetflow="https:\/\/placetflow\.local\/values"/)
  assert.ok(a.indexOf('<extensionElements>') < a.indexOf('<outputValues>'))
  assert.ok(a.includes('<outputValues><text>&quot;cap-cao&quot;,&quot;khac&quot;</text></outputValues>'))
  assert.ok(!xml(VALUE_CASES['data entry']).includes('<outputValues>'))
  assert.ok(!xml(VALUE_CASES['empty list']).includes('<outputValues>'))
  assert.ok(xml(VALUE_CASES['empty list']).includes('<placetflow:values></placetflow:values>'))
  const none = xml(VALUE_CASES['no values'])
  assert.ok(!none.includes('xmlns:placetflow') && none.includes('name="cap" typeRef="string"/>'))
})

test('a foreign outputValues list without placetflow:values reads as custom entries', () => {
  const W = write(VALUE_CASES['no values'])
  const file = Object.keys(W.dmns).find((f) => W.dmns[f].includes('name="cap"'))!
  const dmn = W.dmns[file].replace('name="cap" typeRef="string"/>', 'name="cap" typeRef="string"><outputValues><text>"cap-cao","khac"</text></outputValues></output>')
  const g = read({ bpmn: W.bpmn, dmns: packageFiles(JSON.parse(JSON.stringify(fixture('fold-hidden.json'))).process.key, { ...W, dmns: { ...W.dmns, [file]: dmn } }).filter((f) => f.name.endsWith('.dmn')) })
  assert.deepEqual(g.tables.find((t) => t.key === 'mauThu_cap')!.outputs[0].values, [{ from: 'custom', code: 'cap-cao', label: 'cap-cao' }, { from: 'custom', code: 'khac', label: 'khac' }])
})

test('a foreign outputValues list reads as plain text unless every entry is already a code', () => {
  const W = write(VALUE_CASES['no values'])
  const file = Object.keys(W.dmns).find((f) => W.dmns[f].includes('name="cap"'))!
  const withList = (list: string, cells: string[]) => {
    let dmn = W.dmns[file].replace('name="cap" typeRef="string"/>', `name="cap" typeRef="string"><outputValues><text>${list}</text></outputValues></output>`)
    cells.forEach((c, i) => { dmn = dmn.replace(new RegExp(`(<rule id="r${i + 1}">[^]*?<outputEntry id="r${i + 1}o1"><text>)[^<]*`), `$1${c}`) })
    return read({ bpmn: W.bpmn, dmns: packageFiles('mau-thu', { ...W, dmns: { ...W.dmns, [file]: dmn } }).filter((f) => f.name.endsWith('.dmn')) })
  }
  const col = (g: CanvasGraph) => g.tables.find((t) => t.key === 'mauThu_cap')!.outputs[0]
  assert.deepEqual(col(withList('"cap-cao","khac"', ['"cap-cao"', '"khac"'])).values, [{ from: 'custom', code: 'cap-cao', label: 'cap-cao' }, { from: 'custom', code: 'khac', label: 'khac' }])
  const g = withList('"Foo Bar","khac"', ['"Foo Bar"', '"khac"'])
  assert.ok(!('values' in col(g)))
  const again = write(g)
  assert.doesNotThrow(() => validatePackage({ bpmn: again.bpmn, dmns: Object.values(again.dmns) }, SOURCES))
})

test('a placetflow value without a label is not opened for editing (it would fail the shape check)', () => {
  const W = write(VALUE_CASES['group and custom string list'])
  const file = Object.keys(W.dmns).find((f) => W.dmns[f].includes('name="cap"'))!
  const dmn = W.dmns[file].replace(/ label="Cấp cao"/, '')
  const g = read({ bpmn: W.bpmn, dmns: packageFiles('mau-thu', { ...W, dmns: { ...W.dmns, [file]: dmn } }).filter((f) => f.name.endsWith('.dmn')) })
  assert.ok(g.viewOnly?.reasons?.some((r) => /tên giá trị của kết quả "cap" không hợp lệ/.test(r)))
})

test('a foreign outputValues list with duplicates or a long code stays plain text', () => {
  const W = write(VALUE_CASES['no values'])
  const file = Object.keys(W.dmns).find((f) => W.dmns[f].includes('name="cap"'))!
  const col = (list: string) => read({ bpmn: W.bpmn, dmns: packageFiles('mau-thu', { ...W, dmns: { ...W.dmns, [file]: W.dmns[file].replace('name="cap" typeRef="string"/>', `name="cap" typeRef="string"><outputValues><text>${list}</text></outputValues></output>`) } }).filter((f) => f.name.endsWith('.dmn')) })
    .tables.find((t) => t.key === 'mauThu_cap')?.outputs[0]
  assert.ok(!col('"a","a"')?.values)
  assert.ok(!col(`"${'a'.repeat(65)}"`)?.values)
})

for (const [label, dir, roles] of [
  ['goi/dao-tao', '../../../goi/dao-tao/processes/', ['nhan-vien', 'ban-giam-doc', 'truong-tuyen-sinh']],
  ['goi/doanh-nghiep', '../../../goi/doanh-nghiep/processes/', ['nhan-vien', 'ban-giam-doc', 'truong-marketing']],
  ['processes/doanh-nghiep', '../../../processes/doanh-nghiep/', ['nhan-vien', 'ban-giam-doc', 'qt-tai-chinh', 'tp-mkt']],
] as const) {
  test(`${label}/duyet-truyen-thong opens 100% editable on Canvas with facebookPublish block and round-trips cleanly`, () => {
    const cleanTemplates = availableTemplates(false)
    const P = load(dir, 'duyet-truyen-thong')
    const { graph: G } = packageToGraph(P, { sources: BASE_SOURCES, templates: cleanTemplates })
    assert.equal(G.viewOnly, null, `${label}: must not be viewOnly`)
    assert.deepEqual(G.dropped, [], `${label}: must drop nothing`)
    const fb = G.nodes.find((n) => n.kind === 'facebookPublish')
    assert.ok(fb, `${label}: must contain a facebookPublish node`)
    assert.equal(fb.id, 'publishFb')
    assert.deepEqual(fb.props, {})
    assert.equal(checkGraphShape(G).ok, true, `${label}: shape check`)
    const errs = checkGraph(G, { sources: BASE_SOURCES, templates: cleanTemplates, plugins: new Map(), roles: [...roles], callerGroups: G.process.managers, isNewKey: true })
      .findings.filter((f) => f.severity === 'error')
    assert.deepEqual(errs, [], `${label}: checkGraph errors`)
    const W = graphToPackage(G, { sources: BASE_SOURCES })
    assert.match(W.bpmn, /flowable:type="external-worker" flowable:topic="facebook-publish"/)
    assert.equal(validatePackage({ bpmn: W.bpmn, dmns: Object.values(W.dmns) }, BASE_SOURCES, cleanTemplates).key, 'duyet-truyen-thong')
    const reRead = packageToGraph(asInput(W), { sources: BASE_SOURCES, templates: cleanTemplates }).graph
    assert.equal(reRead.viewOnly, null)
    assert.deepEqual(reRead.dropped, [])
    assert.equal(graphToPackage(reRead, { sources: BASE_SOURCES }).bpmn, W.bpmn)
  })
}
