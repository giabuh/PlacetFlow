// SPDX-License-Identifier: Apache-2.0
// The prompt pin (spec §6.8): for fixed inputs, what the model reads is byte-identical to what it read when the eval
// figures were measured. It proves nothing about live ledger values, which vary today.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml, byTag, NS, dataObjects } from '../../server/workflow/bpmn.ts'
import { toVariables } from '../../server/workflow/forms.ts'
import type { FormProperty } from '../../server/workflow/types.ts'
import type { ReadAttachmentResult } from '../../server/requests/types.ts'
import type { SourceDef, SourceRegistry } from '../../server/sources/types.ts'
import { SOURCES } from '../../test/support/test-sources.ts'
import { normalizeCase } from '../report.ts'
import type { RawScreeningCase } from '../report.ts'
import { pinOf, FIXTURE_KEY } from '../prompt-pin.ts'
import type { PinResult } from '../prompt-pin.ts'

type PromptInputs = {
  sources: SourceRegistry
  cases: Record<string, { looked: Record<string, unknown>; attachment?: ReadAttachmentResult }>
}

const evalJson = <T = unknown>(name: string): T => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'))
const inputs = evalJson<PromptInputs>('prompt-inputs.json')
const freeze = evalJson<Record<string, PinResult>>('prompt-freeze.json')
const cases = (['screening-cases.json', 'screening-holdout.json'].flatMap(evalJson) as RawScreeningCase[]).map(normalizeCase)

// The start form as Flowable's form-data gives it: name, type and enum values are all the prompt takes from it.
function definitionOf(key: string): { objects: Record<string, string>; formProps: FormProperty[] } {
  const doc = parseXml(readFileSync(new URL(`../../processes/${key}.bpmn20.xml`, import.meta.url), 'utf8'))
  const formProps: FormProperty[] = byTag(byTag(doc, NS.bpmn, 'startEvent')[0], NS.flowable, 'formProperty').map((p) => ({
    id: p.getAttribute('id')!, name: p.getAttribute('name')!, type: p.getAttribute('type') || 'string',
    writable: p.getAttribute('writable') !== 'false', required: p.getAttribute('required') === 'true',
    enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id')!, name: v.getAttribute('name')! })),
  }))
  return { objects: dataObjects(doc), formProps }
}

test('the pin covers every eval case, 13 of them stopping at a deterministic guard', () => {
  assert.equal(cases.length, 134)
  assert.deepEqual(Object.keys(freeze).sort(), cases.map((c) => c.id).sort())
  assert.equal(Object.values(freeze).filter((f) => f.sha256 === null).length, 13)
})

test('what the model reads is what it read when the figures were measured', async () => {
  for (const c of cases) {
    const { objects, formProps } = definitionOf(c.process)
    const recorded = inputs.cases[c.id]
    const values = c.fixture ? { ...c.values, attachment: FIXTURE_KEY } : c.values
    const form = [...toVariables(formProps, values), { name: 'initiator', type: 'string', value: c.initiator }]
    const vars = { ...objects, ...Object.fromEntries(form.map((v) => [v.name, v.value])), ...recorded.looked }
    const got = await pinOf({ objects, formProps, vars, sources: inputs.sources, attachment: recorded.attachment })
    assert.deepEqual(got, freeze[c.id], `case ${c.id}: the prompt changed; the eval figures no longer apply`)
  }
})

test('the sources in the pin are the demo copy the tests use', () => {
  const pick = ({ nhan, phong_ban, cot }: SourceDef) => ({ nhan, phong_ban, cot })
  for (const [view, source] of Object.entries(inputs.sources)) assert.deepEqual(source, pick((SOURCES as SourceRegistry)[view]), view)
})
