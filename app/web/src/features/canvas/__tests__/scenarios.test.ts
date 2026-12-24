// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { generateScenarios, predictPath, literalCandidates, unitOf } from '../model/scenarios.ts'
import { emptyTry, missingValues, tryBody, tryInputs } from '../model/try-state.ts'
import { applyOps } from '../model/ops.ts'
import { addBetweenOps, starterGraph } from '../model/step-ops.ts'
import { rulesOf } from '../model/sentences.ts'
import { canonGraph, packageToGraph } from '../../../../../server/canvas/codec.ts'
import { canvasVariables, walkGraph } from '../../../../../server/canvas/try.ts'
import { build, packageFiles } from '../../../../../server/builder/build.ts'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { availableTemplates } from '../../../../../server/workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../../../../test/support/test-sources.ts'
import type { BranchNode, CanvasBranchRow, CanvasCondition, CanvasEdge, CanvasField, CanvasGraph, CanvasNode, CanvasOp, CanvasTable, NodeKind, StartNode, TryInputs, TryState } from '../model/types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const graphOf = (file: string) => {
  const built = build(normalizeSpec(JSON.parse(readFileSync(new URL(`../../../../../processes/${file}`, import.meta.url), 'utf8'))), SOURCES)
  return canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: packageFiles((built as { key?: string }).key!, built).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph, ctx)
}
const catalog = { sources: Object.values(SOURCES).map((s) => ({ view: s.view, nhan: s.nhan, ca_nhan: s.ca_nhan, cot: s.cot })) }
const graph = graphOf('doanh-nghiep/specs/mua-sam.json')
const inputs = tryInputs(graph, catalog)
const result = generateScenarios(graph, inputs)

// The oracle: the server's own walk over tryBody → canvasVariables. Its table evaluation reuses rulesOf (the cell parser) with
// its own comparison, so a parser bug would hide here; the walk, ports, visits and branch guards are all the server's.
const CMP: Record<CanvasOp, (a: number | string | boolean, b: number | string | boolean) => boolean> = { '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b }
async function serverWalk(g: CanvasGraph, state: TryState) {
  const body = tryBody(g, 1, tryInputs(g, catalog), state)
  const { variables, errors } = canvasVariables(g, SOURCES, { values: body.values, looked: body.looked, username: 'u' })
  assert.deepEqual(errors, [])
  const runTable = async (table: CanvasTable, vars: { name: string; value: unknown }[]) => {
    const at = new Map(vars.map((v) => [v.name, v.value]))
    const hit = rulesOf(table).filter((r) => r.when.every((c) => {
      const a = at.get(c.var) as number | string | boolean | undefined
      const b: number | string | boolean | undefined = (c as CanvasCondition).ref ? at.get((c as CanvasCondition).ref!) as number | string | boolean | undefined : (c as CanvasCondition).value as number | string | boolean | undefined
      return a !== undefined && b !== undefined && CMP[(c as CanvasCondition).op](a, b)
    }))
    const rows = hit.map((r) => Object.fromEntries(table.outputs.map((o) => [o.name, r.then[o.name]])))
    return table.role === 'reasons' ? rows : rows.slice(0, 1)
  }
  const r = await walkGraph(g, { sources: SOURCES, ...body, variables }, runTable)
  return { edges: r.path.map((p) => p.edge).filter(Boolean), end: r.stoppedAt ? null : r.path.at(-1)!.node, stoppedAt: r.stoppedAt?.node ?? null }
}

test('candidates per operator include the boundary and one value under every threshold', () => {
  const num = { type: 'number' }
  assert.deepEqual(literalCandidates([{ var: 'x', op: '>', value: 50_000_000 }], num), [51_000_000, 50_000_000, 49_000_000])
  assert.deepEqual(literalCandidates([{ var: 'x', op: '<', value: 1500 }], num), [1499, 1500])
  assert.deepEqual(literalCandidates([{ var: 'x', op: '>=', value: 10 }], num), [10, 9])
  assert.deepEqual(literalCandidates([{ var: 'x', op: '<=', value: 7000 }, { var: 'x', op: '==', value: 3000 }], num), [7000, 3000, 2000])
  assert.deepEqual(literalCandidates([{ var: 'x', op: '==', value: true }], { type: 'boolean' }), [true, false])
  const values = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
  assert.deepEqual(literalCandidates([{ var: 'x', op: '==', value: 'b' }, { var: 'x', op: '==', value: 'zz' }], { type: 'enum', values }), ['b', 'a'])
  assert.deepEqual(literalCandidates([{ var: 'x', op: '==', value: 'HN' }], { type: 'text' }), ['HN', 'Giá trị khác'])
  assert.deepEqual([unitOf(50_000_000), unitOf(7000), unitOf(13), unitOf(0)], [1_000_000, 1000, 1, 1])
})

test('mua-sam: the default prediction is the Trưởng phòng path, hand-checked', () => {
  const s = { ...emptyTry(), values: { title: 'x', loaiChi: 'thiet-bi', soTien: '30.000.000', mstNcc: '1' }, looked: { cb: { found: true, columns: {} }, dm: { found: true, columns: { con_lai: '200000000', nguong_truong_phong: '50000000' } } } }
  const p = predictPath(graph, s, inputs)
  assert.deepEqual(p.edges, ['toLookup', 'toRule', 'toRoute', 'toScreen', 'screenDone', 'enterTp', 'approvedTp', 'recheckRuleTp', 'recheckRouteTp', 'toAfterTp', 'issueAfterTp', 'issuedOk'])
  assert.equal(p.end, 'end-approved')
  // Over the threshold: Ban Giám đốc; a timed-out screening leaves by its timer edge.
  const over = predictPath(graph, { ...s, values: { ...s.values, soTien: '60000000' }, timeouts: ['screen'], choices: { bgdReview: 'tu-choi' } }, inputs)
  assert.deepEqual(over.edges, ['toLookup', 'toRule', 'toRoute', 'toScreen', 'screenLate', 'skipTp', 'rejectedBgd'])
  assert.equal(over.end, 'end-rejected')
  // No budget row found: the reasons table and the route both hit, still Ban Giám đốc.
  const none = predictPath(graph, { ...s, looked: { ...s.looked, dm: { found: false, columns: {} } } }, inputs)
  assert.equal(none.edges[5], 'skipTp')
})

test('per-visit choices: the list is read by visit, the last one repeating; a plain loop stops at the visit limit', () => {
  const s = { ...emptyTry(), values: { title: 'x', loaiChi: 'thiet-bi', soTien: '1', mstNcc: '1' }, looked: { dm: { found: true, columns: { con_lai: '10', nguong_truong_phong: '10' } } } }
  const seq = predictPath(graph, { ...s, choices: { tpReview: ['bo-sung', 'duyet'] } }, inputs)
  assert.equal(seq.end, 'end-approved')
  assert.equal(seq.edges.filter((e) => e === 'moreTp').length, 1)
  const loop = predictPath(graph, { ...s, choices: { tpReview: 'bo-sung' } }, inputs)
  assert.deepEqual([loop.end, loop.stoppedAt], [null, 'lookup'])
  assert.equal(loop.edges.filter((e) => e === 'moreTp').length, 3)
  // The generator makes a looping decision a sequence (at most 3 entries, the server's cap), never a looping string.
  const looping = result.scenarios.flatMap((x) => Object.values(x.state.choices)).filter((c) => Array.isArray(c))
  assert.ok(looping.length)
  for (const c of looping) assert.deepEqual(c, ['bo-sung', 'duyet'])
})

test('mua-sam: the happy path first, then its boundary; every coverable edge and every cấp duyệt row is covered', () => {
  assert.equal(result.edgeCount, graph.edges.length)
  // The recheck escalation only happens when the data changes between two reads: no try value reaches it, no hand scenario.
  assert.deepEqual(result.uncovered, [{ edge: 'escalateTp', reason: 'data-change' }])
  assert.equal(result.scenarios[0].name, 'Duyệt hết · Đã cấp văn bản')
  assert.equal(result.scenarios[0].expected.end, 'end-approved')
  assert.equal(result.scenarios[1].name, 'Số tiền đúng bằng còn lại 100 triệu')
  assert.deepEqual(result.scenarios[1].chips[0], { label: 'Số tiền (đồng)', value: '100.000.000' })
  const rows = new Set()
  for (const s of result.scenarios) {
    for (const st of predictPath(graph, s.state, inputs).steps) {
      const n = graph.nodes.find((x) => x.id === st.node)!
      if (n.kind === 'rule') for (const id of st.hits!) rows.add(`${n.props.table}:${id}`)
    }
  }
  for (const id of ['r1', 'r2', 'r3', 'r4', 'r5']) assert.ok(rows.has(`muaSam_capDuyet:${id}`), id)
  for (const id of ['r1', 'r2', 'r3']) assert.ok(rows.has(`muaSam_dieuKien:${id}`), id)
  const auto = result.scenarios.filter((s) => !s.hand)
  assert.ok(auto.length <= 12)
  const covered = new Set(auto.flatMap((s) => s.expected.edges))
  assert.deepEqual(graph.edges.map((e) => e.id).filter((e) => !covered.has(e)), ['escalateTp'])
  assert.ok(result.combos <= 2000)
  assert.equal(result.scenarios.filter((s) => s.hand).length, 0)
})

test('mua-sam: every scenario is predicted exactly as the server walks it', async () => {
  for (const s of result.scenarios) {
    assert.deepEqual(missingValues(inputs, s.state), [], s.name)
    assert.equal(s.state.useOwnRecord, false)
    assert.deepEqual(s.state.readKeys, {})
    assert.deepEqual(await serverWalk(graph, s.state), s.expected, s.name)
  }
})

test('names are unique and Vietnamese, chips at most 3 formatted like the rule cards', async () => {
  const names = result.scenarios.map((s) => s.name)
  assert.equal(new Set(names).size, names.length)
  assert.ok(names.some((n) => n.includes('quá hạn ở ')))
  assert.ok(names.some((n) => n.startsWith('Trưởng phòng từ chối')))
  assert.ok(names.some((n) => n.includes('yêu cầu bổ sung → gửi lại → duyệt')))
  assert.ok(names.includes('Số tiền trên còn lại 100 triệu'))
  assert.ok(names.some((n) => n.includes('Không có nhà cung cấp theo mã số thuế')))
  const failedIssue = result.scenarios.find((s) => s.expected.edges.includes('notIssued'))
  assert.ok(failedIssue)
  assert.match(failedIssue.name, /cấp phiếu phê duyệt lỗi/i)
  assert.deepEqual(await serverWalk(graph, failedIssue.state), failedIssue.expected)
  // The issue failure repeats until the visit limit when no rejection cuts it short: named as such, still expected to stop there.
  const tt = graphOf('specs/duyet-to-trinh.json')
  const loop = generateScenarios(tt, tryInputs(tt, catalog)).scenarios.find((s) => s.name.includes('Cấp phiếu phê duyệt lỗi → quay lại duyệt'))
  assert.ok(loop)
  assert.ok(loop.expected.edges.includes('notIssued'))
  assert.equal(loop.expected.stoppedAt, 'issue')
  assert.deepEqual(await serverWalk(tt, loop.state), loop.expected)
  for (const n of names) {
    assert.ok(!n.includes('(đồng)'), n)
    assert.ok(n.split(' · ').length <= 3, n)
  }
  for (const s of result.scenarios) {
    assert.ok(s.chips.length <= 3)
    for (const c of s.chips) assert.ok(typeof c.label === 'string' && typeof c.value === 'string')
  }
  assert.ok(result.scenarios.some((s) => s.chips.some((c) => c.value === '101.000.000')))
})

test('deterministic and bounded', () => {
  assert.deepEqual(generateScenarios(graph, inputs), result)
  assert.ok(result.combos <= 200, String(result.combos))
  assert.equal(generateScenarios(graph, inputs, { maxCombos: 0 }).combos, 1)
})

test('the other bundled processes: predictions match the server walk', async () => {
  for (const file of ['specs/duyet-de-cuong.json', 'specs/xac-nhan-sinh-vien.json', 'specs/duyet-to-trinh.json']) {
    const g = graphOf(file)
    const r = generateScenarios(g, tryInputs(g, catalog))
    assert.ok(r.scenarios.length > 0, file)
    for (const s of r.scenarios) assert.deepEqual(await serverWalk(g, s.state), s.expected, `${file}: ${s.name}`)
  }
})

test('xac-nhan-sinh-vien: a column value reads by its name, never its code', () => {
  const g = graphOf('specs/xac-nhan-sinh-vien.json')
  const xi = tryInputs(g, catalog)
  // The value names of a column (cot.gia_tri), whether or not tryInputs carries them yet.
  for (const l of xi.lookups) {
    const cot = (SOURCES as Record<string, typeof SOURCES.can_bo>)[g.lookups.find((x) => x.name === l.name)!.view].cot
    for (const c of l.columns) if (cot[c.id].gia_tri) c.names = cot[c.id].gia_tri
  }
  const r = generateScenarios(g, xi)
  const text = r.scenarios.flatMap((s) => [s.name, ...s.chips.map((c) => c.value)]).join(' | ')
  assert.ok(!text.includes('dang-hoc'), text)
  assert.ok(text.includes('Đang học'), text)
})

test('a guarded branch (a lookup column row) is predicted as walkGraph walks it', async () => {
  const g = graphOf('specs/xac-nhan-sinh-vien.json')
  const lookup = g.lookups[0].name
  const col = `${lookup}_${Object.keys((SOURCES as Record<string, typeof SOURCES.can_bo>)[g.lookups[0].view].cot)[0]}`
  const start = g.nodes.find((n) => n.kind === 'start')!
  const first = g.edges.find((e) => e.source === start.id)!
  const end = g.nodes.find((n) => n.kind === 'end')!
  // A row with a reason is not simple: the server adds the found guard, so a lookup not found never takes it.
  const b = { id: 'gb', kind: 'branch', name: 'Rẽ', doc: '', parts: {}, timer: null, props: { rows: [{ id: 'r1', when: [{ var: col, op: '==', value: '' }], reason: 'x' }], otherwise: true } } as CanvasNode
  const h = { ...g, nodes: [...g.nodes, b], edges: [...g.edges.filter((e) => e !== first), { ...first, target: 'gb' }, { id: 'gb1', source: 'gb', port: 'r1', target: end.id, label: '' }, { id: 'gb2', source: 'gb', port: 'otherwise', target: first.target, label: '' }] }
  const hi = tryInputs(h, catalog)
  const base = generateScenarios(h, hi).scenarios[0].state
  for (const found of [true, false]) {
    const state = { ...base, looked: { ...base.looked, [lookup]: { found, columns: {} } } }
    const p = predictPath(h, state, hi)
    assert.equal(p.edges[1], found ? 'gb1' : 'gb2')
    assert.deepEqual(await serverWalk(h, state), { edges: p.edges, end: p.end, stoppedAt: p.stoppedAt })
  }
})

// A small hand graph for the reasons the generator gives and the unknown cut.
const N = (id: string, kind: NodeKind, props: Record<string, unknown> = {}, name = id): CanvasNode => ({ id, kind, name, doc: '', props, parts: {}, timer: null } as CanvasNode)
const E = (source: string, port: string, target: string): CanvasEdge => ({ id: `${source}-${port}`, source, port, target, label: '' })
const field: CanvasField = { id: 'n', name: 'Số', type: 'long', required: true }
const small = (rows: CanvasBranchRow[], extraNodes: CanvasNode[] = [], extraEdges: CanvasEdge[] = []): CanvasGraph => ({
  lookups: [], tables: [],
  nodes: [N('start', 'start', { fields: [field] }), N('b', 'branch', { rows, otherwise: false }), N('ok', 'end', { outcome: 'approved' }, 'Xong'), ...extraNodes],
  edges: [E('start', 'out', 'b'), E('b', 'r1', 'ok'), ...extraEdges],
} as unknown as CanvasGraph)
const smallInputs = (g: CanvasGraph) => tryInputs(g, { sources: [] })

test('an edge left out by the caps is never called unreachable', () => {
  const one = generateScenarios(graph, inputs, { maxScenarios: 1 })
  assert.equal(one.scenarios.filter((s) => !s.hand).length, 1)
  assert.ok(one.uncovered.length > 1)
  assert.ok(one.uncovered.every((u) => u.reason !== 'unreachable'))
  assert.ok(one.uncovered.some((u) => u.reason === 'capped'))
  const few = generateScenarios(graph, inputs, { maxCombos: 3 })
  assert.ok(few.uncovered.every((u) => u.reason !== 'unreachable'))
})

test('a number not about money starts small', () => {
  const g = small([{ id: 'r1', when: [{ var: 'n', op: '==', ref: 'm' }], reason: '' }])
  ;(g.nodes[0] as StartNode).props.fields.push({ id: 'm', name: 'Số khác', type: 'long', required: true })
  const r = generateScenarios(g, smallInputs(g))
  assert.deepEqual([r.scenarios[0].state.values.n, r.scenarios[0].state.values.m], ['10', '10'])
})

test('a branch row the rows themselves block is unreachable; a stop is predicted', () => {
  // r2 (n > 5) comes after r1 (n > 1): every n > 5 already leaves by r1.
  const g = small([{ id: 'r1', when: [{ var: 'n', op: '>', value: 1 }], reason: '' }, { id: 'r2', when: [{ var: 'n', op: '>', value: 5 }], reason: '' }],
    [N('no', 'end', { outcome: 'rejected' })], [E('b', 'r2', 'no')])
  const r = generateScenarios(g, smallInputs(g))
  assert.deepEqual(r.uncovered, [{ edge: 'b-r2', reason: 'unreachable' }])
  const stop = predictPath(g, { ...emptyTry(), values: { n: '0' } })
  assert.deepEqual([stop.end, stop.stoppedAt], [null, 'b'])
})

test('a condition the client cannot read cuts the prediction and gives a hand scenario', () => {
  const g = small([{ id: 'r1', when: [{ var: 'n', op: '>', value: 1 }], reason: '' }], [N('rl', 'rule', { table: 't' }), N('no', 'end', { outcome: 'rejected' })], [E('b', 'r2', 'rl'), E('rl', 'out', 'no')])
  ;(g.nodes[1] as BranchNode).props.rows.push({ id: 'r2', when: [{ var: 'n', op: '<=', value: 1 }], reason: '' })
  g.tables.push({ key: 't', role: 'value', hit: 'FIRST', inputs: [{ var: 'n', type: 'number', label: '' }], outputs: [{ name: 'k', type: 'string', label: '' }], rows: [{ id: 'x', cells: ['[1..5]'], out: ['"a"'], note: '' }] } as CanvasTable)
  const r = generateScenarios(g, smallInputs(g))
  // Only an n the rule cannot read reaches r2: the edge into the rule and the one after it both need a hand.
  assert.deepEqual(r.uncovered, [{ edge: 'b-r2', reason: 'needs-hand' }, { edge: 'rl-out', reason: 'needs-hand' }])
  const hand = r.scenarios.filter((s) => s.hand)
  assert.deepEqual(hand.map((s) => s.name), ['Cần điền tay: b (trường hợp 2) → rl', 'Cần điền tay: rl → no'])
  for (const s of hand) { assert.equal(s.state.useOwnRecord, false); assert.deepEqual(s.state.readKeys, {}) }
  assert.equal(predictPath(g, { ...emptyTry(), values: { n: '0' } }).unknown, 'rl')
})

test('a device field shows its sample text in the dry-run and is neither required nor sent', async () => {
  const { DEVICE_SAMPLE } = await import('../model/try-state.ts')
  assert.equal(DEVICE_SAMPLE.scan, 'MA-THU-123')
  const inputs = { fields: [{ id: 'anh', label: 'Ảnh', kind: 'text', required: true, sample: DEVICE_SAMPLE.photo }], staff: [], lookups: [], approvals: [], timed: [] } as unknown as TryInputs
  assert.deepEqual(missingValues(inputs, emptyTry()), [])
  assert.deepEqual(tryBody({} as CanvasGraph, 1, { ...inputs, plugins: [] }, { ...emptyTry(), values: { anh: 'x' } }).values, {})
})

test('a required date gets a real day in every scenario, so the server accepts the run', () => {
  const g = structuredClone(graph)
  g.nodes.find((n) => n.kind === 'start')!.props.fields.push({ id: 'hanGiao', name: 'Hạn giao', type: 'date', required: true })
  const dated = tryInputs(g, catalog)
  assert.equal(dated.fields.find((f) => f.id === 'hanGiao')?.kind, 'date')
  for (const s of generateScenarios(g, dated).scenarios) assert.match(String(s.state.values.hanGiao), /^\d{4}-\d\d-\d\d$/)
  const s = generateScenarios(g, dated).scenarios[0]
  assert.deepEqual(canvasVariables(g, SOURCES, { ...tryBody(g, 1, dated, s.state), username: 'x' }).errors, [])
})

test('a number counted from two dates: every case has two dates that give its number, and the server counts the same', async () => {
  const g = structuredClone(starterGraph({ managers: [] }))
  const start = g.nodes.find((n): n is StartNode => n.kind === 'start')!
  const f = (id: string, type: CanvasField['type'], more: Partial<CanvasField> = {}): CanvasField => ({ id, name: id, type, required: true, ...more })
  start.props.fields = [f('title', 'string'), f('tu', 'date'), f('den', 'date'), f('soNgay', 'long', { count: { from: 'tu', to: 'den' } })]
  const made = addBetweenOps(g, [{ source: 'start', port: 'out' }], 'branch')
  const split = applyOps(g, [...made.ops, { op: 'setProps', id: made.id, path: 'props.rows', value: [{ id: 'r1', when: [{ var: 'soNgay', op: '>', value: 3 }], label: '' }] }])
  split.edges.push({ id: 'long', source: made.id, port: 'r1', target: 'end-rejected', label: '' })
  const io = tryInputs(split, catalog), { scenarios } = generateScenarios(split, io)
  assert.ok(scenarios.length > 1)
  const seen = new Set<number>()
  for (const sc of scenarios) {
    const { variables, errors } = canvasVariables(split, SOURCES as never, { ...tryBody(split, 1, io, sc.state), username: 'u' } as never)
    assert.deepEqual(errors, [])
    const days = variables.find((v) => v.name === 'soNgay')!.value as number
    assert.equal(String(days), sc.state.values.soNgay, sc.name)
    seen.add(days)
  }
  assert.ok([...seen].some((n) => n > 3) && [...seen].some((n) => n <= 3))
})
