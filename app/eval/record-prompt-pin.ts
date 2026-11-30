// SPDX-License-Identifier: Apache-2.0
// One-off, read-only: records the prompt pin from the running demo stack, with the real lookups and real PDF extraction.
// No process is started and no model is called. Prints { inputs, freeze } as JSON to stdout. It was run once, at the commit
// before part E0, and is kept to show how the pin was made; running it again later would pin later code.
import { readFileSync } from 'node:fs'
import { gw, bffToken } from '../server/infra/platform.ts'
import { definitionConfig } from '../server/workflow/bpmn.ts'
import { toVariables } from '../server/workflow/forms.ts'
import type { FormProperty } from '../server/workflow/types.ts'
import { runLookups, loadSources } from '../server/sources/lookup.ts'
import { readAttachment } from '../server/infra/pdftext.ts'
import type { ReadAttachmentResult } from '../server/requests/types.ts'
import { textToPdf } from './make-pdf.ts'
import { normalizeCase, applyOverrides } from './report.ts'
import type { RawScreeningCase } from './report.ts'
import { pinOf, FIXTURE_KEY } from './prompt-pin.ts'
import type { PinResult } from './prompt-pin.ts'

const svc = await bffToken()
const sources = await loadSources(gw, svc)
const definitions = new Map<string, { config: Record<string, string>; props: FormProperty[] }>()

async function definitionOf(key: string): Promise<{ config: Record<string, string>; props: FormProperty[] }> {
  if (!definitions.has(key)) {
    const { data } = await gw(svc, `/workflow/repository/process-definitions?key=${encodeURIComponent(key)}&latest=true`) as { data: Array<{ id: string }> }
    if (!data[0]) throw new Error(`process ${key} is not deployed`)
    const { formProperties } = await gw(svc, `/workflow/form/form-data?processDefinitionId=${encodeURIComponent(data[0].id)}`) as { formProperties: FormProperty[] }
    definitions.set(key, { config: await definitionConfig(gw, svc, data[0].id), props: formProperties })
  }
  return definitions.get(key)!
}

const cases: Record<string, { looked: Record<string, unknown>; attachment?: ReadAttachmentResult }> = {}
const freeze: Record<string, PinResult> = {}
for (const file of ['screening-cases.json', 'screening-holdout.json']) {
  for (const raw of JSON.parse(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')) as RawScreeningCase[]) {
    const c = normalizeCase(raw)
    const def = await definitionOf(c.process)
    let attachment: ReadAttachmentResult | undefined
    if (c.fixture) {
      const bytes = readFileSync(new URL(`./fixtures/${c.fixture}`, import.meta.url))
      const body = c.fixtureAs === 'raw' ? bytes : await textToPdf(bytes.toString('utf8'))
      attachment = await readAttachment(FIXTURE_KEY, { getFile: async () => new Response(body as BodyInit) })
    }
    const values = c.fixture ? { ...c.values, attachment: FIXTURE_KEY } : c.values
    const form = [...toVariables(def.props, values), { name: 'initiator', type: 'string', value: c.initiator }]
    const base = { ...def.config, ...Object.fromEntries(form.map((v) => [v.name, v.value])) }
    const looked = Object.fromEntries(applyOverrides(await runLookups(gw, svc, base, sources), c.lookupOverrides).map((v) => [v.name, v.value]))
    cases[c.id] = { looked, ...(attachment && { attachment }) }
    freeze[c.id] = await pinOf({ objects: def.config, formProps: def.props, vars: { ...base, ...looked }, sources, attachment })
  }
}

const registry = Object.fromEntries(Object.entries(sources).map(([view, s]) => [view, { nhan: s.nhan, phong_ban: s.phong_ban, cot: s.cot }]))
process.stdout.write(JSON.stringify({ inputs: { sources: registry, cases }, freeze }))
