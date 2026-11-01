// SPDX-License-Identifier: Apache-2.0
// The runner with a stub model, and what stands between a person and a second run of the holdout.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promptSha256 } from './proposal-prompts.js'
import { holdoutRefusal, HOLDOUT_MODEL, runCase, sourceSha256, stubChat } from '../eval/proposal.js'
const SCRIPT = fileURLToPath(new URL('../../scripts/eval-proposal.sh', import.meta.url))
// The image's test run has neither the repository's scripts folder nor bash, and a failing test there stops the build.
const NO_SCRIPT = !existsSync(SCRIPT) || spawnSync('bash', ['--version']).status !== 0
const catalogs = JSON.parse(readFileSync(new URL('../eval/proposal-catalogs.json', import.meta.url), 'utf8'))
const CASE = { id: 'x', group: 'clean', catalog: 'clean', description: 'Đề nghị nghỉ phép có số ngày', person: { managers: ['ban-giam-doc'], starterGroups: ['nhan-vien'] }, expect: { required: [{ any: ['so ngay'], type: ['long'] }], approvers: [{ group: ['ban-giam-doc'] }] } }
function run(args, env, { files = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'eval-proposal-'))
  const results = join(dir, 'results')
  spawnSync('mkdir', ['-p', results])
  for (const f of files) writeFileSync(join(results, f), '{}')
  writeFileSync(join(dir, 'docker'), '#!/bin/sh\necho "$@" >> "$CALLS"\necho "{}"\n')
  writeFileSync(join(dir, 'git'), `#!/bin/sh\necho "${env.DIRTY ?? ''}"\n`)
  chmodSync(join(dir, 'docker'), 0o755)
  chmodSync(join(dir, 'git'), 0o755)
  const calls = join(dir, 'calls')
  const res = spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: { PATH: `${dir}${delimiter}${process.env.PATH}`, PROPOSAL_RESULTS_DIR: results, CALLS: calls, ...env } })
  return { ...res, called: existsSync(calls) ? readFileSync(calls, 'utf8') : '', saved: readdirSync(results) }
}
test('a dev run reaches the container, with the words on stdin and DEMO_DATA for the templates', { skip: NO_SCRIPT }, () => {
  const r = run([], {})
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.called, /exec -T -e DEMO_DATA=true app node eval\/proposal\.js proposal-cases\.json/)
  assert.equal(r.saved.length, 1)
  assert.match(r.saved[0], /^proposal-\d{4}-\d\d-\d\d\.json$/)
})
test('the holdout: no model call without the word, with an earlier result or claim, or on a dirty tree', { skip: NO_SCRIPT }, () => {
  const holdout = ['proposal-holdout.json']
  assert.match(run(holdout, {}).stderr, /PROPOSAL_HOLDOUT=once/)
  assert.equal(run(holdout, {}).called, '')
  for (const file of ['proposal-holdout-2026-11-02.json', 'proposal-holdout-2026-11-02.json.tmp']) {
    const r = run(holdout, { PROPOSAL_HOLDOUT: 'once' }, { files: [file] })
    assert.notEqual(r.status, 0)
    assert.equal(r.called, '', file)
    assert.ok(r.stderr.includes(`PROPOSAL_HOLDOUT_RERUN=${file}`))
  }
  const dirty = run(holdout, { PROPOSAL_HOLDOUT: 'once', DIRTY: ' M app/server/proposal-prompts.js' })
  assert.equal(dirty.called, '')
  const once = run(holdout, { PROPOSAL_HOLDOUT: 'once' })
  assert.equal(once.status, 0, once.stderr)
  assert.match(once.called, /-e PROPOSAL_HOLDOUT=once app node eval\/proposal\.js proposal-holdout\.json/)
  assert.match(once.saved[0], /^proposal-holdout-/)
  const named = run(holdout, { PROPOSAL_HOLDOUT: 'once', PROPOSAL_HOLDOUT_RERUN: 'proposal-holdout-2026-11-02.json' }, { files: ['proposal-holdout-2026-11-02.json'] })
  assert.equal(named.status, 0, 'a rerun on purpose names the earlier file')
})
test('the holdout: the runner refuses another model, a missing word, a missing freeze and code that is not the frozen code', () => {
  const ok = { model: HOLDOUT_MODEL, env: { PROPOSAL_HOLDOUT: 'once' }, freeze: { promptSha256: 'p', sourceSha256: 's' }, promptSha: 'p', sourceSha: 's' }
  assert.equal(holdoutRefusal(ok), null)
  assert.match(holdoutRefusal({ ...ok, model: 'qwen3:4b-instruct' }), /claude-haiku-5-5/)
  assert.match(holdoutRefusal({ ...ok, env: {} }), /PROPOSAL_HOLDOUT/)
  assert.match(holdoutRefusal({ ...ok, freeze: null }), /freeze/)
  assert.match(holdoutRefusal({ ...ok, promptSha: 'x' }), /frozen/)
  assert.match(holdoutRefusal({ ...ok, sourceSha: 'x' }), /frozen/)
})
test('the frozen code stays frozen once a freeze is recorded', { skip: !existsSync(new URL('../eval/proposal-freeze.json', import.meta.url)) }, () => {
  const freeze = JSON.parse(readFileSync(new URL('../eval/proposal-freeze.json', import.meta.url), 'utf8'))
  assert.deepEqual({ promptSha256: promptSha256(), sourceSha256: sourceSha256() }, { promptSha256: freeze.promptSha256, sourceSha256: freeze.sourceSha256 })
})
test('runCase walks the parts as the browser does: the constant stub scores valid but not faithful, with no model', async () => {
  const r = await runCase(CASE, catalogs.clean, stubChat('phieu-phe-duyet'))
  assert.deepEqual([r.score.valid, r.score.rightRequired, r.failedParts], [true, false, []])
})
test('runCase stops after a failed part 1, goes on after a failed part 2, and lists an outage', async () => {
  const silent = async () => ({ tool_calls: [] })
  let calls = 0
  const stopped = await runCase(CASE, catalogs.clean, async (...a) => { calls++; return silent(...a) })
  assert.deepEqual([calls, stopped.failedParts, stopped.score.valid], [1, [1], false])
  const stub = stubChat('phieu-phe-duyet')
  const second = await runCase(CASE, catalogs.clean, async (m, t) => (t[0].function.description.includes('nguồn') ? silent() : stub(m, t)))
  assert.deepEqual([second.failedParts, second.score.valid], [[2], true])
  const down = await runCase(CASE, catalogs.clean, async (m, t) => { if (t[0].function.description.includes('nguồn')) throw new Error('down'); return stub(m, t) })
  assert.deepEqual([down.unavailablePart, down.score.valid], [2, false])
})
