#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Compares the files in app/processes/ with the hand-written ones at a git revision (spec §6.8): whatever a run of a process
// depends on must be equal, with gateway ids mapped. Names of service tasks and end events, and flow ids, are not compared.
// Usage: node scripts/compare-bundled.mts [rev], default HEAD; after the regenerate commit, HEAD~1.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { parseXml, byTag, NS, dataObjects, startForm, all } from '../app/server/workflow/bpmn.ts'
import { flowGraph, planSteps, progressOf } from '../app/server/workflow/progress.ts'
import type { PlannedStep } from '../app/server/workflow/types.ts'

type XmlDoc = ReturnType<typeof parseXml>
type XmlEl = ReturnType<typeof byTag>[number]

const REV = process.argv[2] ?? 'HEAD'
const ROOT = fileURLToPath(new URL('../', import.meta.url))
const DIR = new URL('../app/processes/', import.meta.url)
const KEYS = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const GATEWAYS: Record<string, Record<string, string>> = {
  'xac-nhan-sinh-vien': { gwDecision: 'gwDecisionCtsv' },
  'duyet-de-cuong': { gwRoute: 'gwEntryTbm', gwTbm: 'gwDecisionTbm', gwPdt: 'gwDecisionPdt' },
  'duyet-to-trinh': { gwLevel: 'gwEntryTp', gwTp: 'gwDecisionTp', gwBgd: 'gwDecisionBgd' },
}
// The only wording §6.8 lets change: the default labels of a review step's choices.
const LABELS: Record<string, string> = { 'Duyệt và ban hành': 'Duyệt', 'Yêu cầu bổ sung thông tin': 'Yêu cầu bổ sung' }

const handText = (name: string): string => execFileSync('git', ['show', `${REV}:app/processes/${name}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 24 })
const genText = (name: string): string => readFileSync(new URL(name, DIR), 'utf8')
const handDmns = (key: string): string[] => execFileSync('git', ['ls-tree', '--name-only', `${REV}:app/processes`], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn')).sort()

const rawObject = (doc: XmlDoc, id: string): string | null | undefined => {
  const found = byTag(doc, NS.bpmn, 'dataObject').find((x) => x.getAttribute('id') === id)
  return found ? byTag(found, NS.flowable, 'value')[0].textContent : undefined
}
const edges = (doc: XmlDoc, rename: (x: string) => string = (x) => x): string[] => {
  const defaults = new Set(byTag(doc, NS.bpmn, 'exclusiveGateway').map((g) => g.getAttribute('default')).filter(Boolean))
  return byTag(doc, NS.bpmn, 'sequenceFlow').map((f) => [
    `${rename(f.getAttribute('sourceRef')!)}>${rename(f.getAttribute('targetRef')!)}`,
    byTag(f, NS.bpmn, 'conditionExpression')[0]?.textContent ?? null,
    defaults.has(f.getAttribute('id')),
  ].join('|')).sort()
}
const form = (el: XmlEl, label: (x: string) => string = (x) => x) => byTag(el, NS.flowable, 'formProperty').map((p) => ({
  id: p.getAttribute('id'), name: p.getAttribute('name'), type: p.getAttribute('type'), required: p.getAttribute('required') === 'true',
  values: byTag(p, NS.flowable, 'value').map((v) => [v.getAttribute('id'), label(v.getAttribute('name')!)]),
}))
const processAttrs = (doc: XmlDoc) => {
  const p = byTag(doc, NS.bpmn, 'process')[0]
  return [p.getAttribute('id'), p.getAttribute('name'), p.getAttribute('isExecutable'), p.getAttributeNS(NS.flowable, 'candidateStarterGroups')]
}
const element = (doc: XmlDoc, id: string): XmlEl | undefined => byTag(doc, NS.bpmn, '*').find((e) => e.getAttribute('id') === id)
const attrs = (el: XmlEl) => Object.fromEntries(['candidateGroups', 'assignee', 'type', 'topic'].map((a) => [a, el.getAttributeNS(NS.flowable, a)]))
const timer = (el: XmlEl) => byTag(el, NS.bpmn, 'timeDuration')[0]?.textContent
// Decision keys are renamed as a whole; the table a task runs is what stays: <key>_dieuKien, <key>_capDuyet.
const decision = (el: XmlEl) => byTag(el, NS.flowable, 'string')[0]?.textContent!.split('_').pop()
const stepIds = (steps: PlannedStep[]) => steps.map((x) => [x.id, x.name, x.state])
const dmnShape = (xml: string) => {
  const table = byTag(parseXml(xml), NS.dmn, 'decisionTable')[0]
  const kids = (e: XmlEl, n: string): XmlEl[] => all(e.childNodes).filter((c): c is XmlEl => c.nodeType === 1 && (c as XmlEl).localName === n)
  const text = (e: XmlEl): string => kids(e, 'text')[0].textContent!.trim()
  return {
    hit: table.getAttribute('hitPolicy'),
    inputs: kids(table, 'input').map((i) => { const e = kids(i, 'inputExpression')[0]; return [text(e), e.getAttribute('typeRef')] }),
    outputs: kids(table, 'output').map((o) => [o.getAttribute('name'), o.getAttribute('typeRef')]),
    rows: kids(table, 'rule').map((r) => [kids(r, 'inputEntry').map(text), kids(r, 'outputEntry').map(text)]),
  }
}

let passed = 0
let failed = 0
const check = (label: string, fn: () => void): void => {
  try {
    fn()
    passed++
    console.log(`ok   ${label}`)
  } catch (err) {
    failed++
    console.log(`FAIL ${label}\n${(err as Error).message}`)
  }
}

for (const key of KEYS) {
  const hand = parseXml(handText(`${key}.bpmn20.xml`))
  const gen = parseXml(genText(`${key}.bpmn20.xml`))
  const rename = (x: string): string => GATEWAYS[key][x] ?? x
  const label = (x: string): string => LABELS[x] ?? x
  const handGraph = flowGraph(hand)
  const genGraph = flowGraph(gen)
  const handNodes = [...handGraph.nodes.keys()]

  check(`${key}: edges with condition and default`, () => assert.deepEqual(edges(gen), edges(hand, rename)))
  check(`${key}: process attributes`, () => assert.deepEqual(processAttrs(gen), processAttrs(hand)))
  check(`${key}: start form`, () => assert.deepEqual(startForm(gen), startForm(hand)))
  check(`${key}: data objects but screeningRule`, () => {
    const { screeningRule: a, ...handObjects } = dataObjects(hand)
    const { screeningRule: b, ...genObjects } = dataObjects(gen)
    assert.deepEqual(genObjects, handObjects)
    assert.equal(b.split('_').pop(), a.split('_').pop(), 'the table screeningRule names')
  })
  for (const id of ['screeningCriteria', 'screeningNormal']) {
    check(`${key}: ${id} raw text`, () => assert.equal(rawObject(gen, id), rawObject(hand, id)))
  }
  check(`${key}: same node count`, () => assert.equal(genGraph.nodes.size, handGraph.nodes.size))
  for (const id of handNodes) {
    check(`${key}: node ${id}`, () => {
      const a = element(hand, id)
      const b = element(gen, rename(id))
      assert.ok(b, `no ${rename(id)} in the generated file`)
      assert.equal(b.localName, a!.localName, 'kind')
      assert.deepEqual(form(b), form(a!, label), 'form')
      assert.deepEqual(attrs(b), attrs(a!), 'candidateGroups, assignee, type, topic')
      assert.equal(timer(b), timer(a!), 'timer')
      assert.equal(decision(b), decision(a!), 'decision table')
      assert.equal(b.getAttribute('attachedToRef'), a!.getAttribute('attachedToRef'), 'attachedToRef')
      assert.equal(b.getAttribute('cancelActivity'), a!.getAttribute('cancelActivity'), 'cancelActivity')
      if (a!.localName === 'userTask') assert.equal(b.getAttribute('name'), a!.getAttribute('name'), 'name of a user task')
    })
  }
  const scenarios: { current?: string }[] = [{}, ...handNodes.filter((n) => handGraph.nodes.get(n)!.kind === 'userTask').map((current) => ({ current }))]
  for (const scenario of scenarios) {
    check(`${key}: planSteps and progressOf ${scenario.current ? `at ${scenario.current}` : 'from the start'}`, () => {
      const a = planSteps(handGraph, scenario)
      const b = planSteps(genGraph, scenario)
      assert.deepEqual(stepIds(b), stepIds(a))
      assert.deepEqual(progressOf(b, genGraph), progressOf(a, handGraph))
    })
  }
  const dmns = readdirSync(DIR).filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn'))
  check(`${key}: same DMN files`, () => assert.deepEqual(dmns, handDmns(key)))
  for (const name of dmns) {
    check(`${name}: hit policy, inputs, types, outputs, rows`, () => assert.deepEqual(dmnShape(genText(name)), dmnShape(handText(name))))
  }
}

console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
console.log('All comparisons passed')
