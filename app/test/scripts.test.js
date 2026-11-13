// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../../', import.meta.url)
const rootPath = fileURLToPath(root)
const skip = existsSync(new URL('docker-compose.yml', root)) ? false : 'repo root is outside the Docker build context'
const read = (rel) => readFileSync(new URL(rel, root), 'utf8')

const SCRIPTS = ['scripts/up.sh', 'scripts/reset-demo.sh']

test('up.sh and reset-demo.sh carry SPDX headers, LF line endings, strict mode and executable git permissions', { skip }, () => {
  for (const rel of SCRIPTS) {
    assert.equal(existsSync(new URL(rel, root)), true, `missing script: ${rel}`)
    const text = read(rel)
    assert.equal(text.includes('\r'), false, `${rel} contains CR characters`)
    const lines = text.split('\n')
    // REUSE-IgnoreStart
    assert.equal(lines[1], '# SPDX-License-Identifier: Apache-2.0', `${rel} must have SPDX header on line 2`)
    // REUSE-IgnoreEnd
    assert.match(text, /^set -euo pipefail$/m, `${rel} must enable set -euo pipefail`)
    const ls = execFileSync('git', ['ls-files', '-s', rel], { cwd: rootPath, encoding: 'utf8' }).trim()
    assert.match(ls, /^100755\s/, `${rel} must be tracked with mode 100755 in git (got "${ls}")`)
  }
})

test('up.sh and reset-demo.sh never remove or overwrite .env and never print secret values', { skip }, () => {
  for (const rel of SCRIPTS) {
    const codeLines = read(rel)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
    for (const line of codeLines) {
      assert.equal(/\brm\b[^#\n]*\.env\b/.test(line), false, `${rel} must not rm .env: ${line}`)
      assert.equal(/>+\s*[^\s#]*\.env\b/.test(line), false, `${rel} must not redirect into .env: ${line}`)
    }
  }
  const up = read('scripts/up.sh')
  assert.equal(/\$(\{)?DEMO_USER_PASSWORD\b/.test(up), false, 'up.sh must not print $DEMO_USER_PASSWORD')
  assert.equal(/\$(\{)?KEYCLOAK_ADMIN_PASSWORD\b/.test(up), false, 'up.sh must not print $KEYCLOAK_ADMIN_PASSWORD')
})

test('reset-demo.sh keeps the ollama model volume and never runs docker compose down -v', { skip }, () => {
  const text = read('scripts/reset-demo.sh')
  const codeLines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
  for (const line of codeLines) {
    assert.equal(/\bdown\b[^#\n]*(-v\b|--volumes\b)/.test(line), false, `reset-demo.sh must not use down -v: ${line}`)
    if (/\bvolume\s+rm\b/.test(line)) {
      assert.equal(/ollama/i.test(line), false, `reset-demo.sh volume removal must not touch ollama: ${line}`)
    }
  }
})

test('init-env.sh --goi mac-dinh returns to the default enterprise demo, also after the school demo', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'initenv-'))
  mkdirSync(join(dir, 'scripts'))
  copyFileSync(new URL('scripts/init-env.sh', root), join(dir, 'scripts/init-env.sh'))
  const run = (...args) => execFileSync('bash', ['scripts/init-env.sh', ...args], { cwd: dir, stdio: 'pipe' })
  const state = () => {
    const env = readFileSync(join(dir, '.env'), 'utf8')
    return ['DEMO_PACK', 'DEMO_DATA', 'DEMO_ORG', 'KEYCLOAK_REALM_FILE', 'ORG_NAME'].map((k) => env.match(new RegExp(`^${k}=.*$`, 'm'))?.[0] ?? null)
  }
  run('--goi', 'mac-dinh')
  const expected = ['DEMO_PACK=mac-dinh', 'DEMO_DATA=true', 'DEMO_ORG=doanh-nghiep', 'KEYCLOAK_REALM_FILE=./platform/keycloak/realm-doanh-nghiep.json', null]
  assert.deepEqual(state(), expected)
  run('--goi', 'truong')
  assert.equal(state()[2], 'DEMO_ORG=truong')
  run('--goi', 'mac-dinh')
  assert.deepEqual(state(), expected)
})

test('up.sh asks for the sample only on a fresh clone with a terminal; reset-demo.sh only when no pack, no --yes and a terminal', { skip }, () => {
  assert.match(read('scripts/up.sh'), /if \[ ! -f \.env \] && \[ -t 0 \]; then[\s\S]*Chọn bản cài[\s\S]*init-env\.sh --truong[\s\S]*init-env\.sh --sach/)
  assert.match(read('scripts/reset-demo.sh'), /if \[ -z "\$pack" \] && \[ "\$yes" != 1 \] && \[ -t 0 \]; then[\s\S]*Chọn bộ mẫu/)
})
