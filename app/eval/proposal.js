// SPDX-License-Identifier: Apache-2.0
// Part D's evaluation (spec §11). Calls proposePart as the browser would, three parts in order, with fixture catalogs: one stack
// has one catalog, and non-school cases need others. Reads no row and writes nothing. Report goes to stderr, JSON to stdout.
// The words of the guard come on stdin, because the image holds no examples folder (app/Dockerfile).
// Usage: see scripts/eval-proposal.sh
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildChecked } from '../server/builder-routes.js'
import { modelOf } from '../server/llm.js'
import { proposePart } from '../server/proposal.js'
import { promptSha256, TOOL_NAME } from '../server/proposal-prompts.js'
import { findSchoolWords, jsonStrings, loadWords } from '../server/school-words.js'
import { expandCases, scoreCase, summarizeProposals } from './proposal-score.js'
const here = (name) => new URL(`./${name}`, import.meta.url)
const FROZEN_FILES = ['../server/proposal-prompts.js', '../server/proposal-repair.js', '../server/proposal.js', './proposal-score.js', './proposal.js']
export const HOLDOUT_MODEL = 'claude-haiku-5-5'
const NEUTRAL = new Set(['clean', 'company'])
export const sourceSha256 = () => createHash('sha256').update(FROZEN_FILES.map((f) => readFileSync(here(f))).join('\0')).digest('hex')
// Why a holdout run may not start, or null. The script has its own guards; these hold even if someone calls node directly.
export function holdoutRefusal({ model, env, freeze, promptSha, sourceSha }) {
  if (model !== HOLDOUT_MODEL) return `the holdout runs on ${HOLDOUT_MODEL}, not ${model}`
  if (env.PROPOSAL_HOLDOUT !== 'once') return 'PROPOSAL_HOLDOUT=once is not set: run it through scripts/eval-proposal.sh'
  if (!freeze) return 'app/eval/proposal-freeze.json is missing: freeze the prompts on the dev set first'
  if (freeze.promptSha256 !== promptSha || freeze.sourceSha256 !== sourceSha) return 'this image does not hold the frozen code: rebuild it, or the code changed after the freeze'
  return null
}
// Fixed answers, no model: what a draft that ignores the description scores (§11.4).
export const stubChat = (templateOf) => async (messages, tools) => {
  const part = ['Đề xuất tên', 'Đề xuất nguồn', 'Đề xuất cấp'].findIndex((t) => tools[0].function.description.startsWith(t)) + 1
  const args = part === 1 ? { name: 'Quy trình', fields: [] } : part === 2 ? { lookups: [], rules: [] } : { approvals: [{ name: 'Duyệt', group: ['ban-giam-doc'] }], template: templateOf }
  return { tool_calls: [{ function: { name: TOOL_NAME, arguments: args } }] }
}
// As the browser: stops after a failed part 1 and after any outage, goes on after a failed part 2 or 3.
export async function runCase(c, catalog, chat, words = []) {
  const t0 = performance.now()
  const notes = []
  const failedParts = []
  const triedNeverSet = new Set()
  let spec
  let aiCriteria = []
  let unavailablePart = null
  for (const part of [1, 2, 3]) {
    let answer
    try {
      answer = await proposePart({ description: c.description, part, ...(spec && { partial: spec }), catalog }, { chat })
    } catch (e) {
      if (e.status !== 503) throw e
      unavailablePart = part
      break
    }
    spec = answer.spec
    notes.push(...answer.notes)
    for (const k of answer.triedNeverSet) triedNeverSet.add(k)
    if (answer.aiCriteria) aiCriteria = answer.aiCriteria
    if (answer.status === 'failed') {
      failedParts.push(part)
      if (part === 1) break
    }
  }
  const empty = { fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } }
  const proposal = { spec: spec ?? empty, notes }
  const shown = jsonStrings(JSON.stringify({ spec: proposal.spec, params: notes.map((n) => n.params) })).join(' | ')
  return { id: c.id, group: c.group, catalog: c.catalog, ...proposal, aiCriteria, failedParts, triedNeverSet: [...triedNeverSet], ...(unavailablePart && { unavailablePart }),
    seconds: Math.round((performance.now() - t0) / 10) / 100, schoolWords: NEUTRAL.has(c.catalog) && words.length ? findSchoolWords(shown, words) : [],
    score: scoreCase(c, proposal, catalog, { buildChecked }) }
}
export async function runAll(cases, catalogs, chatFor, words) {
  const out = []
  for (const c of cases) out.push(await runCase(c, catalogs[c.catalog], chatFor(c), words))
  return out
}
const say = (s) => process.stderr.write(`${s}\n`)
const figure = (r) => `${r.valid}/${r.cases} (${r.validPct}%)`
async function main() {
  const file = process.argv[2] ?? 'proposal-cases.json'
  const words = loadWords(0)
  if (!words.length) throw new Error('the school words on stdin are empty: a scan that reads nothing would look clean')
  const model = modelOf()
  const promptSha = promptSha256()
  const sourceSha = sourceSha256()
  if (file === 'proposal-holdout.json') {
    let freeze = null
    try { freeze = JSON.parse(readFileSync(here('proposal-freeze.json'), 'utf8')) } catch (e) { if (e.code !== 'ENOENT') throw e }
    const why = holdoutRefusal({ model, env: process.env, freeze, promptSha, sourceSha })
    if (why) {
      say(`Refused: ${why}`)
      process.exit(1)
    }
  }
  const { chat } = await import('../server/agent.js')
  const catalogs = JSON.parse(readFileSync(here('proposal-catalogs.json'), 'utf8'))
  const cases = expandCases(JSON.parse(readFileSync(here(file), 'utf8')))
  const results = []
  for (const c of cases) {
    const r = await runCase(c, catalogs[c.catalog], chat, words)
    results.push({ ...r, description: c.description })
    say(`${r.id}  valid=${r.score.valid}  faithful=${r.score.faithful}  failed=[${r.failedParts}]  ${r.seconds}s`)
  }
  const stubRows = await runAll(cases, catalogs, (c) => stubChat(catalogs[c.catalog].templates[0].code), [])
  const stubSum = summarizeProposals(stubRows)
  const summary = summarizeProposals(results, { file, date: new Date().toISOString().slice(0, 10), model, promptSha256: promptSha, sourceSha256: sourceSha,
    stub: { valid: stubSum.valid, faithful: stubSum.faithful, cases: stubSum.cases } })
  say(`valid: ${figure(summary)}`)
  say(`valid and faithful: ${summary.faithful}/${summary.cases}`)
  say(`all four: ${summary.allFour}/${summary.cases}  (required ${summary.required}, sources ${summary.sources}, approvers ${summary.approvers})`)
  say(`stub: valid ${summary.stub.valid}/${summary.stub.cases}, faithful ${summary.stub.faithful}/${summary.stub.cases}`)
  for (const [g, l] of Object.entries(summary.groups)) say(`  ${g}: valid ${l.valid}/${l.cases}  faithful ${l.faithful}  all four ${l.allFour}`)
  say(`failed parts: ${JSON.stringify(summary.failedParts)}`)
  say(`repairs: ${JSON.stringify(summary.repairs)}`)
  say(`never set: ${JSON.stringify(summary.triedNeverSet)}`)
  say(`mean seconds: ${summary.meanSeconds}`)
  say(`school words: ${summary.schoolWords.length ? JSON.stringify(summary.schoolWords) : 'none'}`)
  if (summary.voided) say(`VOID: more than one case hit an outage (${summary.unavailable.join(', ')}). Do not read this run.`)
  process.stdout.write(`${JSON.stringify({ summary, results }, null, 2)}\n`)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    say(String(e?.stack ?? e))
    process.exit(1)
  })
}
