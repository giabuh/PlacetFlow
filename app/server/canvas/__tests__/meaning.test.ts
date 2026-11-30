// SPDX-License-Identifier: Apache-2.0
// meaningOf must ignore layout and formatting and notice every change of behaviour (spec §5.10).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { meaningOf } from '../meaning.ts'
import { parseXml, serializeXml, walk } from '../../workflow/bpmn.ts'
import { pinDecisions } from '../../workflow/deploy.ts'

const dir = new URL('../../../processes/', import.meta.url)
const KEYS = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const load = (key: string) => {
  const files = readdirSync(dir).filter((f) => f.startsWith(`${key}.`)).sort()
  const read = (f: string) => readFileSync(new URL(f, dir), 'utf8')
  return { bpmn: read(`${key}.bpmn20.xml`), dmnFiles: files.filter((f) => f.endsWith('.dmn')).map((f) => ({ name: f, xml: read(f) })) }
}
const pkg = ({ bpmn, dmnFiles }: { bpmn: string; dmnFiles: { name: string; xml: string }[] }) => ({ bpmn, dmns: dmnFiles.map((f) => f.xml) })
const swapLines = (xml: string, a: string, b: string) => {
  const lines = xml.split('\n')
  const ia = lines.findIndex((l) => l.includes(a))
  const ib = lines.findIndex((l) => l.includes(b))
  assert.ok(ia >= 0 && ib >= 0, 'lines found');
  [lines[ia], lines[ib]] = [lines[ib], lines[ia]]
  return lines.join('\n')
}

for (const key of KEYS) {
  const base = load(key)
  const meaning = meaningOf(pkg(base))

  test(`${key}: meaning survives reformatting, comments, the spec, pinning`, () => {
    const reformat = (xml: string) => serializeXml(parseXml(xml))
    assert.equal(meaningOf({ bpmn: reformat(base.bpmn), dmns: base.dmnFiles.map((f) => reformat(f.xml)) }), meaning)
    const strip = (xml: string) => {
      const doc = parseXml(xml)
      for (const n of [...walk(doc)]) if (n.nodeType === 8 || (n.nodeType === 1 && (n as Element).localName === 'spec')) n.parentNode!.removeChild(n)
      return serializeXml(doc)
    }
    assert.equal(meaningOf({ bpmn: strip(base.bpmn), dmns: base.dmnFiles.map((f) => strip(f.xml)) }), meaning)
    const pinned = pinDecisions(base.bpmn, base.dmnFiles)
    assert.equal(meaningOf({ bpmn: pinned.bpmn, dmns: pinned.dmns.map((d) => d.xml) }), meaning)
  })
}

test('a decision moved to another DMN file keeps the meaning', () => {
  const base = load('duyet-to-trinh')
  const [a, b] = base.dmnFiles.map((f) => f.xml)
  const block = /  <decision [\s\S]*?<\/decision>\n/.exec(b)![0]
  const moved = [a.replace('</definitions>', `${block}</definitions>`), b.replace(block, '')]
  assert.notEqual(moved[1], b)
  assert.equal(meaningOf({ bpmn: base.bpmn, dmns: moved }), meaningOf(pkg(base)))
})

test('behavioural changes change the meaning', () => {
  const base = load('duyet-to-trinh')
  const meaning = meaningOf(pkg(base))
  const withBpmn = (bpmn: string) => meaningOf({ bpmn, dmns: base.dmnFiles.map((f) => f.xml) })
  assert.notEqual(withBpmn(base.bpmn.replace("decision == 'duyet'", "decision == 'xyz'")), meaning)
  assert.notEqual(withBpmn(swapLines(base.bpmn, 'id="approvedTp"', 'id="rejectedTp"')), meaning)
  assert.notEqual(withBpmn(base.bpmn.replace('name="Quyết định"', 'name="Kết luận"')), meaning)
  const cap = base.dmnFiles.find((f) => f.name.endsWith('cap-duyet.dmn'))!
  const swapped = swapLines(cap.xml, '<rule id="r1"', '<rule id="r2"')
  assert.notEqual(meaningOf({ bpmn: base.bpmn, dmns: base.dmnFiles.map((f) => (f === cap ? swapped : f.xml)) }), meaning)
})

test('the default flow is an attribute, so its position among the conditional flows is not meaning', () => {
  const base = load('duyet-to-trinh')
  assert.equal(meaningOf({ bpmn: swapLines(base.bpmn, 'id="enterTp"', 'id="skipTp"'), dmns: base.dmnFiles.map((f) => f.xml) }), meaningOf(pkg(base)))
})

test('conditions are whitespace-normalized', () => {
  const base = load('duyet-to-trinh')
  const spaced = base.bpmn.replace("${decision == 'duyet'}", "${ decision  ==\n 'duyet' }")
  assert.notEqual(spaced, base.bpmn)
  assert.equal(meaningOf({ bpmn: spaced, dmns: base.dmnFiles.map((f) => f.xml) }), meaningOf(pkg(base)))
})

test('every bundled and example package has a meaning', () => {
  for (const key of KEYS) assert.doesNotThrow(() => meaningOf(pkg(load(key))), key)
  const ex = new URL('../../../examples/de-nghi-chung/', import.meta.url)
  const files = readdirSync(ex)
  const read = (f: string) => readFileSync(new URL(f, ex), 'utf8')
  assert.doesNotThrow(() => meaningOf({ bpmn: read(files.find((f) => f.endsWith('.bpmn20.xml'))!), dmns: files.filter((f) => f.endsWith('.dmn')).map(read) }))
})

test('content meaningOf does not read is refused, naming the element', () => {
  const base = load('duyet-to-trinh')
  const dmns = base.dmnFiles.map((f) => f.xml)
  const bpmn = (from: string, to: string) => { assert.ok(base.bpmn.includes(from), from); return { bpmn: base.bpmn.replace(from, to), dmns } }
  const cap = base.dmnFiles.find((f) => f.name.endsWith('cap-duyet.dmn'))!
  const dmn = (from: string, to: string) => { assert.ok(cap.xml.includes(from), from); return { bpmn: base.bpmn, dmns: base.dmnFiles.map((f) => (f === cap ? f.xml.replace(from, to) : f.xml)) } }
  const probes: [{ bpmn: string; dmns: string[] }, RegExp][] = [
    [bpmn('<exclusiveGateway id="gwDecisionTp"/>', '<exclusiveGateway id="gwDecisionTp"/><parallelGateway id="pg"/>'), /parallelGateway/],
    [bpmn('<exclusiveGateway id="gwDecisionTp"/>', '<exclusiveGateway id="gwDecisionTp"/><scriptTask id="st"/>'), /scriptTask/],
    [bpmn('<userTask id="tpReview"', '<userTask flowable:formKey="k" id="tpReview"'), /formKey.*tpReview|tpReview.*formKey/],
    [bpmn('<flowable:formProperty id="comment" name="Ý kiến" type="string"/>', '<flowable:taskListener event="create" class="x"/><flowable:formProperty id="comment" name="Ý kiến" type="string"/>'), /taskListener/],
    [bpmn('<flowable:formProperty id="comment" name="Ý kiến" type="string"/>', '<flowable:formProperty id="comment" name="Ý kiến" type="string" writable="false"/>'), /writable/],
    [bpmn('<flowable:field name="decisionTableReferenceKey">', '<flowable:field name="other"><flowable:string>x</flowable:string></flowable:field><flowable:field name="decisionTableReferenceKey">'), /field "other"/],
    [bpmn('itemSubjectRef="xsd:string"', 'itemSubjectRef="xsd:long"'), /itemSubjectRef/],
    [bpmn('<sequenceFlow id="doneTp" sourceRef="tpReview" targetRef="gwDecisionTp"/>', '<sequenceFlow id="doneTp" sourceRef="tpReview" targetRef="gwDecisionTp"><documentation>x</documentation></sequenceFlow>'), /documentation.*doneTp|doneTp.*documentation/],
    [dmn('hitPolicy="FIRST"', 'hitPolicy="FIRST" aggregation="SUM"'), /aggregation/],
  ]
  for (const [input, expect] of probes) assert.throws(() => meaningOf(input), (e) => e instanceof Error && e.message.startsWith('meaningOf:') && expect.test(e.message))
  const noTable = { bpmn: base.bpmn, dmns: [...dmns, '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision id="d" name="d"/></definitions>'] }
  assert.throws(() => meaningOf(noTable), /has no decisionTable/)
})

test('whitespace inside a quoted literal is meaning', () => {
  const base = load('duyet-to-trinh')
  const withCond = (lit: string) => meaningOf({ bpmn: base.bpmn.replace("decision == 'duyet'", `decision == ${lit}`), dmns: base.dmnFiles.map((f) => f.xml) })
  assert.notEqual(withCond("'a == b'"), withCond("'a==b'"))
  assert.notEqual(withCond("'du yet'"), withCond("'du  yet'"))
  assert.equal(withCond("'x'"), withCond("'x'"))
})
