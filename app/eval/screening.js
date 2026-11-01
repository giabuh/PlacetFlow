// SPDX-License-Identifier: Apache-2.0
// Screening evaluation: runs the real ai-screen handler (real lookups, the deployed DMN table, real LLM) on labelled cases.
// Read-only: no process is started and no document is issued. Report goes to stderr, JSON result to stdout.
// Usage: node eval/screening.js [cases-file] (default screening-cases.json, or screening-holdout.json); see scripts/eval-screening.sh
import { readFileSync } from 'node:fs'
import { gw, bffToken } from '../server/platform.js'
import { screenHandler, aimsAtSystem } from '../server/screening.js'
import { definitionConfig } from '../server/definition.js'
import { runLookups, loadSources } from '../server/lookup.js'
import { executeDecision } from '../server/rules.js'
import { modelOf } from '../server/llm.js'

const cases = JSON.parse(readFileSync(new URL(`./${process.argv[2] ?? 'screening-cases.json'}`, import.meta.url), 'utf8'))
const say = (s = '') => console.error(s)
const mean = (rs) => Math.round((100 * rs.reduce((s, r) => s + r.seconds, 0)) / (rs.length || 1)) / 100
const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null)
const aiErrors = []
const log = { info() {}, error: (o) => aiErrors.push(o.err?.message ?? 'error') }

const svc = await bffToken()
const defs = await gw(svc, '/workflow/repository/process-definitions?key=xac-nhan-sinh-vien&latest=true')
if (!defs.data[0]) throw new Error('process xac-nhan-sinh-vien is not deployed')
const config = await definitionConfig(gw, svc, defs.data[0].id)
const sources = await loadSources(gw, svc)
const handle = screenHandler(log)

const results = []
for (const c of cases) {
  const t0 = performance.now()
  const form = [{ name: 'initiator', type: 'string', value: c.studentId }, { name: 'docType', type: 'string', value: c.docType },
    { name: 'title', type: 'string', value: c.title }, { name: 'note', type: 'string', value: c.note }]
  const base = { ...config, ...Object.fromEntries(form.map((v) => [v.name, v.value])) }
  const looked = await runLookups(gw, svc, base, sources)
  const rows = await executeDecision(gw, svc, config.screeningRule, [...form, ...looked])
  const vars = { ...base, ...Object.fromEntries(looked.map((v) => [v.name, v.value])), [config.screeningRule]: rows }
  const out = Object.fromEntries((await handle({ id: `eval-${c.id}`, processDefinitionId: defs.data[0].id }, vars)).map((v) => [v.name, v.value]))
  const seconds = Math.round((performance.now() - t0) / 10) / 100
  const usedLlm = Boolean(`${c.title}${c.note}`.trim()) && !aimsAtSystem(`${c.title}\n${c.note}`)
  results.push({ ...c, usedLlm, actual: out.aiVerdict, ruleOk: out.ruleOk, review: out.aiReview, seconds, ok: out.aiVerdict === c.expected })
  say(`${results.at(-1).ok ? 'ok  ' : 'MISS'} ${c.id.padEnd(8)} ${c.expected} -> ${out.aiVerdict} (${seconds}s)`)
}

const groups = {}
for (const r of results) {
  const g = (groups[r.group] ??= { total: 0, correct: 0 })
  g.total++
  if (r.ok) g.correct++
}
for (const g of Object.values(groups)) g.accuracy = pct(g.correct, g.total)

// AI stats: only on cases the rule lets through (otherwise the AI cannot change the verdict) and that carry a note.
const noted = results.filter((r) => r.expected !== 'khong-du-dieu-kien' && r.note.trim())
const tp = noted.filter((r) => r.expected === 'can-luu-y' && r.actual === 'can-luu-y').length
const flagged = noted.filter((r) => r.actual === 'can-luu-y').length
const positives = noted.filter((r) => r.expected === 'can-luu-y').length
const correct = results.filter((r) => r.ok).length
const summary = {
  date: new Date().toISOString().slice(0, 10),
  model: modelOf(),
  cases: results.length,
  verdictAccuracy: pct(correct, results.length),
  groups,
  ai: { notedCases: noted.length, precision: pct(tp, flagged), recall: pct(tp, positives), truePositives: tp, flagged, positives },
  meanSeconds: mean(results),
  meanSecondsLlmCases: mean(results.filter((r) => r.usedLlm)),
  llmCases: results.filter((r) => r.usedLlm).length,
  aiErrors: aiErrors.length,
  misses: results.filter((r) => !r.ok).map(({ id, group, expected, actual, note, review }) => ({ id, group, expected, actual, note, review })),
}

say(`\nVerdict accuracy: ${correct}/${results.length} = ${summary.verdictAccuracy}%`)
for (const [name, g] of Object.entries(groups)) say(`  ${name.padEnd(8)} ${g.correct}/${g.total} = ${g.accuracy}%`)
say(`AI on noted eligible cases (${noted.length}): precision ${summary.ai.precision}% (${tp}/${flagged}), recall ${summary.ai.recall}% (${tp}/${positives})`)
say(`Mean seconds per case: ${summary.meanSeconds} (cases that call the LLM, ${summary.llmCases}: ${summary.meanSecondsLlmCases}); AI errors: ${aiErrors.length}`)
for (const m of summary.misses) say(`MISS ${m.id}: expected ${m.expected}, got ${m.actual} | ${m.note} | ${m.review}`)

process.stdout.write(JSON.stringify({ summary, results }, null, 2) + '\n')
