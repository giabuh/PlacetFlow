// SPDX-License-Identifier: Apache-2.0
// The runner with a stub model, and what stands between a person and a second run of the holdout.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promptSha256 } from '../../server/builder/proposal-prompts.ts'
import type { ChatFn, ChatMessage, ChatOptions, ChatReply, ChatTool } from '../../server/ai/types.ts'
import type { BuilderCatalog } from '../../server/builder/types.ts'
import { holdoutRefusal, HOLDOUT_MODEL, isHoldout, llmOf, runCase, sourceSha256, stubChat, today } from '../proposal.ts'
import type { ProposalLlm } from '../proposal.ts'
const SCRIPT = fileURLToPath(new URL('../../../scripts/eval-proposal.sh', import.meta.url))
// The image's test run has neither the repository's scripts folder nor bash, and a failing test there stops the build.
const NO_SCRIPT = !existsSync(SCRIPT) || spawnSync('bash', ['--version']).status !== 0
const catalogs = JSON.parse(readFileSync(new URL('../proposal-catalogs.json', import.meta.url), 'utf8')) as Record<string, BuilderCatalog>
const CASE = { id: 'x', group: 'clean', catalog: 'clean', description: 'Đề nghị nghỉ phép có số ngày', person: { managers: ['ban-giam-doc'], starterGroups: ['nhan-vien'] }, expect: { required: [{ any: ['so ngay'], type: ['long'] }], approvers: [{ group: ['ban-giam-doc'] }] } }
const FREEZE_FILE = fileURLToPath(new URL('../proposal-freeze.json', import.meta.url))
const DOCKER = `#!/bin/sh
echo "$@" >> "$CALLS"
[ -n "$DOCKER_DOWN" ] && exit 1
case "$*" in
  *" cat "*) if [ -n "$CONTAINER_FREEZE" ]; then echo "$CONTAINER_FREEZE"; else cat "$FREEZE_FILE"; fi; exit 0;;
  *--check) [ -n "$CHECK_FAIL" ] && { echo "Refused: stub" >&2; exit 1; }; exit 0;;
esac
[ -n "$ROW" ] && echo 'ROW {"id":"a"}' >&2
echo 'a report line' >&2
[ -n "$RUN_FAIL" ] && { echo 'ROW {"id":"last"}' >&2; exit 1; }
echo "{}"
`
const GIT = `#!/bin/sh
case "$1" in
  log) [ -n "$LOG_FAIL" ] && exit 1; echo "$LOGGED";;
  status) [ -n "$STATUS_FAIL" ] && exit 1; echo "$DIRTY";;
esac
`
function run(args: string[], env: Record<string, string | undefined>, { files = [] }: { files?: string[] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'eval-proposal-'))
  const results = join(dir, 'results')
  spawnSync('mkdir', ['-p', results])
  for (const f of files) writeFileSync(join(results, f), '{}')
  writeFileSync(join(dir, 'docker'), DOCKER)
  writeFileSync(join(dir, 'git'), GIT)
  chmodSync(join(dir, 'docker'), 0o755)
  chmodSync(join(dir, 'git'), 0o755)
  const calls = join(dir, 'calls')
  const res = spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: { PATH: `${dir}${delimiter}${process.env.PATH}`, PROPOSAL_RESULTS_DIR: results, CALLS: calls, FREEZE_FILE, ...env } })
  const called = existsSync(calls) ? readFileSync(calls, 'utf8') : ''
  // The lines that start a measurement: neither the freeze read nor the check.
  const measured = called.split('\n').filter((l) => l && !l.endsWith('--check') && !l.includes(' cat '))
  return { ...res, called, measured, results, saved: readdirSync(results) }
}
const HOLDOUT = ['proposal-holdout.json']
const ONCE = { PROPOSAL_HOLDOUT: 'once' }
const OLD = 'proposal-holdout-2026-11-02.json'
test('a dev run reaches the container, with the words on stdin and DEMO_DATA for the templates', { skip: NO_SCRIPT }, () => {
  const r = run([], {})
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.called, /exec -T -e DEMO_DATA=true -e RUN_DATE=\d{4}-\d\d-\d\d app node eval\/proposal\.ts proposal-cases\.json --check/)
  assert.match(r.measured[0], /exec -T -e DEMO_DATA=true -e RUN_DATE=\d{4}-\d\d-\d\d app node eval\/proposal\.ts proposal-cases\.json$/)
  assert.equal(r.saved.length, 1)
  assert.match(r.saved[0], /^proposal-\d{4}-\d\d-\d\d\.json$/)
  const ollama = run([], { LLM_PROVIDER: 'ollama' })
  assert.equal(ollama.status, 0, ollama.stderr)
  assert.match(ollama.called, /exec -T -e DEMO_DATA=true -e RUN_DATE=\d{4}-\d\d-\d\d -e LLM_PROVIDER=ollama app node eval\/proposal\.ts proposal-cases\.json --check/)
  assert.match(ollama.measured[0], /exec -T -e DEMO_DATA=true -e RUN_DATE=\d{4}-\d\d-\d\d -e LLM_PROVIDER=ollama app node eval\/proposal\.ts proposal-cases\.json$/)
  assert.match(ollama.saved[0], /^proposal-ollama-\d{4}-\d\d-\d\d\.json$/)
})
test('the holdout: no model call without the word, with LLM_PROVIDER, with an earlier result or claim, or on a dirty tree', { skip: NO_SCRIPT }, () => {
  assert.match(run(HOLDOUT, {}).stderr, /PROPOSAL_HOLDOUT=once/)
  assert.equal(run(HOLDOUT, {}).called, '')
  const altProvider = run(HOLDOUT, { ...ONCE, LLM_PROVIDER: 'ollama' })
  assert.notEqual(altProvider.status, 0)
  assert.equal(altProvider.called, '')
  assert.match(altProvider.stderr, /LLM_PROVIDER/)
  for (const file of [OLD, `${OLD}.tmp`]) {
    const r = run(HOLDOUT, ONCE, { files: [file] })
    assert.notEqual(r.status, 0)
    assert.equal(r.called, '', file)
    assert.ok(r.stderr.includes(`PROPOSAL_HOLDOUT_RERUN=${file}`))
  }
  const dirty = run(HOLDOUT, { ...ONCE, DIRTY: ' M app/server/builder/proposal-prompts.ts' })
  assert.notEqual(dirty.status, 0)
  assert.equal(dirty.called, '')
  const once = run(HOLDOUT, ONCE)
  assert.equal(once.status, 0, once.stderr)
  assert.match(once.measured[0], /-e PROPOSAL_HOLDOUT=once app node eval\/proposal\.ts proposal-holdout\.json$/)
  assert.equal(once.measured.length, 1)
  assert.match(once.saved[0], /^proposal-holdout-/)
  const named = run(HOLDOUT, { ...ONCE, PROPOSAL_HOLDOUT_RERUN: OLD }, { files: [OLD] })
  assert.equal(named.status, 0, 'a rerun on purpose names the earlier file')
})
test('the holdout: git failing is not a clean tree, and a result git has ever held counts, renamed, removed or elsewhere', { skip: NO_SCRIPT }, () => {
  for (const env of [{ STATUS_FAIL: '1' }, { LOG_FAIL: '1' }]) {
    const r = run(HOLDOUT, { ...ONCE, ...env })
    assert.notEqual(r.status, 0, JSON.stringify(env))
    assert.equal(r.called, '')
  }
  const gone = run(HOLDOUT, { ...ONCE, LOGGED: `other/folder/${OLD}` })
  assert.notEqual(gone.status, 0)
  assert.equal(gone.called, '')
  assert.ok(gone.stderr.includes(`PROPOSAL_HOLDOUT_RERUN=${OLD}`))
  assert.equal(run(HOLDOUT, { ...ONCE, LOGGED: `other/folder/${OLD}`, PROPOSAL_HOLDOUT_RERUN: OLD }).status, 0)
})
test('the holdout: only the two known names run, so a copy or another spelling is refused before anything is called', { skip: NO_SCRIPT }, () => {
  for (const name of ['./proposal-holdout.json', '../eval/proposal-holdout.json', 'proposal-holdout-copy.json']) {
    const r = run([name], ONCE)
    assert.notEqual(r.status, 0, name)
    assert.equal(r.called, '', name)
  }
})
test('the holdout: a stopped stack, a refusal inside the container and a container built from other code claim nothing', { skip: NO_SCRIPT }, () => {
  for (const env of [{ DOCKER_DOWN: '1' }, { CHECK_FAIL: '1' }, { CONTAINER_FREEZE: '{"sourceSha256":"other"}' }]) {
    const r = run(HOLDOUT, { ...ONCE, ...env })
    assert.notEqual(r.status, 0, JSON.stringify(env))
    assert.deepEqual([r.saved, r.measured], [[], []], JSON.stringify(env))
  }
  const dev = run([], { DOCKER_DOWN: '1' })
  assert.notEqual(dev.status, 0)
  assert.deepEqual(dev.saved, [])
})
test('a run that dies keeps its finished rows beside the claim; one that finishes leaves only the result', { skip: NO_SCRIPT }, () => {
  const died = run(HOLDOUT, { ...ONCE, ROW: '1', RUN_FAIL: '1' })
  assert.notEqual(died.status, 0)
  const tmp = died.saved.find((f) => f.endsWith('.json.tmp'))
  assert.ok(tmp && died.saved.includes(`${tmp}.rows`), died.saved.join())
  assert.equal(readFileSync(join(died.results, `${tmp}.rows`), 'utf8'), '{"id":"a"}\n{"id":"last"}\n') // the row written right before the failing exit
  assert.match(died.stderr, /a report line/)
  assert.doesNotMatch(died.stderr, /ROW /)
  const done = run(HOLDOUT, { ...ONCE, ROW: '1' })
  assert.equal(done.status, 0, done.stderr)
  assert.deepEqual(done.saved.map((f) => f.replace(/\d{4}-\d\d-\d\d/, 'D')), ['proposal-holdout-D.json'])
})
test('the holdout: the runner refuses another provider, model or effort, a missing word, a missing freeze and code that is not the frozen code', () => {
  const llm: ProposalLlm = { provider: 'anthropic', model: HOLDOUT_MODEL, effort: 'low' }
  const ok = { llm, env: { PROPOSAL_HOLDOUT: 'once' }, freeze: { promptSha256: 'p', sourceSha256: 's' }, promptSha: 'p', sourceSha: 's' }
  assert.equal(holdoutRefusal(ok), null)
  assert.match(holdoutRefusal({ ...ok, llm: { ...llm, model: 'qwen3:4b-instruct' } })!, /claude-haiku-5-5/)
  assert.match(holdoutRefusal({ ...ok, llm: { ...llm, provider: 'ollama' } })!, /anthropic/)
  assert.match(holdoutRefusal({ ...ok, llm: { ...llm, effort: 'high' } })!, /effort low/)
  assert.match(holdoutRefusal({ ...ok, env: {} })!, /PROPOSAL_HOLDOUT/)
  assert.match(holdoutRefusal({ ...ok, freeze: null })!, /freeze/)
  assert.match(holdoutRefusal({ ...ok, promptSha: 'x' })!, /frozen/)
  assert.match(holdoutRefusal({ ...ok, sourceSha: 'x' })!, /frozen/)
})
test('what the runner records is what llm.ts will send: an unset effort reads as low', () => {
  assert.deepEqual(llmOf({ LLM_PROVIDER: 'anthropic' }), { provider: 'anthropic', model: 'claude-haiku-5-5', effort: 'low' })
  assert.deepEqual(llmOf({ LLM_PROVIDER: 'anthropic', ANTHROPIC_MODEL: 'claude-haiku-5-5', ANTHROPIC_EFFORT: '' }), { provider: 'anthropic', model: 'claude-haiku-5-5', effort: 'low' })
  assert.equal(llmOf({ LLM_PROVIDER: 'anthropic', ANTHROPIC_EFFORT: 'high' }).effort, 'high')
})
test('anything but the dev set is the holdout, and the summary and the file name share one date', () => {
  assert.deepEqual(['proposal-cases.json', 'proposal-holdout.json', './proposal-holdout.json', '../eval/proposal-holdout.json', 'copy.json'].map(isHoldout), [false, true, true, true, true])
  assert.equal(today({ RUN_DATE: '2026-01-02' }), '2026-01-02')
  assert.match(today({ RUN_DATE: 'x' }), /^\d{4}-\d\d-\d\d$/)
})
test('the freeze covers the catalogs, the cases and the holdout: one changed byte changes the hash', () => {
  const dir = new URL('../', import.meta.url)
  const base = sourceSha256()
  for (const name of ['proposal-catalogs.json', 'proposal-cases.json', 'proposal-holdout.json', '../server/ai/llm.ts', '../server/builder/spec.ts']) {
    const changed = sourceSha256((f) => (f.endsWith(name.replace('../server/', '')) ? Buffer.concat([readFileSync(new URL(f, dir)), Buffer.from(' ')]) : readFileSync(new URL(f, dir))))
    assert.notEqual(changed, base, name)
  }
})
test('the runner has a check-only mode that refuses before any call: another model, an unknown file', () => {
  const app = fileURLToPath(new URL('../../', import.meta.url))
  const node = (args: string[], env: Record<string, string | undefined>) => spawnSync(process.execPath, ['eval/proposal.ts', ...args], { cwd: app, encoding: 'utf8', env: { PATH: process.env.PATH, ...env } })
  assert.equal(node(['proposal-cases.json', '--check'], {}).status, 0)
  const wrong = node(['proposal-holdout.json', '--check'], { PROPOSAL_HOLDOUT: 'once', LLM_PROVIDER: 'ollama' })
  assert.equal(wrong.status, 1)
  assert.match(wrong.stderr, /Refused: .*claude-haiku-5-5/)
  const copy = node(['./proposal-holdout.json', '--check'], {})
  assert.equal(copy.status, 1)
  assert.match(copy.stderr, /Refused/)
})
// The lock only guards the window between a freeze and its holdout run; once a result is saved, later code is a new version measured on the dev set.
const HOLDOUT_DONE = existsSync(new URL('../results', import.meta.url)) && readdirSync(new URL('../results', import.meta.url)).some((f) => /^proposal-holdout-\d{4}-\d\d-\d\d/.test(f))
test('the frozen code stays frozen once a freeze is recorded, until the holdout has run', { skip: !existsSync(new URL('../proposal-freeze.json', import.meta.url)) || HOLDOUT_DONE }, () => {
  const freeze = JSON.parse(readFileSync(new URL('../proposal-freeze.json', import.meta.url), 'utf8'))
  assert.deepEqual({ promptSha256: promptSha256(), sourceSha256: sourceSha256() }, { promptSha256: freeze.promptSha256, sourceSha256: freeze.sourceSha256 })
})
test('runCase walks the parts as the browser does: the constant stub scores valid but not faithful, with no model', async () => {
  const r = await runCase(CASE, catalogs.clean, stubChat('phieu-phe-duyet'))
  assert.deepEqual([r.score.valid, r.score.rightRequired, r.failedParts], [true, false, []])
})
test('runCase stops after a failed part 1, goes on after a failed part 2, and lists an outage', async () => {
  const silent: (m?: ChatMessage[], t?: ChatTool[], o?: ChatOptions) => Promise<ChatReply> = async () => ({ tool_calls: [] })
  let calls = 0
  const stopped = await runCase(CASE, catalogs.clean, async (...a) => { calls++; return silent(...a) })
  assert.deepEqual([calls, stopped.failedParts, stopped.score.valid], [1, [1], false])
  const stub = stubChat('phieu-phe-duyet')
  const second = await runCase(CASE, catalogs.clean, async (m, t) => (t![0].function.description!.includes('nguồn') ? silent() : stub(m, t)))
  assert.deepEqual([second.failedParts, second.score.valid], [[2], true])
  const down = await runCase(CASE, catalogs.clean, async (m, t) => { if (t![0].function.description!.includes('nguồn')) throw new Error('down'); return stub(m, t) })
  assert.deepEqual([down.unavailablePart, down.score.valid], [2, false])
})
test('an outage row keeps which kind it was, and nothing of the provider\'s message', async () => {
  const planted = Object.assign(new Error('bad key sk-ant-SECRET123'), { status: 401 })
  const r = await runCase(CASE, catalogs.clean, async () => { throw planted })
  assert.deepEqual([r.unavailablePart, r.unavailableDetail], [1, 'Error 401'])
  assert.ok(!JSON.stringify(r).includes('SECRET'))
})
