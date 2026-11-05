// SPDX-License-Identifier: Apache-2.0
// meaningOf must ignore layout and formatting and notice every change of behaviour (spec §5.10).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { meaningOf } from './canvas-meaning.js'
import { parseXml, serializeXml, walk } from './definition.js'
import { pinDecisions } from './deploy.js'

const dir = new URL('../processes/', import.meta.url)
const KEYS = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const load = (key) => {
  const files = readdirSync(dir).filter((f) => f.startsWith(`${key}.`)).sort()
  const read = (f) => readFileSync(new URL(f, dir), 'utf8')
  return { bpmn: read(`${key}.bpmn20.xml`), dmnFiles: files.filter((f) => f.endsWith('.dmn')).map((f) => ({ name: f, xml: read(f) })) }
}
const pkg = ({ bpmn, dmnFiles }) => ({ bpmn, dmns: dmnFiles.map((f) => f.xml) })
const swapLines = (xml, a, b) => {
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
    const reformat = (xml) => serializeXml(parseXml(xml))
    assert.equal(meaningOf({ bpmn: reformat(base.bpmn), dmns: base.dmnFiles.map((f) => reformat(f.xml)) }), meaning)
    const strip = (xml) => {
      const doc = parseXml(xml)
      for (const n of [...walk(doc)]) if (n.nodeType === 8 || (n.nodeType === 1 && n.localName === 'spec')) n.parentNode.removeChild(n)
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
  const block = /  <decision [\s\S]*?<\/decision>\n/.exec(b)[0]
  const moved = [a.replace('</definitions>', `${block}</definitions>`), b.replace(block, '')]
  assert.notEqual(moved[1], b)
  assert.equal(meaningOf({ bpmn: base.bpmn, dmns: moved }), meaningOf(pkg(base)))
})

test('behavioural changes change the meaning', () => {
  const base = load('duyet-to-trinh')
  const meaning = meaningOf(pkg(base))
  const withBpmn = (bpmn) => meaningOf({ bpmn, dmns: base.dmnFiles.map((f) => f.xml) })
  assert.notEqual(withBpmn(base.bpmn.replace("decision == 'duyet'", "decision == 'xyz'")), meaning)
  assert.notEqual(withBpmn(swapLines(base.bpmn, 'id="approvedTp"', 'id="rejectedTp"')), meaning)
  assert.notEqual(withBpmn(base.bpmn.replace('name="Quyết định"', 'name="Kết luận"')), meaning)
  const cap = base.dmnFiles.find((f) => f.name.endsWith('cap-duyet.dmn'))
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
