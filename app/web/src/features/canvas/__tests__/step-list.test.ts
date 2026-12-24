// SPDX-License-Identifier: Apache-2.0
// The list of steps says what the graph says: the graph is put together again from the list alone, for every bundled process and for
// random ones, and every edit made in the list changes the way it was made on and nothing else.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { packageToGraph } from '../../../../../server/canvas/codec.ts'
import { checkGraph } from '../../../../../server/canvas/check.ts'
import { SOURCES } from '../../../../../test/support/test-sources.ts'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { portsOf } from '../model/contract.ts'
import { autoLayout } from '../model/layout.ts'
import { applyOps, connectOps, moveOps } from '../model/ops.ts'
import { flatSteps, mainPort, stepList, stepNumbers, type StepItem, type StepList } from '../model/step-list.ts'
import { addStepOps, insideOf, placeFor, removeStepOps, removeStepsOps, starterGraph, targetOf, tidy, withJoins } from '../model/step-ops.ts'
import type { CanvasGraph, CanvasNode, NodeKind } from '../model/types.ts'

// The edges, read from the places of the cards: only a jump and an end are taken by name.
function edgesOf({ steps, loose }: StepList): string[] {
  const out: string[] = []
  const read = (row: StepItem[], after: string | null): void => row.forEach((s, i) => {
    const below = row[i + 1]?.id ?? after
    for (const w of s.ways) {
      const to = w.to === 'next' ? below : w.to === 'inside' ? w.steps[0]!.id : w.target
      if (w.to !== 'open') out.push(`${s.id}.${w.port}>${to}`)
      read(w.steps, below)
    }
  })
  read(steps, null)
  for (const row of loose) read(row, null)
  return out.sort()
}
const wires = (g: CanvasGraph): string[] => g.edges.map((e) => `${e.source}.${e.port}>${e.target}`).sort()
function sameMeaning(g: CanvasGraph, name: string): void {
  const list = stepList(g)
  assert.deepEqual(edgesOf(list), wires(g), name)
  const shown = [...list.steps, ...list.loose.flat()].flatMap((s) => flatSteps([s])).map((s) => s.id)
  assert.deepEqual([...shown, ...list.ends].sort(), g.nodes.map((n) => n.id).sort(), `${name}: every block is shown once`)
  for (const s of [...list.steps, ...list.loose.flat()].flatMap((x) => flatSteps([x]))) {
    assert.deepEqual(new Set(s.ways.map((w) => w.port)), new Set(portsOf(g.nodes.find((n) => n.id === s.id)!)), `${name}: every way out of ${s.id}`)
  }
}

const APP = new URL('../../../../../', import.meta.url).pathname
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const at = join(dir, f); return statSync(at).isDirectory() ? files(at) : [at] })
const bundled = ['processes', 'examples', 'test'].flatMap((d) => files(APP + d)).filter((f) => f.endsWith('.bpmn20.xml')).flatMap((f): [string, CanvasGraph][] => {
  const stem = f.slice(0, -'.bpmn20.xml'.length)
  const dmns = readdirSync(join(f, '..')).map((x) => join(f, '..', x)).filter((x) => x.startsWith(stem + '.') && x.endsWith('.dmn')).map((x) => ({ name: x.split('/').at(-1)!, xml: readFileSync(x, 'utf8') }))
  try { return [[f.slice(APP.length), packageToGraph({ bpmn: readFileSync(f, 'utf8'), dmns }, { sources: SOURCES, templates: [] }).graph]] } catch { return [] }
})

test('every bundled process and template is the same process as a list', () => {
  assert.ok(bundled.length >= 8, String(bundled.length))
  for (const [name, g] of bundled) { sameMeaning(g, name); assert.deepEqual(stepList(g).loose, [], name) }
  for (const t of applicationTemplates) sameMeaning(t.create({ manager: 'a', starter: 'a', steps: t.steps.map(() => 'a') }), t.id)
})

const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
const KINDS: NodeKind[] = ['approval', 'approval', 'branch', 'staff', 'lookup', 'revise', 'issue', 'screening']
// Any wiring at all: loops, ways that cross, open ports, blocks nobody reaches.
function randomGraph(seed: number): { g: CanvasGraph; pick: <T>(list: T[]) => T } {
  const next = random(seed)
  const pick = <T>(list: T[]): T => list[Math.floor(next() * list.length)]!
  let g = newGraph({ managers: [] })
  g.edges = []
  g.nodes = g.nodes.filter((n) => n.kind === 'start' || n.kind === 'end')
  for (let i = 1 + Math.floor(next() * 9); i > 0; i--) {
    const { id, ops } = newBlockOps(g, pick(KINDS), { x: 0, y: 0 })
    g = applyOps(g, ops)
    const n = g.nodes.find((x) => x.id === id)!
    if (n.kind === 'branch') n.props.rows = ['r1', 'r2'].slice(0, Math.floor(next() * 3)).map((r) => ({ id: r, when: [], reason: '' }))
    if (n.kind === 'approval' && next() < 0.4) n.props.decisions.push('bo-sung')
  }
  const targets = g.nodes.filter((n) => n.kind !== 'start').map((n) => n.id)
  for (const n of g.nodes) for (const port of portsOf(n)) if (next() > 0.08) g = applyOps(g, connectOps(g, { source: n.id, port, target: pick(targets) }))
  return { g, pick }
}

test('any graph is the same graph as a list, whatever crosses, loops or hangs loose', () => {
  for (let seed = 1; seed <= 3000; seed++) sameMeaning(randomGraph(seed).g, String(seed))
})

test('two lines out of one answer and a way into the start are shown, not dropped', () => {
  const { g } = randomGraph(7)
  g.edges.push({ id: 'x1', source: 'start', port: 'out', target: 'end-rejected', label: '' }, { id: 'x2', source: g.nodes.at(-1)!.id, port: portsOf(g.nodes.at(-1)!)[0]!, target: 'start', label: '' })
  sameMeaning(g, 'double')
})

test('a chain of a thousand steps does not overflow', () => {
  const g = newGraph({ managers: [] })
  g.nodes = g.nodes.filter((n) => n.kind === 'start' || n.kind === 'end')
  const made = applyOps(g, newBlockOps(g, 'staff', { x: 0, y: 0 }).ops).nodes.at(-1)!
  for (let i = 0; i < 1000; i++) g.nodes.push({ ...made, id: `s${i}` } as CanvasNode)
  g.edges = ['start', ...Array.from({ length: 1000 }, (_, i) => `s${i}`)].map((source, i) => ({ id: `f${i}`, source, port: 'out', target: i < 1000 ? `s${i}` : 'end-approved', label: '' }))
  assert.equal(stepList(g).steps.length, 1001)
})

const build = (edits: [string, string, string][]): CanvasGraph => edits.reduce((g, [source, port, kind]) => applyOps(g, addStepOps(g, { source, port }, kind).ops), starterGraph({ managers: [] }))
const shape = (row: StepItem[]): unknown[] => row.map((s) => [s.id, ...s.ways.map((w) => `${w.port}:${w.to}${w.steps.length ? ' ' + JSON.stringify(shape(w.steps)) : ''}`)])

test('a new process is joined: sender, approval, approved, refused', () => {
  const g = starterGraph({ managers: [] })
  assert.deepEqual(wires(g), ['approval1.duyet>end-approved', 'approval1.tu-choi>end-rejected', 'start.out>approval1'])
  assert.deepEqual(shape(stepList(g).steps), [['start', 'out:next'], ['approval1', 'duyet:end', 'tu-choi:end']])
  assert.equal(checkGraph(g, { sources: SOURCES, templates: [] }).findings.some((f) => ['port-open', 'unreachable', 'dead-end', 'outcome-against'].includes(f.code)), false)
})

test('a case is indented, and the list goes on where the ways meet', () => {
  let g = build([['start', 'out', 'branch']])
  g = applyOps(g, withJoins(g, [{ op: 'setProps', id: 'gw1', path: 'props.rows', value: [{ id: 'r1', when: [], reason: '' }] }]))
  assert.deepEqual(shape(stepList(g).steps)[1], ['gw1', 'r1:next', 'otherwise:next'])
  g = applyOps(g, addStepOps(g, { source: 'gw1', port: 'r1' }, 'staff').ops)
  assert.deepEqual(shape(stepList(g).steps)[1], ['gw1', 'r1:inside [["staff1","out:next"]]', 'otherwise:next'])
  assert.deepEqual([...stepNumbers(stepList(g))], [['start', 1], ['gw1', 2], ['staff1', 3], ['approval1', 4]])
})

test('asking the sender for more goes to the sender with their fields and comes back', () => {
  let g = starterGraph({ managers: [] })
  g = applyOps(g, withJoins(g, [{ op: 'setProps', id: 'approval1', path: 'props.decisions', value: ['duyet', 'tu-choi', 'bo-sung'] }]))
  assert.deepEqual(shape(stepList(g).steps)[1], ['approval1', 'duyet:end', 'tu-choi:end', 'bo-sung:inside [["revise1","out:step"]]'])
  assert.equal(targetOf(g, { source: 'revise1', port: 'out' }), 'approval1')
  assert.deepEqual((g.nodes.find((n) => n.id === 'revise1')!.props as { fields: { id: string }[] }).fields.map((f) => f.id), ['title'])
  assert.deepEqual(insideOf(g, 'approval1'), ['revise1'])
  const gone = applyOps(g, removeStepOps(g, 'approval1', insideOf(g, 'approval1')))
  assert.deepEqual(wires(gone), ['start.out>end-approved'])
})

test('an approval put on a refusal may still approve, and taking it out ends refused again', () => {
  const g = build([['approval1', 'tu-choi', 'approval']])
  assert.deepEqual([targetOf(g, { source: 'approval2', port: 'duyet' }), targetOf(g, { source: 'approval2', port: 'tu-choi' })], ['end-approved', 'end-rejected'])
  assert.equal(targetOf(applyOps(g, removeStepOps(g, 'approval2')), { source: 'approval1', port: 'tu-choi' }), 'end-rejected')
})

test('a step picked from the list of blocks goes after the selected one, else before the end', () => {
  const g = build([['approval1', 'duyet', 'staff']])
  assert.deepEqual(placeFor(g, null), { source: 'staff1', port: 'out' })
  assert.deepEqual(placeFor(g, 'approval1'), { source: 'approval1', port: 'duyet' })
  assert.deepEqual(placeFor(g, 'end-approved'), { source: 'staff1', port: 'out' })
})

test('on random processes a new step only changes the way it was put on, and what is certain is joined', () => {
  for (let seed = 1; seed <= 1200; seed++) {
    const { g, pick } = randomGraph(seed)
    const from = pick(g.nodes.filter((n) => n.kind !== 'end' && portsOf(n).length))
    const way = { source: from.id, port: pick(portsOf(from)) }
    const kind = pick(['approval', 'staff', 'branch', 'issue', 'lookup', 'screening'])
    const { id, ops } = addStepOps(g, way, kind)
    const after = applyOps(g, ops)
    const old = targetOf(g, way)
    const node = after.nodes.find((n) => n.id === id)!
    const others = (x: CanvasGraph): string[] => wires(x).filter((w) => !w.startsWith(`${id}.`) && !w.startsWith(`${way.source}.${way.port}>`))
    assert.deepEqual(others(after), others(g), String(seed))
    assert.equal(targetOf(after, way), id, String(seed))
    const onward = targetOf(after, { source: id, port: mainPort(node)! })
    assert.equal(onward, kind === 'approval' && old === 'end-rejected' ? 'end-approved' : old, String(seed))
    if (old) for (const port of portsOf(node)) assert.ok(targetOf(after, { source: id, port }), `${seed} ${port}`)
    sameMeaning(after, String(seed))
    // Taking it out again gives the process there was, except that a refusal is never left ending approved.
    if (old && !(way.port === 'tu-choi' && old === 'end-approved') && old !== way.source && node.kind !== 'approval') assert.deepEqual(wires(applyOps(after, removeStepOps(after, id))), wires(g), String(seed))
  }
})

test('on random processes taking a step out loses nothing but the step', () => {
  for (let seed = 1; seed <= 1200; seed++) {
    const { g, pick } = randomGraph(seed)
    const node = pick(g.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end'))
    const inside = insideOf(g, node.id)
    const after = applyOps(g, removeStepOps(g, node.id, inside))
    assert.deepEqual(g.nodes.map((n) => n.id).filter((x) => x !== node.id && !inside.includes(x)), after.nodes.map((n) => n.id).slice(0, g.nodes.length - 1 - inside.length), String(seed))
    const kept = wires(g).filter((w) => ![node.id, ...inside].some((x) => w.startsWith(`${x}.`) || w.endsWith(`>${x}`)))
    assert.ok(kept.every((w) => wires(after).includes(w)), String(seed))
    sameMeaning(after, String(seed))
  }
})

test('a correction goes back to the checks when there are any, else to the step that asked', () => {
  const start = starterGraph({ managers: [] })
  const ask = (g: CanvasGraph) => applyOps(g, withJoins(g, [{ op: 'setProps', id: 'approval1', path: 'props.decisions', value: ['duyet', 'tu-choi', 'bo-sung'] }]))
  const back = (g: CanvasGraph) => targetOf(g, { source: targetOf(g, { source: 'approval1', port: 'bo-sung' })!, port: 'out' })
  assert.equal(back(ask(start)), 'approval1')
  const { id, ops } = addStepOps(start, { source: 'start', port: 'out' }, 'lookup')
  assert.equal(back(ask(applyOps(start, ops))), id)
})

test('a list edit moves the drawing only while it is as the machine laid it out', () => {
  const g = starterGraph({ managers: [] })
  const { ops } = addStepOps(g, { source: 'approval1', port: 'duyet' }, 'approval')
  const after = applyOps(g, tidy(g, ops))
  const at = Object.fromEntries(after.nodes.map((n) => [n.id, n.position]))
  for (const [id, place] of Object.entries(autoLayout(after))) assert.deepEqual(at[id], place, id) // a split end is not placed
  // The words of a condition stand on the line: a changed one moves what follows, or the next step would find an untidy drawing.
  const cased = applyOps(after, tidy(after, addStepOps(after, { source: 'approval1', port: 'duyet' }, 'branch').ops)), branch = cased.nodes.find((n) => n.kind === 'branch')!.id
  const rows = [{ id: 'r1', when: [{ var: 'soNgay', op: '>', value: 1234567890 }], reason: '' }]
  const said = applyOps(cased, tidy(cased, withJoins(cased, [{ op: 'setProps', id: branch, path: 'props.rows', value: rows }])))
  for (const [id, place] of Object.entries(autoLayout(said))) assert.deepEqual(said.nodes.find((n) => n.id === id)?.position, place, id)
  const moved = applyOps(g, moveOps({ approval1: { x: 500, y: 300 } }))
  assert.deepEqual(applyOps(moved, tidy(moved, addStepOps(moved, { source: 'approval1', port: 'duyet' }, 'approval').ops)).nodes.find((n) => n.id === 'approval1')!.position, { x: 500, y: 300 })
})

test('taking several steps out joins the first way in to the last way on', () => {
  let g = starterGraph({ managers: [] })
  const one = addStepOps(g, { source: 'approval1', port: 'duyet' }, 'approval'); g = applyOps(g, one.ops)
  const two = addStepOps(g, { source: one.id, port: 'duyet' }, 'staff'); g = applyOps(g, two.ops)
  const after = applyOps(g, removeStepsOps(g, [one.id, two.id]))
  assert.equal(targetOf(after, { source: 'approval1', port: 'duyet' }), 'end-approved')
})
