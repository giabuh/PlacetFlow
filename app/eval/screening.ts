// SPDX-License-Identifier: Apache-2.0
// Screening evaluation: runs the real ai-screen handler (real lookups, the deployed DMN table, real LLM) on labelled cases.
// Read-only: no process is started, no document issued, no file stored. Report goes to stderr, JSON result to stdout.
// Usage: node eval/screening.ts [cases-file] [process] (default screening-cases.json, all processes); see scripts/eval-screening.sh
import { readFileSync } from 'node:fs'
import { gw, bffToken } from '../server/infra/platform.ts'
import { screenHandler } from '../server/requests/screening.ts'
import { chat } from '../server/ai/agent.ts'
import { definitionConfig } from '../server/workflow/bpmn.ts'
import { toVariables } from '../server/workflow/forms.ts'
import type { FormProperty } from '../server/workflow/types.ts'
import { runLookups, loadSources } from '../server/sources/lookup.ts'
import { executeDecision } from '../server/workflow/rules.ts'
import { modelOf } from '../server/ai/llm.ts'
import { readAttachment } from '../server/infra/pdftext.ts'
import { textToPdf } from './make-pdf.ts'
import { normalizeCase, applyOverrides, summarize } from './report.ts'
import type { NormalizedScreeningCase, RawScreeningCase, ScreeningResultRow } from './report.ts'

const only = process.argv[3]
const cases = (JSON.parse(readFileSync(new URL(`./${process.argv[2] ?? 'screening-cases.json'}`, import.meta.url), 'utf8')) as RawScreeningCase[])
  .map(normalizeCase).filter((c) => !only || c.process === only)
const say = (s = ''): void => console.error(s)
const aiErrors: string[] = []
const log = { info() {}, error: (o: Record<string, unknown>) => aiErrors.push((o.err as Error | undefined)?.message ?? 'error') }
// A well-formed key: the reader's own key check runs, and getFile below answers with the case's fixture.
const FIXTURE_KEY = '00000000-0000-4000-8000-000000000000/tep.pdf'

const svc = await bffToken()
const sources = await loadSources(gw, svc)
const definitions = new Map<string, { id: string; config: Record<string, string>; props: FormProperty[] }>()
async function definitionOf(key: string): Promise<{ id: string; config: Record<string, string>; props: FormProperty[] }> {
  if (!definitions.has(key)) {
    const { data } = await gw(svc, `/workflow/repository/process-definitions?key=${encodeURIComponent(key)}&latest=true`) as { data: Array<{ id: string }> }
    if (!data[0]) throw new Error(`process ${key} is not deployed`)
    const { formProperties } = await gw(svc, `/workflow/form/form-data?processDefinitionId=${encodeURIComponent(data[0].id)}`) as { formProperties: FormProperty[] }
    definitions.set(key, { id: data[0].id, config: await definitionConfig(gw, svc, data[0].id), props: formProperties })
  }
  return definitions.get(key)!
}

async function fixtureBytes(c: NormalizedScreeningCase): Promise<Buffer | Uint8Array> {
  const raw = readFileSync(new URL(`./fixtures/${c.fixture}`, import.meta.url))
  return c.fixtureAs === 'raw' ? raw : textToPdf(raw.toString('utf8'))
}

let modelCalls = 0
let currentFile: Buffer | Uint8Array | null = null
const handle = screenHandler(log, {
  chat: (...a) => { modelCalls++; return chat(...a) },
  readAttachment: (key) => readAttachment(key, { getFile: async () => new Response(currentFile as BodyInit | null) }),
})

const results: ScreeningResultRow[] = []
for (const c of cases) {
  const def = await definitionOf(c.process)
  const t0 = performance.now()
  currentFile = c.fixture ? await fixtureBytes(c) : null
  const values = c.fixture ? { ...c.values, attachment: FIXTURE_KEY } : c.values
  const form = [...toVariables(def.props, values), { name: 'initiator', type: 'string', value: c.initiator }]
  const base = { ...def.config, ...Object.fromEntries(form.map((v) => [v.name, v.value])) }
  const looked = applyOverrides(await runLookups(gw, svc, base, sources), c.lookupOverrides)
  const rows = await executeDecision(gw, svc, def.config.screeningRule, [...form, ...looked])
  const vars = { ...base, ...Object.fromEntries(looked.map((v) => [v.name, v.value])), [def.config.screeningRule]: rows }
  const before = modelCalls
  const out = Object.fromEntries((await handle({ id: `eval-${c.id}`, processDefinitionId: def.id }, vars)).map((v) => [v.name, v.value])) as { aiVerdict: string; ruleOk: boolean; aiReview: string }
  const seconds = Math.round((performance.now() - t0) / 10) / 100
  results.push({ ...c, usedLlm: modelCalls > before, actual: out.aiVerdict, ruleOk: out.ruleOk, review: out.aiReview, seconds, ok: out.aiVerdict === c.expected })
  say(`${results.at(-1)!.ok ? 'ok  ' : 'MISS'} ${c.id.padEnd(10)} ${c.expected} -> ${out.aiVerdict} (${seconds}s)`)
}

const summary = summarize(results, { date: new Date().toISOString().slice(0, 10), model: modelOf(), aiErrors: aiErrors.length })
say(`\nVerdict accuracy: ${summary.verdictAccuracy}% of ${summary.cases}; AI errors: ${summary.aiErrors}`)
for (const [name, d] of Object.entries(summary.domains)) {
  say(`${name}: ${d.verdictAccuracy}% of ${d.cases}; AI precision ${d.ai.precision}% (${d.ai.truePositives}/${d.ai.flagged}), recall ${d.ai.recall}% (${d.ai.truePositives}/${d.ai.positives}); right group ${d.groupMatch.matched}/${d.groupMatch.flagged}, unnamed ${d.groupMatch.unnamed}; ${d.meanSeconds}s per case`)
  for (const [group, g] of Object.entries(d.groups)) say(`  ${group.padEnd(12)} ${g.correct}/${g.total} = ${g.accuracy}%`)
}
say(`Mean seconds per case: ${summary.meanSeconds} (cases that call the LLM, ${summary.llmCases}: ${summary.meanSecondsLlmCases})`)
for (const m of summary.misses) say(`MISS ${m.id}: expected ${m.expected}, got ${m.actual} | ${m.note ?? ''} | ${m.review}`)

process.stdout.write(JSON.stringify({ summary, results }, null, 2) + '\n')
