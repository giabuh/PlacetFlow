// SPDX-License-Identifier: Apache-2.0
// What an answer says and how the case ends agree: checked on the canvas and on an uploaded file, and kept by every quick fix.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { applyOps } from '../../../web/src/features/canvas/model/ops.ts'
import { newBlockOps, newGraph } from '../../../web/src/features/canvas/model/blocks.ts'
import { applicationTemplates } from '../../studio/templates.ts'
import { purchase } from '../../studio/fixtures/purchase.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { placeProblems } from '../../workflow/validate.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { portsOf } from '../model.ts'
import { packageToGraph } from '../read.ts'
import { graphToPackage } from '../write.ts'
import type { CanvasCondition, CanvasDecision, CanvasEdge, CanvasFinding, CanvasGraph, CanvasNode } from '../types.ts'

const ctx = { sources: {}, templates: [], roles: null, callerGroups: [], isNewKey: false }
const node = (id: string, kind: string, name: string, props: object, parts: object = {}, timer = false): CanvasNode => ({ id, kind, name, position: { x: 0, y: 0 }, size: { w: 96, h: 96 }, doc: '', props, parts, timer: timer ? { id: id + 'Timer', duration: 'P1D', edge: null } : null }) as unknown as CanvasNode
const props = (decisions: CanvasDecision[]) => ({ groups: ['a'], groupFrom: null, decisions, exceptionNote: false, confirm: null })
const approval = (id: string, name: string, decisions: CanvasDecision[] = ['duyet', 'tu-choi'], timer = false) => node(id, 'approval', name, props(decisions), { gateway: id + 'Gw', doneFlow: id + 'Done' }, timer)
const task = (id: string, name: string, decisions: CanvasDecision[] = ['duyet', 'tu-choi']) => node(id, 'approvalTask', name, props(decisions))
const staff = (id: string, timer = false) => node(id, 'staff', 'Nhập ' + id, { groups: ['a'], groupFrom: null, fields: [{ id: 'so' + id, name: 'Số', type: 'long', required: true }] }, {}, timer)
const revise = (id = 'sua') => node(id, 'revise', 'Sửa ' + id, { fields: [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }] })
const branch = (id: string, ...rows: CanvasCondition[]) => node(id, 'branch', 'Rẽ ' + id, { rows: rows.map((c, i) => ({ id: `${id}r${i}`, when: [c], reason: '' })), otherwise: true })
const is = (value: string, op: '==' | '!=' = '=='): CanvasCondition => ({ var: 'decision', op, value })
const data: CanvasCondition = { var: 'title', op: '==', value: 'x' }

// "a.port>b" wires. ok and no are the two ends.
function graph(steps: CanvasNode[], wires: string): CanvasGraph {
  const g = newGraph({ managers: ['a'] })
  Object.assign(g.process, { key: 'thu', name: 'Thử' })
  g.nodes.push(...structuredClone(steps))
  g.edges = wires.split(/\s+/).filter(Boolean).map((w, i): CanvasEdge => {
    const [, source, port, to] = /^(\w+)\.([\w-]+)>(\w+)$/.exec(w)!
    if (port === 'timer') g.nodes.find((n) => n.id === source)!.timer!.edge = `e${i}`
    return { id: `e${i}`, source: source!, port: port!, target: to === 'ok' ? 'end-approved' : to === 'no' ? 'end-rejected' : to!, label: '' }
  })
  return g
}
const against = (g: CanvasGraph): CanvasFinding[] => checkGraph(g, ctx).findings.filter((f) => f.code === 'outcome-against')
const uploaded = (g: CanvasGraph): string[] => placeProblems(parseXml(graphToPackage(g, { sources: {} }).bpmn)).filter((p) => p.startsWith('Bấm'))

const REFUSAL = /Bấm "Từ chối" ở bước "Duyệt một" nhưng hồ sơ kết thúc là được duyệt/
const APPROVAL = /Bấm "Duyệt" ở bước "Duyệt một" nhưng hồ sơ kết thúc là bị từ chối/
const WRONG: [string, CanvasNode[], string, RegExp][] = [
  ['a refusal that ends approved', [approval('a', 'Duyệt một')], 'start.out>a a.duyet>ok a.tu-choi>ok', REFUSAL],
  ['an approval that ends rejected', [approval('a', 'Duyệt một')], 'start.out>a a.duyet>no a.tu-choi>no', APPROVAL],
  ['a refusal behind another step', [approval('a', 'Duyệt một'), staff('s')], 'start.out>a a.duyet>ok a.tu-choi>s s.out>ok', REFUSAL],
  ['a refusal that the sender only edits', [approval('a', 'Duyệt một'), revise()], 'start.out>a a.duyet>ok a.tu-choi>sua sua.out>ok', REFUSAL],
  ['a refusal that data sends to two approved ends', [approval('a', 'Duyệt một'), branch('b', data), staff('s')], 'start.out>a a.duyet>ok a.tu-choi>b b.br0>ok b.otherwise>s s.out>ok', REFUSAL],
  ['a branch that lets the refusal by', [approval('a', 'Duyệt một', ['duyet', 'tu-choi', 'bo-sung']), branch('b', is('bo-sung'))], 'start.out>a a.duyet>b a.tu-choi>b a.bo-sung>b b.br0>no b.otherwise>ok', REFUSAL],
  ['a one-way approval with no branch', [task('a', 'Duyệt một')], 'start.out>a a.out>ok', REFUSAL],
  ['the second of two approvals', [approval('c', 'Duyệt đầu'), approval('a', 'Duyệt một')], 'start.out>c c.duyet>a c.tu-choi>no a.duyet>ok a.tu-choi>ok', REFUSAL],
  ['a refusal in a loop of its own', [approval('a', 'Duyệt một'), staff('s'), branch('b', data)], 'start.out>a a.duyet>ok a.tu-choi>s s.out>b b.br0>s b.otherwise>ok', REFUSAL],
]
const FINE: [string, CanvasNode[], string][] = [
  ['each answer to its own end', [approval('a', 'Duyệt một')], 'start.out>a a.duyet>ok a.tu-choi>no'],
  ['a refusal another person looks at again', [approval('a', 'Duyệt một'), approval('c', 'Duyệt hai')], 'start.out>a a.duyet>ok a.tu-choi>c c.duyet>ok c.tu-choi>no'],
  ['a refusal another person can only approve', [approval('a', 'Duyệt một'), approval('c', 'Duyệt hai', ['duyet'])], 'start.out>a a.duyet>ok a.tu-choi>c c.duyet>ok'],
  ['an approval that data still refuses', [approval('a', 'Duyệt một'), branch('b', data)], 'start.out>a a.duyet>b a.tu-choi>no b.br0>no b.otherwise>ok'],
  ['a refusal the sender corrects and sends again', [approval('a', 'Duyệt một'), revise()], 'start.out>a a.duyet>ok a.tu-choi>sua sua.out>a'],
  ['an approval whose next step runs out of time', [approval('a', 'Duyệt một'), staff('s', true)], 'start.out>a a.duyet>s a.tu-choi>no s.out>ok s.timer>no'],
  ['a branch on the answer behind both answers', [approval('a', 'Duyệt một'), staff('s'), branch('b', is('tu-choi', '!='))], 'start.out>a a.duyet>s a.tu-choi>s s.out>b b.br0>ok b.otherwise>no'],
  ['a one-way approval behind a branch on the answer', [task('a', 'Duyệt một'), branch('b', is('duyet'))], 'start.out>a a.out>b b.br0>ok b.otherwise>no'],
  ['nobody approves', [staff('s')], 'start.out>s s.out>ok'],
  ['a way that is not finished', [approval('a', 'Duyệt một'), staff('s')], 'start.out>a a.duyet>ok a.tu-choi>s'],
]
for (const [name, steps, wires, says] of WRONG) test(`refused: ${name}`, () => {
  const g = graph(steps, wires)
  const found = against(g)
  assert.equal(found.filter((f) => says.test(f.message)).length, 1, JSON.stringify(found))
  assert.deepEqual([found[0]!.severity, found[0]!.path![0], found[0]!.node], ['error', 'a', 'a'])
  assert.ok(uploaded(g).some((p) => says.test(p)), JSON.stringify(uploaded(g)))
})
for (const [name, steps, wires] of FINE) test(`allowed: ${name}`, () => {
  const g = graph(steps, wires)
  assert.deepEqual(against(g), [])
  if (!name.includes('not finished')) assert.deepEqual(uploaded(g), [])
})

test('an uploaded file whose end says neither is only warned about, as before', () => {
  const xml = graphToPackage(graph([approval('a', 'Duyệt một')], 'start.out>a a.duyet>ok a.tu-choi>ok'), { sources: {} }).bpmn
  assert.deepEqual(placeProblems(parseXml(xml.replaceAll('end-approved', 'xong'))), [])
})

test('no bundled process, pack or template is refused', () => {
  const root = new URL('../../../../', import.meta.url)
  // Only app/ is there while the image is built.
  const outside = ['docs/examples', 'plugins'].filter((dir) => existsSync(new URL(dir + '/', root)))
  const files = ['app/processes', 'app/examples', 'app/goi', ...outside].flatMap((dir) => (readdirSync(new URL(dir + '/', root), { recursive: true }) as string[]).filter((f) => f.endsWith('.bpmn20.xml') && !f.includes('node_modules')).map((f) => `${dir}/${f}`))
  assert.ok(files.length >= (outside.length === 2 ? 17 : 10), String(files.length))
  for (const f of files) {
    const bpmn = readFileSync(new URL(f, root), 'utf8')
    assert.deepEqual(placeProblems(parseXml(bpmn)), [], f)
    assert.deepEqual(against(packageToGraph({ bpmn, dmns: [] }, ctx).graph), [], f)
  }
  for (const t of applicationTemplates) assert.deepEqual(against(t.create({ manager: 'a', starter: 'a', steps: t.steps.map(() => 'a') })), [], t.id)
  assert.deepEqual(against(purchase()), [])
})

// Small repeatable random numbers.
const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
function randomGraph(seed: number, holes = 0): CanvasGraph {
  const next = random(seed), pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)]!
  const makes = [(i: number) => approval('a' + i, 'Duyệt ' + i, pick<CanvasDecision[]>([['duyet', 'tu-choi'], ['duyet', 'tu-choi', 'bo-sung'], ['duyet']]), next() < 0.2),
    (i: number) => task('t' + i, 'Việc ' + i), (i: number) => staff('s' + i, next() < 0.2), (i: number) => revise('r' + i), (i: number) => branch('b' + i, pick([is('duyet'), is('tu-choi'), is('tu-choi', '!='), data]))]
  const steps = [approval('a0', 'Duyệt 0'), ...Array.from({ length: 1 + Math.floor(next() * 5) }, (_, i) => pick(makes)(i + 1))]
  const ids = [...steps.map((n) => n.id), 'ok', 'no', 'ok', 'no']
  return graph(steps, [`start.out>${steps[0]!.id}`, ...steps.flatMap((n) => portsOf(n).flatMap((p) => (next() < holes ? [] : [`${n.id}.${p}>${pick(ids)}`])))].join(' '))
}
// Every way a case can take after an answer, played by hand: what the next approval, the end or the stop it comes to is.
// decision null: nobody answered, or a time ran out, so a branch on the answer may go either way.
function played(g: CanvasGraph, first: string, answer: string | null): { results: Set<string>; asked: Set<string> } {
  const results = new Set<string>(), asked = new Set<string>()
  const go = (id: string, decision: string | null, visits: string[]): void => {
    const n = g.nodes.find((x) => x.id === id)!
    if (n.kind === 'end') return void results.add(n.props.outcome)
    if (n.kind === 'approval' || n.kind === 'approvalTask') { asked.add(id); return void results.add('asked') }
    if (visits.includes(id + decision)) return
    const seen = [...visits, id + decision]
    const ports = n.kind !== 'branch' ? portsOf(n) : decision === null || n.props.rows[0]!.when[0]!.var !== 'decision' ? portsOf(n)
      : [(n.props.rows[0]!.when[0]!.value === decision) === (n.props.rows[0]!.when[0]!.op === '==') ? n.props.rows[0]!.id : 'otherwise']
    for (const p of ports) go(g.edges.find((e) => e.source === id && e.port === p)!.target, n.kind === 'revise' ? '' : decision, seen)
  }
  go(first, answer, [])
  return { results, asked }
}
function expectedOf(g: CanvasGraph): string[] {
  const after = (id: string, port: string) => g.edges.find((e) => e.source === id && e.port === port)!.target
  const wrong: string[] = []
  const asked = played(g, after('start', 'out'), null).asked
  for (const id of asked) {
    const n = g.nodes.find((x) => x.id === id)!
    const answers = [...(n.props as { decisions: string[] }).decisions, ...(n.timer ? [null] : [])]
    for (const d of answers) {
      const p = played(g, after(id, d === null ? 'timer' : n.kind === 'approval' ? d : 'out'), d)
      p.asked.forEach((x) => asked.add(x))
      if ((d === 'duyet' || d === 'tu-choi') && [...p.results].join() === (d === 'duyet' ? 'rejected' : 'approved')) wrong.push(`${id} ${d}`)
    }
  }
  return wrong.sort()
}

test('on random processes the check says what playing every way says, on the canvas and in the file', () => {
  let wrong = 0
  for (let seed = 1; seed <= 1500; seed++) {
    const g = randomGraph(seed)
    const expected = expectedOf(g)
    const got = against(g)
    assert.deepEqual(got.map((f) => `${f.node} ${f.message.startsWith('Bấm "Duyệt"') ? 'duyet' : 'tu-choi'}`).sort(), expected, String(seed))
    assert.deepEqual(uploaded(g).sort(), got.map((f) => f.message).sort(), String(seed))
    wrong += expected.length ? 1 : 0
  }
  assert.ok(wrong > 200 && wrong < 1300, String(wrong))
})

// Quick fixes
const press = (g: CanvasGraph, f: CanvasFinding): CanvasGraph => { const after = applyOps(g, f.fix!.ops) as CanvasGraph; assert.deepEqual(checkGraphShape(after), { ok: true, findings: [] }); return after }
const labels = (g: CanvasGraph) => Object.fromEntries(checkGraph(g, ctx).findings.filter((f) => f.code === 'port-open' || f.code === 'unreachable').map((f) => [`${f.node}${f.port ? '.' + f.port : ''}`, f.fix?.label]))
const to = (g: CanvasGraph, source: string, port: string) => g.edges.find((e) => e.source === source && e.port === port)?.target
const fixAll = (g: CanvasGraph, codes = ['port-open', 'unreachable', 'outcome-against']): CanvasGraph => {
  for (let i = 0; i < 40; i++) {
    const f = checkGraph(g, ctx).findings.find((x) => codes.includes(x.code) && x.fix)
    if (!f) return g
    g = press(g, f)
  }
  throw new Error('the fixes never end')
}

test('a block dropped on a blank board: each fix names where it leads, and pressing them all does what the words say', () => {
  let g = newGraph({ managers: ['a'] })
  g = applyOps(g, newBlockOps(g, 'approval', { x: 280, y: 0 }).ops) as CanvasGraph
  assert.deepEqual(labels(g), {
    'start.out': 'Nối tới "Duyệt"', 'approval1.duyet': 'Nối tới "Được duyệt"', 'approval1.tu-choi': 'Nối tới "Bị từ chối"', approval1: 'Xoá bước này',
    'end-approved': 'Nối từ đường "Duyệt" của bước "Duyệt" tới "Được duyệt"', 'end-rejected': 'Nối từ đường "Từ chối" của bước "Duyệt" tới "Bị từ chối"',
  })
  const after = fixAll(g)
  assert.deepEqual([to(after, 'start', 'out'), to(after, 'approval1', 'duyet'), to(after, 'approval1', 'tu-choi')], ['approval1', 'end-approved', 'end-rejected'])
  assert.equal(after.nodes.length, 4)
  // The same from the end's side, in any order.
  const back = checkGraph(g, ctx).findings.filter((f) => f.code === 'unreachable').reverse().find((f) => f.node === 'end-approved')!
  assert.equal(to(press(g, back), 'approval1', 'duyet'), 'end-approved')
})

test('a missing end is made with the outcome its way asks for', () => {
  const g = graph([approval('a', 'Duyệt một')], 'start.out>a')
  g.nodes = g.nodes.filter((n) => n.kind !== 'end')
  const after = fixAll(g)
  assert.deepEqual(['duyet', 'tu-choi'].map((p) => { const n = after.nodes.find((x) => x.id === to(after, 'a', p))!; return [n.name, (n.props as { outcome?: string }).outcome] }), [['Được duyệt', 'approved'], ['Bị từ chối', 'rejected']])
})

test('"Yêu cầu bổ sung" goes to the step that gives the case back: the drawn one, or a new one that comes back', () => {
  const steps = [approval('a', 'Duyệt một', ['duyet', 'tu-choi', 'bo-sung'])]
  const wires = 'start.out>a a.duyet>ok a.tu-choi>no'
  const made = fixAll(graph(steps, wires))
  assert.equal(made.nodes.find((n) => n.id === to(made, 'a', 'bo-sung'))!.kind, 'revise')
  assert.equal(to(made, to(made, 'a', 'bo-sung')!, 'out'), 'a')
  const drawn = graph([...steps, revise()], wires)
  assert.equal(labels(drawn)['a.bo-sung'], 'Nối tới "Sửa sua"')
  const after = fixAll(drawn)
  assert.deepEqual([to(after, 'a', 'bo-sung'), to(after, 'sua', 'out')], ['sua', 'a'])
})

test('a plain way out goes where the answers that reach it say, and nothing is offered where they disagree', () => {
  const at = (wires: string) => labels(graph([approval('a', 'Duyệt một'), staff('s')], wires))['s.out']
  assert.equal(at('start.out>a a.duyet>s a.tu-choi>no'), 'Nối tới "Được duyệt"')
  assert.equal(at('start.out>a a.duyet>ok a.tu-choi>s'), 'Nối tới "Bị từ chối"')
  assert.equal(at('start.out>a a.duyet>s a.tu-choi>s'), undefined)
})

test('a contradiction already drawn is put right with one press', () => {
  const g = graph([approval('a', 'Duyệt một'), staff('s')], 'start.out>a a.duyet>no a.tu-choi>s s.out>ok')
  assert.deepEqual(against(g).map((f) => f.fix?.label), ['Nối tới "Được duyệt"', 'Nối tới "Bị từ chối"'])
  const after = fixAll(g)
  assert.deepEqual([to(after, 'a', 'duyet'), to(after, 's', 'out')], ['end-approved', 'end-rejected'])
  assert.deepEqual(against(after), [])
})

test('on random unfinished processes no fix, in any order, makes an answer end against itself', () => {
  for (let seed = 1; seed <= 600; seed++) {
    let g = randomGraph(seed, 0.5)
    if (against(g).length) continue
    const next = random(seed + 7)
    for (let i = 0; i < 40; i++) {
      const offers = checkGraph(g, ctx).findings.filter((f) => ['port-open', 'unreachable'].includes(f.code) && f.fix)
      if (!offers.length) break
      const f = offers[Math.floor(next() * offers.length)]!
      g = press(g, f)
      assert.deepEqual(against(g).map((x) => x.message), [], `seed ${seed}: ${f.message} -> ${f.fix!.label}`)
    }
  }
})
