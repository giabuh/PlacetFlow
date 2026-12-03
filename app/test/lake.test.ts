// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = new URL('../../', import.meta.url)
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const read = (rel: string): string => readFileSync(new URL(rel, root), 'utf8')

const exportSh = (env: Record<string, string>) =>
  spawnSync('sh', [new URL('platform/lake/export.sh', root).pathname], { env: { PATH: process.env.PATH ?? '', ...env }, encoding: 'utf8', timeout: 10_000 })

test('lake export refuses a bad LAKE_EVERY, a bad LAKE_AFTER_DAYS and a missing reader password before touching anything', { skip }, () => {
  const ok = { LAKE_DB_PASSWORD: 'x' }
  for (const env of [{ ...ok, LAKE_EVERY: '0' }, { ...ok, LAKE_EVERY: 'soon' }, { ...ok, LAKE_AFTER_DAYS: '-1' }, { ...ok, LAKE_AFTER_DAYS: "1; DROP" }, {}]) {
    const r = exportSh(env)
    assert.equal(r.status, 1, JSON.stringify(env))
    assert.match(r.stderr, /^lake: /)
  }
})

test('init-env.sh gives LAKE_DB_PASSWORD to a new .env and completes an older one without touching its values', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'initenv-lake-'))
  mkdirSync(join(dir, 'scripts'))
  copyFileSync(new URL('scripts/init-env.sh', root), join(dir, 'scripts/init-env.sh'))
  const run = () => execFileSync('bash', ['scripts/init-env.sh'], { cwd: dir, stdio: 'pipe' })
  const get = (k: string): string | undefined => readFileSync(join(dir, '.env'), 'utf8').match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]
  writeFileSync(join(dir, '.env'), 'POSTGRES_PASSWORD=cu\n')
  run()
  assert.equal(get('POSTGRES_PASSWORD'), 'cu')
  const pw = get('LAKE_DB_PASSWORD')!
  assert.match(pw, /^[A-Za-z0-9]{20,}$/)
  run()
  assert.equal(get('LAKE_DB_PASSWORD'), pw)
})

test('the lake image pins DuckDB by version and sha256, and the service is opt-in', { skip }, () => {
  const dockerfile = read('platform/lake/Dockerfile')
  assert.match(dockerfile, /DUCKDB_VERSION=\d+\.\d+\.\d+/)
  assert.equal(dockerfile.match(/DUCKDB_SHA256_\w+=[0-9a-f]{64}/g)?.length, 2)
  assert.match(dockerfile, /sha256sum -c/)
  assert.match(read('platform/lake/compose.yml'), /profiles: \["lake"\]/)
})
