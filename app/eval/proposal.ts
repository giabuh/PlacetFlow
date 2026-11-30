// SPDX-License-Identifier: Apache-2.0
// Part D's evaluation (spec §11). Calls proposePart as the browser would, three parts in order, with fixture catalogs: one stack
// has one catalog, and non-school cases need others. Reads no row and writes nothing. Report goes to stderr, JSON to stdout.
// The words of the guard come on stdin, because the image holds no examples folder (app/Dockerfile).
// Usage: see scripts/eval-proposal.sh
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { buildChecked } from '../server/builder/routes.ts'
import { effortOf, modelOf, providerOf } from '../server/ai/llm.ts'
import type { ChatFn, ChatMessage, ChatTool, LlmEnv, LlmProvider } from '../server/ai/types.ts'
import { proposePart } from '../server/builder/proposal.ts'
import { promptSha256, TOOL_NAME } from '../server/builder/proposal-prompts.ts'
import type { BuilderCatalog, ProcessSpec, ProposalNote, ProposalPart } from '../server/builder/types.ts'
import { findSchoolWords, jsonStrings, loadWords } from './school-words.ts'
import { expandCases, scoreCase, summarizeProposals } from './proposal-score.ts'
import type { ExpandedProposalCase, ProposalCase, ProposalGroupLine, ProposalScore } from './proposal-score.ts'

export type ProposalLlm = {
  provider: LlmProvider
  model: string
  effort: string
}

export type ProposalFreeze = {
  promptSha256: string
  sourceSha256: string
}

export type RunCaseResult = {
  id: string
  group: string
  catalog: string
  spec: ProcessSpec
  notes: ProposalNote[]
  aiCriteria: string[]
  failedParts: ProposalPart[]
  triedNeverSet: string[]
  unavailablePart?: ProposalPart
  unavailableDetail?: string
  seconds: number
  schoolWords: string[]
  score: ProposalScore
}

const here = (name: string): URL => new URL(`./${name}`, import.meta.url)
// Everything that can move a figure: the prompts, the repair, the call, the scorer, the cases and catalogs, the model call, and the
// code the scorer's build path and the school-word scan run through (buildChecked -> build, validatePackage -> bpmn, templates).
// Every file is under server/ or eval/, which the image copies whole (app/Dockerfile).
const FROZEN_FILES = ['../server/builder/proposal-prompts.ts', '../server/builder/proposal-repair.ts', '../server/builder/proposal.ts', './proposal-score.ts', './proposal.ts',
  './proposal-catalogs.json', './proposal-holdout.json', './proposal-cases.json', '../server/ai/llm.ts', '../server/ai/agent.ts',
  '../server/builder/spec.ts', '../server/builder/spec-normalize.ts', '../server/builder/build.ts', '../server/builder/routes.ts', '../server/workflow/validate.ts',
  '../server/workflow/bpmn.ts', '../server/workflow/templates.ts', '../server/workflow/forms.ts', '../server/errors.ts', '../server/requests/screening.ts', './school-words.ts', '../package-lock.json']
export const HOLDOUT_MODEL = 'claude-haiku-5-5'
export const HOLDOUT_PROVIDER = 'anthropic'
export const HOLDOUT_EFFORT = 'low'
const KNOWN_FILES = ['proposal-cases.json', 'proposal-holdout.json']
// Anything but the dev set counts as the holdout, whatever it is called.
export const isHoldout = (file: string): boolean => file !== 'proposal-cases.json'
// What the next call will really send, so an unset env reads as its default.
export const llmOf = (env: LlmEnv = process.env): ProposalLlm => ({ provider: providerOf(env), model: modelOf(env), effort: effortOf(env) })
// One date for the file name (the script's, passed in) and for what the file says.
export function today(env: LlmEnv = process.env): string {
  if (/^\d{4}-\d\d-\d\d$/.test(env.RUN_DATE ?? '')) return env.RUN_DATE!
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const NEUTRAL = new Set(['clean', 'company'])
export const sourceSha256 = (read: (f: string) => Buffer | string = (f) => readFileSync(here(f))): string => FROZEN_FILES.reduce((h, f) => h.update(`${f}\0`).update(read(f)).update('\0'), createHash('sha256')).digest('hex')
// Why a holdout run may not start, or null. The script has its own guards; these hold even if someone calls node directly.
export function holdoutRefusal({ llm, env, freeze, promptSha, sourceSha }: { llm: ProposalLlm; env: LlmEnv; freeze: ProposalFreeze | null; promptSha: string; sourceSha: string }): string | null {
  if (llm.model !== HOLDOUT_MODEL) return `the holdout runs on ${HOLDOUT_MODEL}, not ${llm.model}`
  if (llm.provider !== HOLDOUT_PROVIDER) return `the holdout runs through ${HOLDOUT_PROVIDER}, not ${llm.provider}`
  if (llm.effort !== HOLDOUT_EFFORT) return `the holdout runs at effort ${HOLDOUT_EFFORT}, not ${llm.effort}`
  if (env.PROPOSAL_HOLDOUT !== 'once') return 'PROPOSAL_HOLDOUT=once is not set: run it through scripts/eval-proposal.sh'
  if (!freeze) return 'app/eval/proposal-freeze.json is missing: freeze the prompts on the dev set first'
  if (freeze.promptSha256 !== promptSha || freeze.sourceSha256 !== sourceSha) return 'this image does not hold the frozen code: rebuild it, or the code changed after the freeze'
  return null
}
// Fixed answers, no model: what a draft that ignores the description scores (§11.4).
export const stubChat = (templateOf: string): ChatFn => async (messages: ChatMessage[], tools?: ChatTool[]) => {
  const part = ['Đề xuất tên', 'Đề xuất nguồn', 'Đề xuất cấp'].findIndex((t) => tools![0].function.description!.startsWith(t)) + 1
  const args: Record<string, unknown> = part === 1 ? { name: 'Quy trình', fields: [] } : part === 2 ? { lookups: [], rules: [] } : { approvals: [{ name: 'Duyệt', group: ['ban-giam-doc'] }], template: templateOf }
  return { tool_calls: [{ function: { name: TOOL_NAME, arguments: args } }] }
}
// As the browser: stops after a failed part 1 and after any outage, goes on after a failed part 2 or 3.
export async function runCase(c: ExpandedProposalCase, catalog: BuilderCatalog, chat: ChatFn, words: string[] = []): Promise<RunCaseResult> {
  const t0 = performance.now()
  const notes: ProposalNote[] = []
  const failedParts: ProposalPart[] = []
  const triedNeverSet = new Set<string>()
  let spec: ProcessSpec | undefined
  let aiCriteria: string[] = []
  let unavailablePart: ProposalPart | null = null
  let unavailableDetail: string | undefined
  for (const part of [1, 2, 3] as const) {
    let answer
    try {
      answer = await proposePart({ description: c.description, part, ...(spec && { partial: spec }), catalog }, { chat })
    } catch (e) {
      if ((e as { status?: number }).status !== 503) throw e
      unavailablePart = part
      // The name and status of the error, nothing of its message (proposePart builds it so); the length is capped all the same.
      unavailableDetail = String((e as { detail?: unknown }).detail ?? '').slice(0, 80)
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
  const empty = { fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } } as unknown as ProcessSpec
  const proposal = { spec: spec ?? empty, notes }
  const shown = jsonStrings(JSON.stringify({ spec: proposal.spec, params: notes.map((n) => n.params) })).join(' | ')
  return { id: c.id, group: c.group, catalog: c.catalog, ...proposal, aiCriteria, failedParts, triedNeverSet: [...triedNeverSet], ...(unavailablePart && { unavailablePart, unavailableDetail }),
    seconds: Math.round((performance.now() - t0) / 10) / 100, schoolWords: NEUTRAL.has(c.catalog) && words.length ? findSchoolWords(shown, words) : [],
    score: scoreCase(c, proposal, catalog, { buildChecked }) }
}
export async function runAll(cases: ExpandedProposalCase[], catalogs: Record<string, BuilderCatalog>, chatFor: (c: ExpandedProposalCase) => ChatFn, words?: string[]): Promise<RunCaseResult[]> {
  const out: RunCaseResult[] = []
  for (const c of cases) out.push(await runCase(c, catalogs[c.catalog], chatFor(c), words))
  return out
}
const say = (s: string): boolean => process.stderr.write(`${s}\n`)
const figure = (r: ProposalGroupLine): string => `${r.valid}/${r.cases} (${r.validPct}%)`
function refuse(why: string): never {
  say(`Refused: ${why}`)
  process.exit(1)
}
async function main() {
  const file = process.argv[2] ?? 'proposal-cases.json'
  const checkOnly = process.argv.includes('--check')
  if (!KNOWN_FILES.includes(file)) refuse(`${file} is not one of ${KNOWN_FILES.join(', ')}`)
  const llm = llmOf()
  const promptSha = promptSha256()
  const sourceSha = sourceSha256()
  if (isHoldout(file)) {
    let freeze: ProposalFreeze | null = null
    try { freeze = JSON.parse(readFileSync(here('proposal-freeze.json'), 'utf8')) as ProposalFreeze } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e }
    const why = holdoutRefusal({ llm, env: process.env, freeze, promptSha, sourceSha })
    if (why) refuse(why)
  }
  const catalogs = JSON.parse(readFileSync(here('proposal-catalogs.json'), 'utf8')) as Record<string, BuilderCatalog>
  const cases = expandCases(JSON.parse(readFileSync(here(file), 'utf8')) as ProposalCase[])
  // The script runs this first and claims the result file only once it passes, so a refusal costs nothing.
  if (checkOnly) return say(`Check passed: ${file}, ${cases.length} cases, ${llm.provider} ${llm.model} effort ${llm.effort}`)
  const words = loadWords(0)
  if (!words.length) throw new Error('the school words on stdin are empty: a scan that reads nothing would look clean')
  const { chat } = await import('../server/ai/agent.ts')
  const results: Array<RunCaseResult & { description: string }> = []
  for (const c of cases) {
    const r = await runCase(c, catalogs[c.catalog], chat, words)
    const row = { ...r, description: c.description }
    results.push(row)
    // One line per finished case, which the script keeps beside the claimed file: a run that dies leaves its data.
    say(`ROW ${JSON.stringify(row)}`)
    say(`${r.id}  valid=${r.score.valid}  faithful=${r.score.faithful}  failed=[${r.failedParts}]  ${r.seconds}s${r.unavailablePart ? `  unavailable=${r.unavailableDetail}` : ''}`)
  }
  const stubRows = await runAll(cases, catalogs, (c) => stubChat(catalogs[c.catalog].templates[0].code), [])
  const stubSum = summarizeProposals(stubRows)
  const summary = summarizeProposals(results, { file, date: today(), ...llm, promptSha256: promptSha, sourceSha256: sourceSha,
    stub: { valid: stubSum.valid, faithful: stubSum.faithful, cases: stubSum.cases } })
  say(`model: ${llm.provider} ${llm.model} effort ${llm.effort}`)
  say(`valid: ${figure(summary)}`)
  say(`valid and faithful: ${summary.faithful}/${summary.cases}`)
  say(`all four: ${summary.allFour}/${summary.cases}  (required ${summary.required}, sources ${summary.sources}, approvers ${summary.approvers}, walks ${summary.walks})`)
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
    say(String((e as Error)?.stack ?? e))
    process.exit(1)
  })
}
