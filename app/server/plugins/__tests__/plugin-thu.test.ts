// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync, readFileSync, rmSync, mkdtempSync, cpSync, existsSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = new URL('../../../../', import.meta.url).pathname
// The image build runs these tests with app/ as its only context, where scripts/ and plugins/ are absent.
const skip = existsSync(join(root, 'scripts')) ? false : 'scripts/ is absent'
const run = (script: string, ...a: string[]) => spawnSync(process.execPath, [join(root, 'scripts', script), ...a], { encoding: 'utf8', timeout: 20000, env: process.env })
const manifest = join(root, 'plugins/mau-node/plugin.json')

test('plugin-thu: the template passes', { skip }, () => {
  const r = run('plugin-thu.mts', manifest, '--input', '{"soDienThoai":"+84 912345678"}', '--port', '0', '--timeout', '8000')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /0912345678/)
})

test('plugin-thu: a plain-JS plugin (main.mjs + logic.mjs) still runs', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-'))
  cpSync(join(root, 'plugins/mau-node'), dir, { recursive: true })
  const mainJs = stripTypeScriptTypes(readFileSync(join(dir, 'main.mts'), 'utf8')).replace('./logic.mts', './logic.mjs')
  const logicJs = stripTypeScriptTypes(readFileSync(join(dir, 'logic.mts'), 'utf8'))
  writeFileSync(join(dir, 'main.mjs'), mainJs)
  writeFileSync(join(dir, 'logic.mjs'), logicJs)
  rmSync(join(dir, 'main.mts'))
  rmSync(join(dir, 'logic.mts'))
  const r = run('plugin-thu.mts', join(dir, 'plugin.json'), '--input', '{"soDienThoai":"+84 912345678"}', '--port', '0', '--timeout', '8000')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /0912345678/)
})

test('plugin-thu: a plugin answering with an undeclared port is rejected', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-'))
  cpSync(join(root, 'plugins/mau-node'), dir, { recursive: true })
  writeFileSync(join(dir, 'logic.mts'), "export const handle = () => ({ port: 'la', writes: { soChuan: 'x' } })\n")
  const r = run('plugin-thu.mts', join(dir, 'plugin.json'), '--port', '0', '--timeout', '8000')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /port không nằm trong danh sách/)
})

test('plugin-thu: a plugin that never completes times out', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-'))
  cpSync(join(root, 'plugins/mau-node'), dir, { recursive: true })
  rmSync(join(dir, 'main.mts'))
  writeFileSync(join(dir, 'main.mjs'), 'setInterval(() => {}, 1000)\n')
  const r = run('plugin-thu.mts', join(dir, 'plugin.json'), '--port', '0', '--timeout', '1500')
  assert.equal(r.status, 1)
  assert.match(r.stderr, /chưa hoàn thành/)
})

test('plugin-kiem: template ok, bad manifest exits 1 with problems', { skip }, () => {
  assert.equal(run('plugin-kiem.mts', manifest).status, 0)
  const bad = join(mkdtempSync(join(tmpdir(), 'pk-')), 'plugin.json')
  writeFileSync(bad, '{"schema":3}')
  const r = run('plugin-kiem.mts', bad)
  assert.equal(r.status, 1)
  assert.match(r.stderr, /schema phải là 1 hoặc 2/)
})
