// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseIndex } from '../catalog-index.ts'
import { parseTrustedKeys, verifyIndex } from '../signing.ts'

const CLI = new URL('../../../../scripts/plugin-ky.mts', import.meta.url).pathname
const FIX = new URL('./fixtures/mst-check.json', import.meta.url).pathname
// The image build runs these tests with app/ as its only context, where scripts/ is absent.
const skip = existsSync(CLI) ? false : 'scripts/ is absent'
const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { encoding: 'utf8' })

test('keygen -> build -> sign -> verify -> bundle', { skip }, () => {
  const tmp = mkdtempSync(join(tmpdir(), 'ky-'))
  const kg = run('keygen', join(tmp, 'k'))
  assert.equal(kg.status, 0, kg.stderr)
  const [keyFile] = readdirSync(join(tmp, 'k'))
  assert.equal(statSync(join(tmp, 'k', keyFile)).mode & 0o777, 0o600)
  const manifest = JSON.parse(readFileSync(FIX, 'utf8'))
  const dir = join(tmp, 'cat', 'plugins', manifest.id, manifest.version)
  mkdirSync(dir, { recursive: true })
  cpSync(FIX, join(dir, 'plugin.json'))
  const cat = join(tmp, 'cat')
  assert.equal(run('build', cat).status, 0)
  assert.equal(run('sign', cat, join(tmp, 'k', keyFile)).status, 0)
  const bytes = readFileSync(join(cat, 'index.json'))
  assert.deepEqual(parseIndex(bytes).problems, [])
  const keys = parseTrustedKeys(kg.stdout.trim().split('=')[1])
  verifyIndex(bytes, readFileSync(join(cat, 'index.json.sig'), 'utf8'), keys)
  const v = run('verify', cat, kg.stdout.trim())
  assert.equal(v.status, 0, v.stderr)
  assert.match(v.stdout, /Danh mục hợp lệ/)
  const m = join(dir, 'plugin.json')
  writeFileSync(m, readFileSync(m, 'utf8') + ' ')
  assert.match(run('verify', cat, kg.stdout.trim()).stderr, /sha256 không khớp/)
  cpSync(FIX, m)
  assert.match(run('verify', cat, run('keygen', join(tmp, 'k2')).stdout.trim()).stderr, /chưa được tin cậy/)
  assert.equal(run('bundle', cat, join(tmp, 'b.json')).status, 0)
  const b = JSON.parse(readFileSync(join(tmp, 'b.json'), 'utf8'))
  assert.equal(b.index, bytes.toString('utf8'))
  assert.deepEqual(Object.keys(b.manifests), parseIndex(bytes).index.plugins.map((p) => p.manifest))
  // loose key file refused
  chmodSync(join(tmp, 'k', keyFile), 0o644)
  const s = run('sign', cat, join(tmp, 'k', keyFile))
  assert.equal(s.status, 1); assert.match(s.stderr, /chmod 600/)
  // sign refuses an invalid index
  writeFileSync(join(cat, 'index.json'), '{}')
  chmodSync(join(tmp, 'k', keyFile), 0o600)
  assert.equal(run('sign', cat, join(tmp, 'k', keyFile)).status, 1)
  // keygen refuses a directory inside the git work tree
  const inRepo = run('keygen', join(CLI, '..', '..', 'catalog-khoa-thu'))
  assert.equal(inRepo.status, 1); assert.match(inRepo.stderr, /kho mã/)
  rmSync(join(CLI, '..', '..', 'catalog-khoa-thu'), { recursive: true, force: true })
  // invalid manifest -> exit 1 listing problems
  writeFileSync(join(dir, 'plugin.json'), '{"schema":1}')
  const bad = run('build', cat)
  assert.equal(bad.status, 1); assert.match(bad.stderr, /plugins\/mst-check\/1\.0\.0\/plugin\.json: /)
})
